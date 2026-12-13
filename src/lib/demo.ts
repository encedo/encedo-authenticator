import { app } from "./state.svelte";
import type { DemoKind } from "./mock";

/** Mockup phase only: `?demo=<screen>&theme=dark` opens a screen directly, for
 *  screenshots and browser previews. Goes away with the mock data. */
export function openDemo(d: string | null, theme?: string | null) {
  if (theme === "dark" || theme === "light" || theme === "system") app.settings.theme = theme;
  if (!d) return;
  app.pending = [];
  app.online = true;
  app.settings.onboarded = true;
  const first = app.modules[0];
  switch (d) {
    case "welcome": app.settings.onboarded = false; app.go({ name: "welcome" }); break;
    case "lock": app.go({ name: "lock" }); break;
    case "home": app.go({ name: "home" }); break;
    case "home-pending": app.simulateRequest("keymgmt:use"); app.simulateRequest("storage:disk"); app.go({ name: "home" }); break;
    case "offline": app.online = false; app.go({ name: "home" }); break;
    case "modules": app.go({ name: "modules" }); break;
    case "module": app.go({ name: "module", pid: first.pid }); break;
    case "pair": app.go({ name: "pair" }); break;
    case "pair-confirm": void app.scanned(JSON.stringify({ link: "https://api.encedo.com/notify/pairing/3f9a…", user: "alex", hostname: "hem-wh.encedo.local", email: "alex@example.com" })); break;
    case "history": app.go({ name: "history" }); break;
    case "settings": app.go({ name: "settings" }); break;
    case "about": app.go({ name: "about" }); break;
    case "licences": app.go({ name: "licences" }); break;
    case "must-update":
      app.update = { level: "critical", required_version: 2000034, current_version: 2000033, priority: 5, stale_days: 2, can_update_in_app: true, checked_at: Math.floor(Date.now() / 1000), note: null, pretended: true };
      break;
    case "update-soon":
      app.update = { level: "recommended", required_version: 2000034, current_version: 2000033, priority: 2, stale_days: 3, can_update_in_app: true, checked_at: Math.floor(Date.now() / 1000), note: null, pretended: true };
      app.go({ name: "home" });
      break;
    case "granted": app.go({ name: "result", outcome: "granted", title: "Unlock a drive", detail: "disk0 · read-write · 1 h" }); break;
    case "denied": app.go({ name: "result", outcome: "denied", title: "Delete the log" }); break;
    case "paired": app.go({ name: "result", outcome: "paired", title: "Pair this phone", pid: first.pid, rows: [{ label: "Pairing code", value: "515 646", mono: true, big: true }, { label: "Name", value: "hem-wh.encedo.local" }, { label: "Account", value: "alex@example.com" }, { label: "KID", value: "pQ3v8m0tZk1wRj7yXc2bN5aL9sE4dF6gH0iJ1kM2nO8=", mono: true }] }); break;
    case "expired": app.go({ name: "result", outcome: "expired", title: "Use the key" }); break;
    case "tested": app.go({ name: "result", outcome: "tested", title: "Connection test", rows: [{ label: "Code", value: "4821 0937", mono: true, big: true }, { label: "Module", value: first.host }, { label: "Sent", value: "19:42:07 · arrived after 2 s" }] }); break;
    case "problem": app.go({ name: "problem", message: "api.encedo.com did not answer within 10 seconds. The request, if any, is still open on the module." }); break;
    // states the screen catalogue (scripts/screens.mjs) shows besides the plain ones
    case "home-empty": app.modules = []; app.log = []; app.go({ name: "home" }); break;
    case "module-history": app.go({ name: "history", pid: first.pid }); break;
    case "already-paired":
      app.go({ name: "pairConfirm", raw: "{}", preview: { link: "https://api.encedo.com/notify/register/challenge/3f9a…", user: "alex", hostname: first.host, email: "alex@example.com", issuer: { city: "Warsaw", country: "PL", ip: "203.0.113.7" }, already_paired: true } });
      break;
    case "pair-cancelled": app.go({ name: "result", outcome: "unpaired", title: "Pairing cancelled", rows: [{ label: "Module", value: "hem-wh.encedo.local" }], head: "Pairing cancelled.", body: "This phone dropped its key for the module. Stop the pairing in the Manager too." }); break;
    case "granted-rows": app.go({ name: "result", outcome: "granted", title: "Use the key", rows: [{ label: "Request", value: "Use the key" }, { label: "For", value: "15 min" }, { label: "Key id", value: "2ba3f1e0c9a4b7d8e6f5a3c2b1d0e9f8", mono: true }, { label: "Note", value: "Sign release 2.4.0" }] }); break;
    case "cancelled": app.go({ name: "result", outcome: "cancelled", title: "Shut down", detail: "system:shutdown · 15 min · withdrawn" }); break;
    case "error": app.go({ name: "result", outcome: "error", title: "Change the configuration", detail: "system:config · 15 min · the broker did not answer in time" }); break;
    case "rejected": app.go({ name: "result", outcome: "rejected", title: "Read the log", detail: "logger:get · 15 min · refused (401)" }); break;
    case "unpaired": app.go({ name: "result", outcome: "unpaired", title: "Unpair", detail: "Office PPA · my.ence.do" }); break;
    case "request-uvbio": app.simulateRequest("system:upgrade"); Object.assign(app.pending.at(-1)!, { uv: "bio", note: "Firmware 1.3.2 rollout" }); break;
    case "request-uvpin": app.simulateRequest("logger:del"); Object.assign(app.pending.at(-1)!, { uv: "pin" }); break;
    case "request-nobio": app.simulateRequest("system:upgrade"); Object.assign(app.pending.at(-1)!, { uv: "bio" }); app.allowNote = "This request needs your fingerprint or face, and none is set up on this phone, so it cannot be allowed here. Deny it, or set up biometrics and ask again."; break;
    case "request-ttl": app.simulateRequest("logger:del"); Object.assign(app.pending.at(-1)!, { ttl: 1800 }); break;
    case "request-ro": app.simulateRequest("storage:disk"); Object.assign(app.pending.at(-1)!, { scope: "storage:disk0", ask_writable: false, writable_default: false }); break;
    case "request-longnote": app.simulateRequest("keymgmt:use"); Object.assign(app.pending.at(-1)!, { note: "Sign release 2.4.0 of the gateway image, built on the release laptop, session 7f3a, asked by the build team for the monthly release" }); break;
    case "request-gone": app.go({ name: "request", id: "gone" }); break;
    default:
      if (d.startsWith("request-")) app.simulateRequest(d.slice(8) as DemoKind);
  }
}

export function applyDemoParams() {
  const p = new URLSearchParams(location.search);
  // `&lang=pl` (or en, auto): the screens in that language, for store shots and checks
  const lang = p.get("lang");
  if (lang === "pl" || lang === "en" || lang === "auto") app.settings.language = lang;
  openDemo(p.get("demo"), p.get("theme"));
  // `&at=<selector>` (or `end`) scrolls the screen body there, for store shots
  // whose point sits below the fold.
  const at = p.get("at");
  if (at) setTimeout(() => {
    const body = document.querySelector<HTMLElement>(".screen-body");
    if (!body) return;
    if (/^\d+$/.test(at)) { body.scrollTop = Number(at); return; }
    const el = at === "end" ? null : document.querySelector<HTMLElement>(at);
    body.scrollTop = el ? el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 12 : body.scrollHeight;
  }, 400);
  (window as unknown as { __encedoDemo: typeof openDemo }).__encedoDemo = openDemo;
}
