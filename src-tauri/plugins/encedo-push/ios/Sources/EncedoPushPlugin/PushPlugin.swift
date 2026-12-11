import FirebaseCore
import FirebaseMessaging
import Foundation
import ObjectiveC
import Tauri
import UIKit
import UserNotifications
import WebKit

/// Push on iOS, the way v1 did it: APNs delivers, Firebase exchanges the APNs
/// token for an FCM registration token, and the backend keeps addressing one
/// kind of token for both platforms.
///
/// Commands: getToken, requestPermissions, checkPermissions.
/// Events: "token" {token}, "message" {title, body, data}, "tapped" {data},
/// "lifecycle" {state, awayMs} — the app lock and the refresh on return hang on it.
class PushPlugin: Plugin {
  private var pausedAt: Date?
  private var pendingTap: JSObject?

  public override func load(webview: WKWebView) {
    // Before Firebase: its own proxy of the app delegate then wraps this one.
    APNs.plugin = self
    APNs.hook()
    configureFirebase()
    Messaging.messaging().delegate = self
    UNUserNotificationCenter.current().delegate = self
    // Registering is safe before permission: iOS only delivers once the person agrees.
    DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
    observeLifecycle()
  }

  /// The Xcode project copies `assets/` as a folder reference, so the file is
  /// not at the bundle root and `FirebaseApp.configure()` alone would not find it.
  private func configureFirebase() {
    guard FirebaseApp.app() == nil else { return }
    let root = Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist")
    let inAssets = Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist", inDirectory: "assets")
    guard let path = root ?? inAssets, let options = FirebaseOptions(contentsOfFile: path) else {
      Logger.error("encedo-push: no GoogleService-Info.plist in the bundle; push is off")
      return
    }
    FirebaseApp.configure(options: options)
  }

  // ---- commands --------------------------------------------------------------

  // The cover while away and the screenshot switch are Android only so far;
  // iOS answers so the webview's calls resolve.
  @objc public func setPrivacy(_ invoke: Invoke) { invoke.resolve() }
  @objc public func uncover(_ invoke: Invoke) { invoke.resolve() }

  /// The FCM token, once iOS has handed over the APNs token it is made from: at
  /// start-up that takes a moment, so this waits for it (up to 10 s) instead of
  /// asking Firebase too early. A failure says which half failed.
  @objc public func getToken(_ invoke: Invoke) {
    DispatchQueue.main.async {
      if APNs.token == nil { UIApplication.shared.registerForRemoteNotifications() }   // again, for a retry
      APNs.wait(until: Date().addingTimeInterval(10)) {
        guard APNs.token != nil else {
          invoke.reject(APNs.error.map { "iOS did not register this app for push: \($0)" }
            ?? "iOS gave this app no push token (APNs) within 10 seconds")
          return
        }
        Messaging.messaging().token { token, error in
          if let token = token, !token.isEmpty {
            invoke.resolve(["token": token])
          } else {
            invoke.reject("Firebase gave no token for this phone: \(error?.localizedDescription ?? "empty answer")")
          }
        }
      }
    }
  }

  @objc public override func requestPermissions(_ invoke: Invoke) {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound]) { granted, error in
      if let error = error {
        invoke.reject("notification permission: \(error.localizedDescription)")
        return
      }
      if granted {
        DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
      }
      invoke.resolve(["notifications": granted ? "granted" : "denied"])
    }
  }

  @objc public override func checkPermissions(_ invoke: Invoke) {
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      let state: String
      switch settings.authorizationStatus {
      case .authorized, .provisional, .ephemeral: state = "granted"
      case .denied: state = "denied"
      default: state = "prompt"
      }
      invoke.resolve(["notifications": state])
    }
  }

  // ---- events ----------------------------------------------------------------

  fileprivate func emitMessage(_ userInfo: [AnyHashable: Any], event: String) {
    // Everything crossing to the webview is a string, as it is on Android:
    // `data.encedo` is the JSON the core parses.
    var data = JSObject()
    for (k, v) in userInfo {
      guard let key = k as? String, !key.hasPrefix("gcm."), !key.hasPrefix("google."), key != "aps" else { continue }
      data[key] = "\(v)"
    }
    var payload: JSObject = ["data": data]
    if let aps = userInfo["aps"] as? [String: Any], let alert = aps["alert"] as? [String: Any] {
      payload["title"] = alert["title"] as? String ?? ""
      payload["body"] = alert["body"] as? String ?? ""
    }
    trigger(event, data: payload)
  }

  private func observeLifecycle() {
    let centre = NotificationCenter.default
    centre.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
      self?.pausedAt = Date()
      self?.trigger("lifecycle", data: ["state": "paused", "awayMs": 0] as JSObject)
    }
    centre.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      guard let self = self else { return }
      let away = self.pausedAt.map { Int(Date().timeIntervalSince($0) * 1000) } ?? 0
      self.pausedAt = nil
      self.trigger("lifecycle", data: ["state": "resumed", "awayMs": away] as JSObject)
      if let tap = self.pendingTap {
        self.pendingTap = nil
        self.trigger("tapped", data: tap)
      }
    }
  }
}

