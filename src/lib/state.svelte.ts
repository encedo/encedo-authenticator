import type { Settings } from "./api";
import { api, ApiError, type AnswerView, type AuditHealth, type PushStatus, type TestPush, type Family, type LogEntry, type ModuleView, type Outcome, type PairingPreview, type RefreshReport, type RequestView, type StoreStatus, type UpdateStatus } from "./api";
import { biometricAuth, biometricStatus, inTauri, trace, requestPushPermission, pushToken, errText, setPrivacy, startPush, uncover, type PushMessage, type PushState } from "./native";
import * as mock from "./mock";
import { listen } from "@tauri-apps/api/event";
import { tick } from "svelte";
import { locale, setLanguage, t, tr } from "./i18n.svelte";

/** One line of the card on the result screen. */
export type ResultRow = { label: string; value: string; mono?: boolean; big?: boolean };

/** Whether a push payload is a connection test; only routing, the core checks the rest. */
function isTestPush(encedo: string): boolean {
  try { const v = JSON.parse(encedo); return typeof v === "object" && v !== null && "test" in v; } catch { return false; }
}

/** The connection test's screen: the digits big, the module, when it was sent and how long it took. */
function testScreen(p: TestPush): Screen {
  const time = (s: number) => new Date(s * 1000).toTimeString().slice(0, 8);
  const took = p.sent_at != null ? Math.max(0, p.received_at - p.sent_at) : null;
  return {
    name: "result", outcome: "tested", title: t("Connection test"),
    rows: [
      { label: t("Code"), value: `${p.code.slice(0, 4)} ${p.code.slice(4)}`, mono: true, big: true },
      { label: t("Module"), value: p.module },
      { label: t("Sent"), value: p.sent_at != null ? t("{time} · arrived after {s} s", { time: time(p.sent_at), s: took ?? 0 }) : t("arrived {time}", { time: time(p.received_at) }) },
    ],
  };
}

/** "515646" -> "515 646": six digits read in two halves. */
export function fmtCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

/** What a new pairing amounts to: the name, the host only when the name is not
 * the host already, the account, and the KID the Manager lists this phone by. */
function pairedRows(label: string, host: string, account: string, kid: string, code?: string | null): ResultRow[] {
  const rows: ResultRow[] = [];
  if (code) rows.push({ label: t("Pairing code"), value: fmtCode(code), mono: true, big: true });
  rows.push({ label: t("Name"), value: label });
  if (host && host !== label) rows.push({ label: t("Host"), value: host, mono: true });
  if (account) rows.push({ label: t("Account"), value: account });
  rows.push({ label: t("KID"), value: kid, mono: true });
  return rows;
}

/** The card after an answer: the request in words, for how long, the key id
 * when a key was asked for, and the requester's note. */
function answerRows(req: RequestView, granted: boolean, periodSecs: number, writable: boolean): ResultRow[] {
  const rows: ResultRow[] = [{ label: t("Request"), value: tr(req.title) }];
  if (granted && req.ask_period) {
    const p = fmtPeriod(periodSecs);
    rows.push({ label: t("For"), value: req.ask_writable ? `${p} · ${writable ? t("read-write") : t("read-only")}` : p });
  }
  const kids = [...req.scope.matchAll(/keymgmt:use:([0-9a-fA-F]+)/g)].map((m) => m[1]);
  if (kids.length) rows.push({ label: kids.length === 1 ? t("Key id") : t("Key ids"), value: kids.join(" "), mono: true });
  if (req.note) rows.push({ label: t("Note"), value: req.note });
  return rows;
}

export type Screen =
  | { name: "welcome" }
  | { name: "lock" }
  | { name: "home" }
  | { name: "modules" }
  | { name: "module"; pid: string }
  | { name: "pair" }
  | { name: "pairConfirm"; preview: PairingPreview; raw: string }
  | { name: "request"; id: string }
  | { name: "result"; outcome: Outcome; title: string; detail?: string; rows?: ResultRow[]; pid?: string; head?: string; body?: string }
  | { name: "history"; pid?: string }
  | { name: "settings" }
  | { name: "about" }
  | { name: "licences" }
  | { name: "problem"; message: string; code?: string };

export type Tab = "home" | "modules" | "history" | "settings";

const SETTINGS_KEY = "encedo.settings.v2";

