// Native plugin access, in one place, with browser fallbacks so the mockup
// still runs in a plain tab. Keys and the protocol stay in Rust; this module
// only moves display data and a push token.
import { t } from "./i18n.svelte";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
export const IOS = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

/** A line in logcat from the webview (no-op in a browser). */
export function trace(msg: string) {
  if (!inTauri) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("trace", { msg })).catch(() => {});
}

export interface PushState {
  status: "unavailable" | "pending" | "registered" | "denied" | "error";
  token?: string;
  permission?: "granted" | "denied" | "unknown";
  error?: string;
}

export interface PushMessage {
  /** Unix seconds. */
  at: number;
  title?: string;
  body?: string;
  data: Record<string, unknown>;
  tapped?: boolean;
}

/** Scan one QR code with the camera behind a transparent webview. Returns the
 *  content, or null when the user cancelled or the camera is not available. */
export async function scanQr(zoom?: number): Promise<string | null> {
  if (!inTauri) return null;
  const s = await import("@tauri-apps/plugin-barcode-scanner");
  let p = await s.checkPermissions();
  if (p !== "granted" && p !== "denied") p = await s.requestPermissions();
  if (p !== "granted") throw new Error("camera permission denied");
  document.documentElement.classList.add("scanning");
  try {
    const r = await s.scan({ windowed: true, formats: [s.Format.QRCode], cameraDirection: "back", zoom } as Parameters<typeof s.scan>[0]);
    return r.content;
  } catch (e) {
    if (String(e).toLowerCase().includes("cancel")) return null;
    throw e;
  } finally {
    document.documentElement.classList.remove("scanning");
  }
}

export async function cancelScan() {
  if (!inTauri) return;
  const s = await import("@tauri-apps/plugin-barcode-scanner");
  await s.cancel().catch(() => {});
  document.documentElement.classList.remove("scanning");
}

export interface ZoomRange { min: number; max: number; current: number }

/** The lens's zoom range while the scanner runs; null before the camera is bound. */
export async function scanZoomRange(): Promise<ZoomRange | null> {
  if (!inTauri) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  try { return await invoke<ZoomRange>("plugin:barcode-scanner|zoom_range"); } catch { return null; }
}

export async function setScanZoom(ratio: number): Promise<number | null> {
  if (!inTauri) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  try { return (await invoke<{ ratio: number }>("plugin:barcode-scanner|set_zoom", { ratio })).ratio; } catch { return null; }
}

export async function openAppSettings() {
  if (!inTauri) return;
  const s = await import("@tauri-apps/plugin-barcode-scanner");
  await s.openAppSettings();
}

type PushHandlers = {
  onToken: (token: string) => void;
  onMessage: (m: PushMessage) => void;
  onLifecycle?: (state: "paused" | "resumed", awayMs: number) => void;
};

export interface BiometricStatus {
  available: boolean;
  /** "touch" | "face" | "iris" | "none" */
  kind: string;
  error?: string;
  code?: string;
}

export async function biometricStatus(): Promise<BiometricStatus> {
  if (!inTauri) return { available: false, kind: "none", error: "not on a phone" };
  try {
    const b = await import("@tauri-apps/plugin-biometric");
    const s = await b.checkStatus();
    const kind = s.biometryType === b.BiometryType.FaceID ? "face" : s.biometryType === b.BiometryType.TouchID ? "touch" : s.biometryType === b.BiometryType.Iris ? "iris" : "none";
    return { available: s.isAvailable, kind, error: s.error, code: s.errorCode };
  } catch (e) {
    return { available: false, kind: "none", error: String(e) };
  }
}

/** Ask the system to confirm the person; the device PIN/pattern is an accepted
 *  fallback unless `biometricOnly` (DEV-511: a request that demands biometrics). */
export async function biometricAuth(reason: string, biometricOnly = false): Promise<{ ok: boolean; code?: string; message?: string }> {
  if (!inTauri) return { ok: true };
  // iOS: the keystore asks, and keeps the confirmation for the bound key's read
  // that follows, so the person is asked once and not twice (passcode twice on a
  // phone without Face ID). A biometrics-only request stays with the plugin.
  if (IOS && !biometricOnly) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      return await invoke<{ ok: boolean; code?: string; message?: string }>("plugin:encedo-keystore|confirm", { reason });
    } catch (e) {
      return { ok: false, message: errText(e) };
    }
  }
  try {
    const b = await import("@tauri-apps/plugin-biometric");
    await b.authenticate(reason, { allowDeviceCredential: !biometricOnly, title: "Encedo HEM Authenticator", cancelTitle: t("Cancel"), confirmationRequired: false });
    return { ok: true };
  } catch (e) {
    const err = e as { code?: string; message?: string } | string;
    if (typeof err === "string") return { ok: false, message: err };
    return { ok: false, code: err?.code, message: err?.message ?? String(e) };
  }
}