/// What iOS answered to registerForRemoteNotifications, seen here rather than
/// left to Firebase's proxy of the app delegate: under tao's scene life cycle
/// (2.0.8) that proxy never passed the APNs token on - Firebase declined every
/// FCM request for want of one. The plugin adds itself to the app delegate's two
/// callbacks (calling what was there before), hands the token to Firebase, and
/// keeps the error, so getToken can say what went wrong.
private enum APNs {
  static var token: Data?
  static var error: String?
  static weak var plugin: PushPlugin?
  private static var hooked = false

  static func hook() {
    guard !hooked, let delegate = UIApplication.shared.delegate, let cls = object_getClass(delegate) else {
      Logger.error("encedo-push: no app delegate to take the APNs token from")
      return
    }
    hooked = true
    typealias Registered = @convention(c) (AnyObject, Selector, UIApplication, Data) -> Void
    let ok = NSSelectorFromString("application:didRegisterForRemoteNotificationsWithDeviceToken:")
    let okBefore = class_getInstanceMethod(cls, ok).map { method_getImplementation($0) }
    let okBlock: @convention(block) (AnyObject, UIApplication, Data) -> Void = { this, app, token in
      registered(token)
      if let imp = okBefore { unsafeBitCast(imp, to: Registered.self)(this, ok, app, token) }
    }
    install(cls, ok, imp_implementationWithBlock(okBlock))

    typealias Failed = @convention(c) (AnyObject, Selector, UIApplication, NSError) -> Void
    let bad = NSSelectorFromString("application:didFailToRegisterForRemoteNotificationsWithError:")
    let badBefore = class_getInstanceMethod(cls, bad).map { method_getImplementation($0) }
    let badBlock: @convention(block) (AnyObject, UIApplication, NSError) -> Void = { this, app, error in
      failed(error)
      if let imp = badBefore { unsafeBitCast(imp, to: Failed.self)(this, bad, app, error) }
    }
    install(cls, bad, imp_implementationWithBlock(badBlock))
  }

  /// The delegate class's own method is replaced; one it only inherits, or has
  /// not got, gets an override on the class (both callbacks are `v@:@@`).
  private static func install(_ cls: AnyClass, _ sel: Selector, _ imp: IMP) {
    if !class_addMethod(cls, sel, imp, "v@:@@"), let method = class_getInstanceMethod(cls, sel) {
      method_setImplementation(method, imp)
    }
  }

  private static func registered(_ deviceToken: Data) {
    token = deviceToken
    error = nil
    Logger.info("encedo-push: APNs token received (\(deviceToken.count) bytes)")
    Messaging.messaging().apnsToken = deviceToken   // Firebase tells sandbox from production by the profile
    Messaging.messaging().token { fcm, err in
      if let fcm = fcm, !fcm.isEmpty {
        Logger.info("encedo-push: FCM token issued (\(fcm.count) characters)")
        plugin?.trigger("token", data: ["token": fcm] as JSObject)
      } else {
        Logger.error("encedo-push: Firebase gave no token: \(err?.localizedDescription ?? "empty")")
      }
    }
  }

  private static func failed(_ err: NSError) {
    error = err.localizedDescription
    Logger.error("encedo-push: APNs registration failed: \(err.localizedDescription)")
  }

  /// Calls `done` on the main queue once there is a token or an error, or at `until`.
  static func wait(until: Date, _ done: @escaping () -> Void) {
    if token != nil || error != nil || Date() >= until { done(); return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { wait(until: until, done) }
  }
}

extension PushPlugin: MessagingDelegate {
  func messaging(_ messaging: Messaging, didReceiveRegistrationToken fcmToken: String?) {
    guard let token = fcmToken, !token.isEmpty else { return }
    trigger("token", data: ["token": token] as JSObject)
  }
}

extension PushPlugin: UNUserNotificationCenterDelegate {
  /// A message while the app is in front: show nothing, hand it to the webview.
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                              withCompletionHandler handler: @escaping (UNNotificationPresentationOptions) -> Void) {
    emitMessage(notification.request.content.userInfo, event: "message")
    handler([.banner, .sound])
  }

  /// The person tapped the notification.
  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                              withCompletionHandler handler: @escaping () -> Void) {
    emitMessage(response.notification.request.content.userInfo, event: "tapped")
    handler()
  }
}

@_cdecl("init_plugin_encedo_push")
func initPlugin() -> Plugin {
  return PushPlugin()
}