function loadLocalSettings(): Settings {
  const fallback: Settings = { biometric_lock: true, lock_on_background: true, theme: "system", onboarded: false, confirm_each_allow: false, language: "auto" };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

class AppState {
  settings = $state<Settings>(loadLocalSettings());
  screen = $state<Screen>({ name: "welcome" });
  modules = $state<ModuleView[]>(inTauri ? [] : mock.modules);
  pending = $state<RequestView[]>([]);
  /** The journal, newest first: everything but the running commentary. */
  log = $state<LogEntry[]>(inTauri ? [] : mock.journal);
  /** The commentary, fetched only when the History screen asks for it. */
  traceLog = $state<LogEntry[]>([]);
  health = $state<AuditHealth | null>(null);
  /** Which modules would wake this phone with its current push token. */
  pushStatus = $state<PushStatus | null>(null);
  /** Whether the storage is open, and what protects its key. */
  storeStatus = $state<StoreStatus | null>(null);
  /** Whether this build may still be used. */
  update = $state<UpdateStatus | null>(null);
  /** "Later" on the update screen: this launch carries on with this build. */
  updateDeferred = $state(false);
  online = $state(true);
  busy = $state(false);
  lastError = $state<string | null>(null);
  lastRefresh = $state<RefreshReport | null>(null);
  push = $state<PushState>({ status: inTauri ? "pending" : "unavailable" });
  ready = $state(!inTauri);
  /** Lock screen state. */
  unlocking = $state(false);
  lockError = $state<{ code?: string; message: string } | null>(null);
  /** A pairing link that arrived while another pairing was on screen: the
   *  person decides whether it replaces that one. */
  incomingLink = $state<string | null>(null);
  /** DEV-512: why the last Allow was not sent ("confirm every Allow" refused). */
  allowNote = $state<string | null>(null);
  private returnTo: Screen | null = null;
  private static readonly LOCK_AFTER_MS = 5000;
  /** DEV-512: this long untouched in front locks the app like going away does. */
  private static readonly IDLE_LOCK_MS = 5 * 60 * 1000;
  private lastActivity = Date.now();

  constructor() {
    $effect.root(() => {
      $effect(() => {
        const t = this.settings.theme;
        if (t === "system") document.documentElement.removeAttribute("data-theme");
        else document.documentElement.setAttribute("data-theme", t);
        setLanguage(this.settings.language);
        if (!inTauri) {
          try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch {}
        }
      });
    });
    if (!inTauri && this.settings.onboarded) this.screen = this.settings.biometric_lock ? { name: "lock" } : { name: "home" };
  }

  /** Load everything from the Rust core, then start push. Called once at launch. */
  async boot() {
    if (!inTauri) return;
    trace("boot");
    // Second source of the same signal, independent of the plugin channel:
    // the WebView reports page visibility when the app leaves the screen.
    let hiddenAt = 0;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); trace("visibility hidden"); }
      else { const away = hiddenAt ? Date.now() - hiddenAt : 0; hiddenAt = 0; trace(`visibility visible away=${away}`); this.onLifecycle("resumed", away); }
    });
    // DEV-512: a touch or a key keeps the app open; five minutes without one locks it.
    const touched = () => { this.lastActivity = Date.now(); };
    for (const ev of ["pointerdown", "keydown", "touchstart"]) document.addEventListener(ev, touched, { passive: true });
    setInterval(() => this.lockIfIdle(), 15_000);
    try {
      this.storeStatus = await api.storeStatus();
      if (this.storeStatus.open) {
        await this.loadStore();
        this.screen = this.firstScreen();
      } else {
        // The storage key is bound to the person, so nothing can be read until
        // the Locked screen has a confirmation.
        this.screen = { name: "lock" };
      }
    } catch (e) {
      const err = e as ApiError;
      this.screen = { name: "problem", message: err.message ?? t("Storage could not be opened: {e}", { e: String(e) }), code: err.code ?? "storage" };
    } finally {
      this.ready = true;
    }
    // The Manager open on this phone hands its pairing code over by link.
    void listen("pair-link", () => void this.checkPairLink()).catch(() => {});
    void this.checkPairLink();
    void this.checkUpdate();
    this.push = await startPush({
      onToken: (token) => { this.push = { ...this.push, status: "registered", token, error: undefined }; void this.tellPushToken(); },
      onMessage: (m) => {
        // The payload is evidence of what the module asked for, so it goes into
        // the journal before anything is done about it; the History screen is
        // where it is read back.
        void api.logPush(m.title, m.body, Object.keys(m.data).length ? JSON.stringify(m.data) : undefined, !!m.tapped).catch(() => {}).then(() => this.loadPushStatus());
        void this.onPush(m);
      },
      onLifecycle: (state, awayMs) => this.onLifecycle(state, awayMs),
    });
    if (this.storeStatus?.open) void this.tellPushToken();
    if (this.storeStatus?.open && this.settings.onboarded && !this.settings.biometric_lock) void this.refresh();
  }

  /** Whether an update screen is in front of everything else. */
  get updateShowing(): boolean {
    if (this.update?.level === "critical") return true;
    return this.update?.level === "recommended" && !this.updateDeferred && this.screen.name !== "welcome";
  }

  /** Carry on with this build; the screen returns at the next launch. */
  deferUpdate() {
    this.updateDeferred = true;
  }

  /** What Play has to say about this build. Cheap, and the answer is folded
   *  into what the phone already knew, so cutting the network changes nothing. */
  async checkUpdate() {
    if (!inTauri) return;
    this.update = await api.updateStatus().catch(() => this.update);
  }

  /** Hand the person to Play. */
  async startUpdate() {
    if (!inTauri) return;
    this.busy = true;
    try {
      await api.updateStart();
    } catch (e) {
      this.lastError = (e as ApiError).message ?? t("Play could not be opened.");
    } finally {
      this.busy = false;
    }
  }

  /** Development builds only: see the screens without publishing anything. */
  async simulateUpdate(level: "none" | "recommended" | "critical") {
    if (!inTauri) return;
    // Both verdicts take over the screen, so a new pretence starts undeferred.
    this.updateDeferred = false;
    this.update = await api.updateSimulate(level).catch(() => this.update);
  }

  /** Everything the screens read, once the storage is open. */
  private async loadStore() {
    const [settings, modules, log] = await Promise.all([api.settingsGet(), api.modules(), api.log()]);
    this.settings = settings;
    this.modules = modules;
    this.log = log;
    this.syncPrivacy();
    void this.loadHealth();
    void this.loadPushStatus();
  }

  private firstScreen(): Screen {
    if (!this.settings.onboarded) return { name: "welcome" };
    return this.settings.biometric_lock ? { name: "lock" } : { name: "home" };
  }

  /** Open the storage with a confirmation that has just been given. */
  private async openStore(): Promise<boolean> {
    try {
      this.storeStatus = await api.storeOpen();
      await this.loadStore();
      void this.tellPushToken();
      return true;
    } catch (e) {
      const err = e as ApiError;
      if (err.code === "key_lost") {
        this.screen = { name: "problem", message: err.message, code: "key_lost" };
      } else if (err.code === "auth_required") {
        this.lockError = { code: err.code, message: t("That confirmation is too old now. Confirm again.") };
      } else {
        this.fail(e);
      }
      return false;
    }
  }

  /** The lock can be on while the key is not bound to the person: a store made
   *  before the lock was turned on, or one carried across an upgrade. Nothing
   *  fixes that by itself, and the confirmation that just happened is exactly
   *  what binding needs, so it is done here. */
  private async bindKeyIfNeeded() {
    if (!inTauri) return;
    const s = this.storeStatus;
    if (!s?.open || s.bound_to_user || !s.credential || !this.settings.biometric_lock) return;
    try {
      await api.settingsSet($state.snapshot(this.settings));
      this.storeStatus = await api.storeStatus();
    } catch {
      // The next confirmation can try again; nothing is lost by not shouting.
    }
  }

  /** The key is gone: throw the unreadable store away and start over. */
  async resetStorage() {
    if (!inTauri) return;
    this.busy = true;
    try {
      this.storeStatus = await api.storeReset();
      await this.loadStore();
      this.screen = this.firstScreen();
    } catch (e) {
      this.fail(e, t("The storage could not be started over."));
    } finally {
      this.busy = false;
    }
  }

  async onPush(m: PushMessage) {
    const encedo = m.data?.encedo;
    let refresh = true;
    if (typeof encedo === "string") {
      // A connection test from the Manager: its eight digits on screen, nothing else to do.
      // Behind the lock (or a storage still shut) it waits and shows once the app is
      // unlocked: a tap on its notification lands here while the lock is up (2026-12-07).
      if (isTestPush(encedo)) {
        if (this.screen.name === "lock" || this.screen.name === "welcome") { this.waitingTest = encedo; return; }
        await this.showTest(encedo);
        return;
      }
      try { refresh = await api.pushPayload(encedo); } catch { refresh = true; }
      if (!refresh) await this.reloadModules();
    }
    if (refresh && this.screen.name !== "lock" && this.screen.name !== "welcome") await this.refresh();
  }

  get tab(): Tab | null {
    switch (this.screen.name) {
      case "home": return "home";
      case "modules": case "module": case "pairConfirm": return "modules";
      case "pair": return null;
      case "history": return "history";
      case "settings": case "about": case "licences": return "settings";
      default: return null;
    }
  }

  go(screen: Screen) { this.screen = screen; }
  goTab(tab: Tab) { this.screen = { name: tab }; }

  fail(e: unknown, fallback = t("Something went wrong.")) {
    const err = e instanceof ApiError ? e : null;
    // The storage is shut, not broken: a push woke the app while the phone was
    // locked, or the confirmation timed out. Ask again instead of crying failure.
    if (err?.code === "locked") {
      void api.storeStatus().then((s) => (this.storeStatus = s)).catch(() => {});
      this.lockNow();
      return;
    }
    this.lastError = err?.message ?? String((e as Error)?.message ?? fallback);
    void this.logApp("app.failed", "Something went wrong", `${err?.code ?? "unknown"}: ${this.lastError}`);
    this.screen = { name: "problem", message: this.lastError, code: err?.code };
  }

  // ---- the journal -------------------------------------------------------

  async loadLog() {
    if (!inTauri) return;
    try { this.log = await api.log(); } catch (e) { this.fail(e); }
  }

  async loadTrace() {
    if (!inTauri) return;
    try { this.traceLog = await api.log("trace" as Family); } catch { this.traceLog = []; }
  }

  /** Hand the current push token to the core, which offers it to every module
   *  whose broker entry holds another one, then read back where that left us. */
  async tellPushToken() {
    if (!inTauri) return;
    if (this.push.token && this.storeStatus?.open) await api.pushTokenChanged(this.push.token).catch(() => {});
    await this.loadPushStatus();
  }

  async loadPushStatus() {
    if (!inTauri || !this.storeStatus?.open) return;
    this.pushStatus = await api.pushStatus().catch(() => this.pushStatus);
  }

  async loadHealth() {
    if (!inTauri) return;
    this.health = await api.logVerify().catch(() => null);
  }

  async clearTrace() {
    if (!inTauri) { this.traceLog = []; return; }
    try { await api.logClearTrace(); } catch { /* nothing to clear */ }
    await this.loadTrace();
  }

  /** Lifecycle, lock and failure events; the core refuses any other kind. */
  private async logApp(kind: string, title: string, summary: string) {
    if (!inTauri) return;
    await api.logApp(kind, title, summary).catch(() => {});
  }

  async saveSettings() {
    if (!inTauri) return;
    this.syncPrivacy();
    try { await api.settingsSet($state.snapshot(this.settings)); } catch (e) { this.fail(e); }
  }

  /** "Allow screenshots" in Settings: lifts FLAG_SECURE on Android, off by
   *  default, in every build (owner, 2026-12-13). Kept in this webview's storage
   *  under its old key, so a development build keeps what was chosen there. */
  allowCapture = $state(AppState.readAllowCapture());
  private static readonly CAPTURE_KEY = "encedo.dev.allowCapture";
  private static readAllowCapture(): boolean {
    try { return localStorage.getItem(AppState.CAPTURE_KEY) === "1"; } catch { return false; }
  }
  setAllowCapture(on: boolean) {
    this.allowCapture = on;
    try { localStorage.setItem(AppState.CAPTURE_KEY, on ? "1" : "0"); } catch {}
    this.syncPrivacy();
  }

  /** Tell the native side whether to cover the app while it is away: only when
   *  coming back after LOCK_AFTER_MS would lock it. */
  private syncPrivacy() {
    const cover = this.settings.onboarded && this.settings.biometric_lock && this.settings.lock_on_background;
    void setPrivacy(cover, AppState.LOCK_AFTER_MS, this.allowCapture);
  }

  /** Continue on the welcome screen. With the lock on it waits for the person
   *  and then binds the storage key, which takes a moment: `step` says which of
   *  the two is under way, so the screen does not look stuck. A refusal stays on
   *  the welcome screen and is returned to be said there. */
  async finishOnboarding(step: (text: string) => void = () => {}): Promise<string | null> {
    if (this.settings.biometric_lock) {
      step(t("Confirm it is you…"));
      const problem = await this.setBiometricLock(true, () => step(t("Binding the storage key to you…")));
      if (problem) return problem;
    }
    this.settings.onboarded = true;
    await this.saveSettings();
    this.screen = { name: "home" };
    void this.askPushPermission();
    void this.refresh();
    void this.checkPairLink();
    return null;
  }

  async askPushPermission() {
    if (!inTauri) return;
    try {
      const granted = await requestPushPermission();
      this.push = { ...this.push, permission: granted ? "granted" : "denied" };
    } catch (e) {
      this.push = { ...this.push, error: errText(e) };
    }
  }

  /** Ask for the token again (Settings, "Try again"): a token that came is offered to the modules. */
  async retryPush() {
    if (!inTauri) return;
    this.push = { ...this.push, error: undefined, ...(await pushToken()) };
    if (this.push.token && this.storeStatus?.open) await this.tellPushToken();
  }

  /** Activity pause/resume from the native side; `awayMs` is measured there,
   *  because the webview only wakes up to read these on resume. */
  onLifecycle(state: "paused" | "resumed", awayMs: number) {
    trace(`lifecycle ${state} away=${awayMs} screen=${this.screen.name} unlocking=${this.unlocking} lock=${this.settings.biometric_lock}/${this.settings.lock_on_background} onboarded=${this.settings.onboarded}`);
    if (state === "paused") {
      if (!this.unlocking) {
        void this.logApp("app.background", "App left the screen", "");
        void api.logFlush().catch(() => {});
      }
      return;
    }
    if (!this.unlocking) {
      void this.logApp("app.foreground", "App came back", awayMs ? `away ${Math.round(awayMs / 1000)} s` : "");
      void this.checkUpdate();
    }
    // The native cover stays up until the screen decided on here is drawn.
    void tick().then(() => requestAnimationFrame(() => requestAnimationFrame(() => void uncover())));
    if (this.unlocking) return; // the biometric prompt itself pauses the activity
    const away = awayMs;
    const mustLock = this.settings.onboarded && this.settings.biometric_lock && this.settings.lock_on_background && away >= AppState.LOCK_AFTER_MS;
    if (mustLock && this.screen.name !== "lock" && this.screen.name !== "welcome") this.lockNow();
    else if (this.settings.onboarded && this.screen.name !== "lock" && this.screen.name !== "welcome") void this.refresh();
  }

  /** DEV-512: left untouched in front for five minutes, the app locks as if the
   *  person had walked away. Same switches as locking in the background. */
  private lockIfIdle() {
    if (!this.settings.onboarded || !this.settings.biometric_lock || !this.settings.lock_on_background || this.unlocking) return;
    if (this.screen.name === "lock" || this.screen.name === "welcome") return;
    if (Date.now() - this.lastActivity < AppState.IDLE_LOCK_MS) return;
    trace("idle lock");
    this.lockNow();
  }

  /** Ask the system who is there. On success the core is told, and the login
   *  context of the next answer is dated from now (DEV-512). */
  private async confirmPerson(reason: string, biometricOnly = false) {
    const r = await biometricAuth(reason, biometricOnly);
    if (r.ok && inTauri) {
      const bio = await biometricStatus();
      await api.userVerified(bio.available).catch(() => {});
    }
    return r;
  }

  lockNow() {
    const s = this.screen;
    if (s.name === "lock") return;
    void this.logApp("app.locked", "Locked", "waiting for you to confirm");
    this.returnTo = s.name === "welcome" || s.name === "problem" || s.name === "pair" ? null : s;
    this.lockError = null;
    this.screen = { name: "lock" };
  }

  /** Confirm the person with biometrics or the device credential, then carry on. */
  async unlock() {
    if (this.unlocking) return;
    // A closed storage has to be opened whatever the lock setting says: its key
    // is bound to the person.
    const closed = inTauri && this.storeStatus?.open === false;
    if (!inTauri || (!this.settings.biometric_lock && !closed)) { this.leaveLock(); return; }
    this.unlocking = true;
    this.lockError = null;
    try {
      const r = await this.confirmPerson(t("Confirm it is you"));
      if (r.ok) {
        if (closed && !(await this.openStore())) return;
        void this.logApp("app.unlocked", "Unlocked", closed ? "storage opened with your confirmation" : "confirmed on this phone");
        void this.bindKeyIfNeeded();
        this.leaveLock();
        return;
      }
      void this.logApp("app.lock_failed", "Not unlocked", r.message ?? r.code ?? "not confirmed");
      if (r.code === "biometryNotEnrolled" || r.code === "noDeviceCredential" || r.code === "passcodeNotSet") {
        // Nothing on this phone can confirm the person: the lock cannot hold.
        // DEV-512: said plainly, and the person has to acknowledge it on the Lock screen.
        this.settings.biometric_lock = false;
        await this.saveSettings();
        this.lockError = {
          code: r.code,
          message: t("This phone has no screen lock, so the app cannot ask who you are and its lock is off. Anyone holding the phone can approve requests, and every answer tells the module nobody was verified. Set a screen lock in the system settings, then turn the app lock back on."),
        };
        return;
      }
      this.lockError = { code: r.code, message: r.message ?? t("Not confirmed.") };
    } finally {
      this.unlocking = false;
      // leaveLock ran while `unlocking` was still set, so its own check of a
      // waiting pairing link was turned away; ask again now it is cleared.
      if (this.screen.name !== "lock") void this.checkPairLink();
    }
  }

  private leaveLock() {
    this.lastActivity = Date.now();
    this.screen = this.returnTo ?? { name: "home" };
    this.returnTo = null;
    void this.refresh(this.screen.name === "home");
    void this.checkPairLink();
    const test = this.waitingTest;
    this.waitingTest = null;
    if (test) void this.showTest(test);
  }

  /** A connection test that arrived behind the lock: the raw payload, read once unlocked. */
  private waitingTest: string | null = null;

  /** The core checks the test (a module paired here, eight digits) and the screen shows it. */
  private async showTest(encedo: string) {
    try {
      const test = await api.pushTest(encedo);
      if (test) this.screen = testScreen(test);
    } catch {
      // the storage is shut (the app came back from the background): after the unlock
      this.waitingTest = encedo;
    }
  }

  /** The lock is both the screen lock and the protection of the storage key, so
   *  either direction needs one confirmation: turning it on binds the key to the
   *  person, turning it off unbinds it. Returns a message when it cannot. */
  async setBiometricLock(on: boolean, confirmed: () => void = () => {}): Promise<string | null> {
    const revert = () => { this.settings.biometric_lock = !on; };
    if (inTauri) {
      this.unlocking = true; // the prompt pauses the activity; do not treat the return as "came back"
      try {
        const r = await this.confirmPerson(on ? t("Confirm to turn the lock on") : t("Confirm to turn the lock off"));
        if (!r.ok) {
          revert();
          if (r.code === "noDeviceCredential" || r.code === "passcodeNotSet" || r.code === "biometryNotEnrolled") {
            return t("This phone has no screen lock, so the app cannot lock itself and cannot bind the storage key to you. Set one in the system settings first.");
          }
          return r.message ?? (on ? t("Not confirmed; the lock stays off.") : t("Not confirmed; the lock stays on."));
        }
      } finally {
        this.unlocking = false;
      }
    }
    this.settings.biometric_lock = on;
    if (!inTauri) return null;
    confirmed();
    try {
      await api.settingsSet($state.snapshot(this.settings));
      this.storeStatus = await api.storeStatus();
      return null;
    } catch (e) {
      revert();
      const err = e as ApiError;
      if (err.code === "no_credential") return t("This phone has no screen lock, so the storage key cannot be bound to you.");
      if (err.code === "auth_required") return t("That confirmation is too old now. Try again.");
      return err.message ?? t("The setting could not be saved.");
    }
  }

  module(pid: string): ModuleView | undefined { return this.modules.find((m) => m.pid === pid); }
  request(id: string): RequestView | undefined { return this.pending.find((r) => r.id === id); }

  async reloadModules() {
    if (!inTauri) return;
    try {
      [this.modules, this.log] = await Promise.all([api.modules(), api.log()]);
      void this.loadHealth();
    } catch (e) {
      this.fail(e);
    }
  }

  /** Ask the broker what is waiting. Shows the first new request straight away. */
  async refresh(show = true) {
    if (!inTauri || this.busy) return;
    this.busy = true;
    try {
      const fresh = await api.refresh();
      this.online = true;
      // in the order they came: the ones already on screen keep their places,
      // new ones go after them (the core orders a batch by expiry)
      const known = new Map(this.pending.map((r, i) => [r.id, i]));
      const list = [...fresh].sort((a, b) => (known.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (known.get(b.id) ?? Number.MAX_SAFE_INTEGER));
      this.pending = list;
      this.log = await api.log();
      this.lastRefresh = await api.lastRefresh().catch(() => null);
      if (show && list.length && this.screen.name !== "request") this.screen = { name: "request", id: list[0].id };
    } catch (e) {
      const err = e as ApiError;
      this.lastRefresh = await api.lastRefresh().catch(() => null);
      if (err.code === "network" || err.code === "timeout" || err.code === "unavailable") this.online = false;
      else this.fail(e);
    } finally {
      this.busy = false;
    }
  }

  /** Demo only (browser): pretend a push arrived for the first module. */
  simulateRequest(kind: Parameters<typeof mock.makeRequest>[0]) {
    const mod = this.modules[0] ?? mock.modules[0];
    const req = mock.makeRequest(kind, mod);
    this.pending = [...this.pending, req];
    this.screen = { name: "request", id: req.id };
  }

  async resolve(id: string, allow: boolean, periodSecs: number, writable: boolean, keep?: string[]) {
    const req = this.request(id);
    if (!req) return;
    if (!inTauri) {
      const detail = mock.summary(req, periodSecs, writable);
      this.pending = this.pending.filter((r) => r.id !== id);
      this.log = [mock.entry(allow ? "request.granted" : "request.denied", req.title, detail, req.pid, allow ? "granted" : "denied"), ...this.log];
      this.screen = { name: "result", outcome: allow ? "granted" : "denied", title: req.title, detail, rows: answerRows(req, allow, periodSecs, writable) };
      return;
    }
    this.allowNote = null;
    // DEV-512 / DEV-511: a confirmation for this Allow, asked before anything
    // is sent, when the requester demands one (`uv` in `ctx`) or "confirm every
    // Allow" is on. Biometrics only when it is demanded, or when the person
    // chose to confirm every Allow on a phone that has them. Refused, the
    // request stays on screen and nothing leaves the phone; the core checks the
    // demand again before it answers.
    if (allow) {
      const wanted = req.uv ?? null;
      const confirmEach = this.settings.biometric_lock && this.settings.confirm_each_allow;
      let method: "bio" | "pin" | null = null;
      if (wanted || confirmEach) {
        const bio = await biometricStatus();
        if (wanted === "bio" && !bio.available) {
          this.allowNote = t("This request needs your fingerprint or face, and none is set up on this phone, so it cannot be allowed here. Deny it, or set up biometrics and ask again.");
          return;
        }
        method = wanted === "bio" || (confirmEach && bio.available) ? "bio" : "pin";
      }
      if (method) {
        this.unlocking = true; // the prompt pauses the activity; do not treat the return as "came back"
        try {
          const r = await this.confirmPerson(method === "bio" ? t("Confirm to allow with your fingerprint or face") : t("Confirm to allow"), method === "bio");
          if (!r.ok) { this.allowNote = r.message ?? t("Not confirmed, so nothing was sent."); return; }
          await api.approvalVerified(id, method);
        } finally {
          this.unlocking = false;
        }
      }
    }
    this.busy = true;
    try {
      const a: AnswerView = allow ? await api.allow(id, periodSecs, writable, keep) : await api.deny(id);
      this.pending = this.pending.filter((r) => r.id !== id);
      this.log = await api.log();
      this.modules = await api.modules();
      void this.loadHealth();
      // granted / denied: what was asked in words, not the sealed scope; any other
      // outcome keeps the core's line, which says what went wrong
      const rows = a.outcome === "granted" || a.outcome === "denied" ? answerRows(req, a.outcome === "granted", periodSecs, writable) : undefined;
      this.screen = { name: "result", outcome: a.outcome, title: a.title, detail: a.detail, rows };
    } catch (e) {
      // DEV-511: the demand of `ctx` was not met; nothing was sent, the request stays.
      if (e instanceof ApiError && e.code === "verification") { this.allowNote = e.message; return; }
      this.pending = this.pending.filter((r) => r.id !== id);
      this.fail(e);
    } finally {
      this.busy = false;
    }
  }

  expire(id: string) {
    const req = this.request(id);
    if (!req) return;
    this.pending = this.pending.filter((r) => r.id !== id);
    this.screen = { name: "result", outcome: "expired", title: req.title };
    void this.refresh(false);
  }

  /** Take a waiting `encedo-auth://pair` link once a pairing can be shown: the
   *  storage is open and the person is past the Welcome and Lock screens. The
   *  link stays in the core until then. A pairing already on screen is not
   *  replaced without asking. */
  async checkPairLink() {
    if (!inTauri || !this.ready || !this.storeStatus?.open || !this.settings.onboarded) return;
    if (this.screen.name === "lock" || this.screen.name === "welcome" || this.unlocking) return;
    const link = await api.pairLinkTake().catch(() => null);
    if (!link) return;
    trace("pair link opened");
    if (this.screen.name === "pairConfirm") { this.incomingLink = link; return; }
    await this.scanned(link);
  }

  /** The person chose the link over the pairing on screen. */
  async acceptIncomingLink() {
    const link = this.incomingLink;
    this.incomingLink = null;
    if (link) await this.scanned(link);
  }

  dismissIncomingLink() { this.incomingLink = null; }

  /** "Paste code": the core reads the clipboard now, and only now. An empty
   *  clipboard is said on the Pair screen (the message is returned); a code
   *  that fails goes the way a scanned one does. */
  async pasteCode(): Promise<string | null> {
    if (!inTauri) {
      const text = (await navigator.clipboard?.readText().catch(() => "")) ?? "";
      if (!text.trim()) return t("The clipboard is empty.");
      await this.scanned(text.trim());
      return null;
    }
    this.busy = true;
    try {
      const preview = await api.pairPaste();
      this.incomingLink = null;
      this.screen = { name: "pairConfirm", preview, raw: "" };
      return null;
    } catch (e) {
      if (e instanceof ApiError && e.code === "clipboard") return tr(e.message);
      this.fail(e, t("The code could not be read."));
      return null;
    } finally {
      this.busy = false;
    }
  }

  async scanned(raw: string) {
    if (!inTauri) {
      this.screen = { name: "pairConfirm", preview: { link: raw, user: "alex", hostname: "hem-wh.encedo.local", email: "alex@example.com", issuer: { city: "Warsaw", country: "PL", ip: "203.0.113.7" }, already_paired: false }, raw };
      return;
    }
    this.busy = true;
    try {
      const preview = await api.pairScan(raw);
      this.incomingLink = null;
      this.screen = { name: "pairConfirm", preview, raw };
    } catch (e) {
      this.fail(e, t("The code could not be read."));
    } finally {
      this.busy = false;
    }
  }

  async completePairing(label: string, preview: PairingPreview) {
    this.incomingLink = null;
    if (!inTauri) {
      const pid = crypto.randomUUID();
      this.modules = [...this.modules, { pid, aid: "mock-key-not-a-real-aid", label, host: preview.hostname, user: preview.user, email: preview.email, paired_at: Math.floor(Date.now() / 1000), last_used: null }];
      this.screen = { name: "result", outcome: "paired", title: t("Pair this phone"), rows: pairedRows(label, preview.hostname, preview.email || preview.user, "mock-key-not-a-real-aid", "515646"), pid };
      return;
    }
    this.busy = true;
    try {
      const m = await api.pairConfirm(label, this.push.token);
      await this.reloadModules();
      this.screen = { name: "result", outcome: "paired", title: t("Pair this phone"), rows: pairedRows(m.label, m.host, m.email || m.user, m.aid, m.pair_code), pid: m.pid };
    } catch (e) {
      this.fail(e, t("Pairing failed."));
    } finally {
      this.busy = false;
    }
  }

  async refusePairing(preview: PairingPreview) {
    this.incomingLink = null;
    if (inTauri) { try { await api.pairRefuse(this.push.token); } catch { /* best effort */ } await this.reloadModules(); }
    this.screen = { name: "result", outcome: "denied", title: t("Pair this phone"), detail: preview.hostname };
  }

  /** Unpair at the broker and locally. Returns the broker's objection, if any, so the screen can offer a local-only removal. */
  async unpair(pid: string): Promise<string | null> {
    if (!inTauri) { this.modules = this.modules.filter((m) => m.pid !== pid); this.screen = { name: "modules" }; return null; }
    this.busy = true;
    try {
      await api.unpair(pid);
      await this.reloadModules();
      this.screen = { name: "modules" };
      return null;
    } catch (e) {
      return (e as Error).message ?? String(e);
    } finally {
      this.busy = false;
    }
  }

  /** The pairing code on the Manager was another: unpair at once (the broker
   *  stops routing to this phone), or at least forget the module here when the
   *  broker cannot be reached. */
  async cancelPairing(pid: string) {
    const m = this.module(pid);
    const rows: ResultRow[] = m ? [{ label: t("Module"), value: m.label }] : [];
    if (inTauri) {
      this.busy = true;
      try {
        try { await api.unpair(pid); } catch { await api.forget(pid); rows.push({ label: t("Broker"), value: t("not reached; the module is gone from this phone only") }); }
        await this.reloadModules();
      } catch (e) {
        this.busy = false;
        this.fail(e, t("Could not remove the module."));
        return;
      }
      this.busy = false;
    } else {
      this.modules = this.modules.filter((x) => x.pid !== pid);
    }
    this.screen = { name: "result", outcome: "unpaired", title: t("Pairing cancelled"), rows, head: t("Pairing cancelled."), body: t("This phone dropped its key for the module. Stop the pairing in the Manager too.") };
  }

  /** Drop the module from this phone only. */
  async forget(pid: string) {
    if (!inTauri) { this.modules = this.modules.filter((m) => m.pid !== pid); this.screen = { name: "modules" }; return; }
    this.busy = true;
    try {
      await api.forget(pid);
      await this.reloadModules();
      this.screen = { name: "modules" };
    } catch (e) {
      this.fail(e, t("Could not remove the module."));
    } finally {
      this.busy = false;
    }
  }
}