const PUSH = "encedo-push";

/** What a plugin's rejection says: iOS hands JS an object, Android a string, so String(e) gave "[object Object]". */
export function errText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && typeof (e as { message?: unknown }).message === "string") return (e as { message: string }).message;
  try { return JSON.stringify(e); } catch { return String(e); }
}

type PermissionMap = { notifications: "granted" | "denied" | "prompt" | "prompt-with-rationale" };

/** Attach FCM listeners and fetch the current token. Safe to call once at start. */
export async function startPush(h: PushHandlers): Promise<PushState> {
  if (!inTauri) return { status: "unavailable" };
  const { invoke, addPluginListener } = await import("@tauri-apps/api/core");
  const toMessage = (raw: unknown, tapped = false): PushMessage => {
    const r = (raw ?? {}) as Record<string, unknown>;
    return {
      at: Math.floor(Date.now() / 1000),
      title: r.title as string | undefined,
      body: r.body as string | undefined,
      data: (r.data as Record<string, unknown>) ?? {},
      tapped,
    };
  };
  try {
    await addPluginListener<{ token: string }>(PUSH, "token", ({ token }) => h.onToken(token));
    await addPluginListener(PUSH, "message", (m) => h.onMessage(toMessage(m)));
    await addPluginListener(PUSH, "tapped", (m) => h.onMessage(toMessage(m, true)));
    await addPluginListener<{ state: "paused" | "resumed"; awayMs: number }>(PUSH, "lifecycle", (ev) => {
      trace("lifecycle event " + JSON.stringify(ev));
      try { h.onLifecycle?.(ev.state, ev.awayMs ?? 0); } catch (e) { trace("lifecycle handler failed " + String(e)); }
    });
  } catch (e) {
    return { status: "error", error: "listeners: " + String(e) };
  }
  // A notification tap that launched the app came before the listeners: the plugin kept it.
  try {
    const tap = await invoke<{ data?: Record<string, unknown> }>(`plugin:${PUSH}|take_tap`);
    if (tap?.data && Object.keys(tap.data).length) h.onMessage(toMessage(tap, true));
  } catch (e) {
    trace("take_tap: " + String(e));
  }
  return pushToken();
}

/** The permission and the token, asked again: at start, and from "Try again" in Settings. */
export async function pushToken(): Promise<PushState> {
  if (!inTauri) return { status: "unavailable" };
  const { invoke } = await import("@tauri-apps/api/core");
  let permission: PushState["permission"] = "unknown";
  try {
    const p = await invoke<PermissionMap>(`plugin:${PUSH}|check_permissions`);
    permission = p.notifications === "granted" ? "granted" : p.notifications === "denied" ? "denied" : "unknown";
  } catch { /* older Android: no runtime permission */ }
  try {
    const { token } = await invoke<{ token: string }>(`plugin:${PUSH}|get_token`);
    return { status: "registered", token, permission };
  } catch (e) {
    const msg = errText(e);
    // A build without the push entitlement: the system never hands out an APNs token.
    if (/aps-environment|entitlement/i.test(msg)) {
      return { status: "unavailable", error: t("This build is not allowed push by Apple (no aps-environment entitlement). Requests still arrive while the app is open."), permission };
    }
    return { status: "error", error: msg, permission };
  }
}

/** Android: cover the app while it is away when the lock is on, and keep
 *  FLAG_SECURE unless a development build asked to allow screenshots. */
export async function setPrivacy(cover: boolean, lockAfterMs: number, allowCapture: boolean): Promise<void> {
  if (!inTauri) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke(`plugin:${PUSH}|set_privacy`, { cover, lockAfterMs, allowCapture }).catch((e) => trace("set_privacy failed " + String(e)));
}

/** Take the cover away once what may be seen has been drawn. */
export async function uncover(): Promise<void> {
  if (!inTauri) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke(`plugin:${PUSH}|uncover`).catch(() => {});
}

export async function requestPushPermission(): Promise<boolean> {
  if (!inTauri) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  const p = await invoke<PermissionMap>(`plugin:${PUSH}|request_permissions`);
  return p.notifications === "granted";
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/** A page off the phone (the privacy policy, the terms) in the system's
 *  browser. A webview does not leave the app for a plain link, so the opener
 *  plugin hands the address to the system; its capability lets through only
 *  rkv.pl/authenticator. In a browser the page opens in a new tab. */
export async function openPage(url: string): Promise<void> {
  if (!inTauri) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url).catch((e) => trace("openUrl failed " + errText(e)));
}
