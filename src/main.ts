import { mount } from "svelte";
import "./app.css";
import App from "./App.svelte";
import { applyDemoParams } from "./lib/demo";
import { app as state } from "./lib/state.svelte";

// Android: MainActivity already pads the content view by the system bars, and
// a recent WebView also reports them as env(safe-area-inset-*) under
// viewport-fit=cover, so counting them here too doubled the gap above the
// masthead and below the tab bar. iOS has no native padding and keeps env().
if (/Android/i.test(navigator.userAgent)) document.documentElement.classList.add("android");

applyDemoParams();
void state.boot();

const app = mount(App, { target: document.getElementById("app")! });

export default app;
