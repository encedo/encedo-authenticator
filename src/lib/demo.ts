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
    case "pair-confirm": void app.scanned(JSON.stringify({ link: "https://api.encedo.com/notify/pairing/3f9a…", user: "chris", hostname: "hem-wh.encedo.local", email: "chris@encedo.com" })); break;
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
    case "paired": app.go({ name: "result", outcome: "paired", title: "Pair this phone", rows: [{ label: "Name", value: "hem-wh.encedo.local" }, { label: "Account", value: "chris@encedo.com" }, { label: "KID", value: "pQ3v8m0tZk1wRj7yXc2bN5aL9sE4dF6gH0iJ1kM2nO8=", mono: true }] }); break;
    case "expired": app.go({ name: "result", outcome: "expired", title: "Use the key" }); break;
    case "problem": app.go({ name: "problem", message: "api.encedo.com did not answer within 10 seconds. The request, if any, is still open on the module." }); break;
    default:
      if (d.startsWith("request-")) app.simulateRequest(d.slice(8) as DemoKind);
  }
}

export function applyDemoParams() {
  const p = new URLSearchParams(location.search);
  openDemo(p.get("demo"), p.get("theme"));
  (window as unknown as { __encedoDemo: typeof openDemo }).__encedoDemo = openDemo;
}
