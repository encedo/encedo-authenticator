package com.encedo.push

import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebView
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.RemoteMessage

/**
 * Commands: getToken, requestPermissions, checkPermissions (base class).
 * Events: "token" {token}, "message" {title, body, data}, "tapped" {data},
 * "lifecycle" {state: "paused" | "resumed"} (the app lock and the refresh on return hang on it).
 * Privacy: setPrivacy {cover, lockAfterMs, allowCapture}, uncover.
 */
@InvokeArg
class PrivacyArgs {
    var cover: Boolean = false
    var lockAfterMs: Long = 5000
    var allowCapture: Boolean = false
}

@TauriPlugin(
    permissions = [
        Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications")
    ]
)
class PushPlugin(private val activity: Activity) : Plugin(activity) {

    companion object {
        const val CHANNEL = "encedo_requests"
        @Volatile var instance: PushPlugin? = null
        private val systemKeys = setOf(
            "from", "collapse_key", "message_id", "google.message_id", "google.sent_time",
            "google.ttl", "google.original_priority", "google.delivered_priority", "gcm.n.analytics_data",
            "profile", "android.intent.extra.REFERRER"
        )
    }

    override fun load(webView: WebView) {
        instance = this
        ensureChannel()
        // A tap that started the app arrives before the webview listens: kept for takeTap.
        startTap = deliverTap(activity.intent)
        // The app leaving and coming back, not this activity: Tauri 2.12 calls a
        // plugin's onPause/onResume for every activity pause, our own dialogs
        // included (biometric prompt, permission requests), and a lock that fires
        // on the biometric prompt would ask again for ever. Process-level, as
        // Tauri 2.11's TauriLifecycleObserver was when MainActivity registered it.
        activity.runOnUiThread {
            ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
                override fun onPause(owner: LifecycleOwner) = appPaused()
                override fun onResume(owner: LifecycleOwner) = appResumed()
            })
        }
    }

    /** The data of the notification tap that launched the app, until the webview asks. */
    @Volatile private var startTap: JSObject? = null

    @Command
    fun takeTap(invoke: Invoke) {
        val tap = startTap
        startTap = null
        invoke.resolve(tap ?: JSObject())
    }

    /** The channel the backend addresses (`android.notification.channel_id`). A
     *  notification for a channel that does not exist is dropped on Android 8+. */
    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = activity.getSystemService(NotificationManager::class.java) ?: return
        // Created again on every start: for a channel that exists this only renames
        // it, so its name follows the phone's language (values-pl). The person's own
        // choices for it (sound, importance) stay as they set them.
        val ch = NotificationChannel(CHANNEL, activity.getString(R.string.encedo_push_channel_name), NotificationManager.IMPORTANCE_HIGH)
        ch.description = activity.getString(R.string.encedo_push_channel_description)
        nm.createNotificationChannel(ch)
    }

    override fun onNewIntent(intent: Intent) {
        deliverTap(intent)
    }

    private var pausedAt = 0L

    // The webview is frozen while the activity is paused, so anything sent on
    // pause is only read on resume; the time away is therefore measured here.
    private fun appPaused() {
        pausedAt = System.currentTimeMillis()
        if (coverOnPause) showCover()
        lifecycle("paused", 0)
    }

    private fun appResumed() {
        val away = if (pausedAt > 0) System.currentTimeMillis() - pausedAt else 0
        // Back before the lock would fire: what was on screen may show again.
        // Otherwise the cover stays until the webview has drawn the Locked
        // screen and calls uncover, with a timeout in case it never does.
        if (cover != null) {
            if (away < lockAfterMs) hideCover()
            else activity.window.decorView.postDelayed({ hideCover() }, 3000)
        }
        lifecycle("resumed", away)
    }

    // --- Privacy: what the app shows stays out of recents, screenshots and the
    // first frames after coming back, while the lock is on.

    private var coverOnPause = false
    private var lockAfterMs = 5000L
    private var cover: View? = null

    /** A plain view in the window's ground colour over the webview. Added while
     *  the app is away, so the frame shown on return is this, not the last screen. */
    private fun showCover() {
        activity.runOnUiThread {
            if (cover != null) return@runOnUiThread
            val content = activity.findViewById<ViewGroup>(android.R.id.content) ?: return@runOnUiThread
            val v = View(activity)
            v.background = activity.window.decorView.background?.constantState?.newDrawable()
            if (v.background == null) v.setBackgroundColor(android.graphics.Color.BLACK)
            v.isClickable = true // swallows touches meant for what is underneath
            content.addView(v, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            cover = v
        }
    }

    private fun hideCover() {
        activity.runOnUiThread {
            val v = cover ?: return@runOnUiThread
            (v.parent as? ViewGroup)?.removeView(v)
            cover = null
        }
    }

    /** The webview says whether the lock is on (then cover while away) and whether
     *  the person allowed screenshots (Settings, off by default; owner, 2026-12-13:
     *  in release builds too, no longer only in .dev). */
    @Command
    fun setPrivacy(invoke: Invoke) {
        val args = invoke.parseArgs(PrivacyArgs::class.java)
        coverOnPause = args.cover
        lockAfterMs = args.lockAfterMs
        val capture = args.allowCapture
        activity.runOnUiThread {
            if (capture) activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            else activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
        if (!coverOnPause) hideCover()
        invoke.resolve()
    }

    /** The webview has drawn what may be seen (the Locked screen, or the screen it was on). */
    @Command
    fun uncover(invoke: Invoke) {
        hideCover()
        invoke.resolve()
    }

    private fun lifecycle(state: String, awayMs: Long) {
        Log.i("EncedoPush", "lifecycle $state away=$awayMs listeners=${hasListener("lifecycle")}")
        val payload = JSObject()
        payload.put("state", state)
        payload.put("awayMs", awayMs)
        trigger("lifecycle", payload)
    }

    @Command
    fun getToken(invoke: Invoke) {
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            if (task.isSuccessful && !task.result.isNullOrEmpty()) {
                val result = JSObject()
                result.put("token", task.result)
                invoke.resolve(result)
            } else {
                invoke.reject("FCM token unavailable: " + (task.exception?.message ?: "empty"))
            }
        }
    }

    override fun requestPermissions(invoke: Invoke) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            getPermissionState("notifications") == PermissionState.GRANTED
        ) {
            invoke.resolve(state())
            return
        }
        requestPermissionForAlias("notifications", invoke, "notificationsCallback")
    }

    @PermissionCallback
    fun notificationsCallback(invoke: Invoke) {
        invoke.resolve(state())
    }

    private fun state(): JSObject {
        val s = JSObject()
        val granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            getPermissionState("notifications") == PermissionState.GRANTED
        s.put("notifications", if (granted) "granted" else "denied")
        return s
    }

    fun onToken(token: String) {
        val payload = JSObject()
        payload.put("token", token)
        trigger("token", payload)
    }

    fun onMessage(message: RemoteMessage) {
        val payload = JSObject()
        message.notification?.let {
            payload.put("title", it.title)
            payload.put("body", it.body)
        }
        val data = JSObject()
        for ((k, v) in message.data) data.put(k, v)
        payload.put("data", data)
        trigger("message", payload)
    }

    /** A system-shown notification opens the launcher intent with the data keys as extras. */
    private fun deliverTap(intent: Intent?): JSObject? {
        val extras = intent?.extras ?: return null
        val data = JSObject()
        var any = false
        for (k in extras.keySet()) {
            if (k in systemKeys) continue
            val v = extras.get(k) ?: continue
            data.put(k, v.toString())
            any = true
        }
        if (!any) return null
        val payload = JSObject()
        payload.put("data", data)
        trigger("tapped", payload)
        intent.replaceExtras(android.os.Bundle())
        return payload
    }
}