export const app = new AppState();

/** Just the clock, for a row in the journal. */
export function fmtTime(secs: number): string {
  return new Date(secs * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
}

/** The heading above a run of entries: today, yesterday, or the date. */
export function dayLabel(secs: number): string {
  const d = new Date(secs * 1000);
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const days = Math.floor((midnight.getTime() - d.getTime()) / 86_400_000);
  if (days < 0) return t("Today");
  if (days < 1) return t("Yesterday");
  return d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

export function fmtDate(secs: number): string {
  return new Date(secs * 1000).toLocaleDateString(locale(), { year: "numeric", month: "short", day: "numeric" });
}
export function fmtDateTime(secs: number): string {
  const d = new Date(secs * 1000);
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  return today ? t("today, {time}", { time }) : d.toLocaleDateString(locale(), { day: "numeric", month: "short" }) + ", " + time;
}
export function shortPid(pid: string): string {
  return pid.slice(0, 4) + "…" + pid.slice(-4);
}
/** The periods offered; the module cuts a token at 12 h (FW 1.3, DEV-519). */
export const PERIODS: { secs: number; label: string }[] = [
  { secs: 900, label: "15 min" }, { secs: 3600, label: "1 h" }, { secs: 14400, label: "4 h" }, { secs: 43200, label: "12 h" },
];

/** 1800 -> "30 min", 7200 -> "2 h", as the core labels a period. */
export function fmtPeriod(secs: number): string {
  if (secs >= 3600 && secs % 3600 === 0) return `${secs / 3600} h`;
  if (secs % 60 === 0) return `${secs / 60} min`;
  return `${secs} s`;
}
