<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { app } from "../lib/state.svelte";
  import { t, tr } from "../lib/i18n.svelte";
  import { cancelScan, inTauri, openAppSettings, scanQr, scanZoomRange, setScanZoom } from "../lib/native";
  import { PREFERRED_START, clampToStep, zoomPlan, type ZoomPlan } from "../lib/qrzoom";
  import Masthead from "../lib/Masthead.svelte";

  let status = $state<"idle" | "scanning" | "denied" | "error">("idle");
  let error = $state("");
  let pasted = $state("");
  let pasteNote = $state("");
  let alive = true;

  // The camera's own zoom, where it has one: same plan as encedo-chat
  // (lib/qrzoom.ts), opening at arm's length rather than 1x. The range is only
  // known once CameraX has bound the lens, so it is polled for a few seconds.
  let zoom = $state<ZoomPlan | null>(null);
  let ratio = $state(1);

  async function watchZoom() {
    zoom = null;
    for (let i = 0; i < 12 && alive && status === "scanning"; i++) {
      const r = await scanZoomRange();
      if (r) {
        zoom = zoomPlan({ zoom: { min: r.min, max: r.max, step: 0.1 } });
        ratio = zoom ? clampToStep(r.current, zoom.min, zoom.max, zoom.step) : 1;
        return;
      }
      await new Promise((f) => setTimeout(f, 300));
    }
  }

  async function onZoom(e: Event) {
    if (!zoom) return;
    const v = clampToStep(Number((e.target as HTMLInputElement).value), zoom.min, zoom.max, zoom.step);
    ratio = v;
    await setScanZoom(v);
  }

  async function start() {
    status = "scanning";
    void watchZoom();
    try {
      const raw = await scanQr(PREFERRED_START);
      if (!alive) return;
      if (raw === null) { status = "idle"; return; }
      await app.scanned(raw);
    } catch (e) {
      const msg = String(e);
      status = msg.includes("permission") ? "denied" : "error";
      error = msg;
    }
  }

  onMount(() => { if (inTauri) void start(); });
  onDestroy(() => { alive = false; void cancelScan(); });

  function leave() { app.go({ name: "modules" }); }

  async function paste() {
    if (status === "scanning") { await cancelScan(); status = "idle"; }
    pasteNote = (await app.pasteCode()) ?? "";
  }
</script>

<div class="screen">
  <Masthead back={leave} backLabel={t("Modules")} />
  <div class="screen-body scan">
    <div class="page-head">
      <p class="eyebrow" class:exposed={status === "denied" || status === "error"}>{t("Pair a module")}</p>
      {#if status === "denied"}
        <h1>{t("The camera is off limits.")}</h1>
        <p>{t("Allow the camera for Encedo HEM Authenticator in the system settings, then come back.")}</p>
      {:else if status === "error"}
        <h1>{t("The camera did not start.")}</h1>
        <p class="mono" style="font-size:12.5px">{error}</p>
      {:else}
        <h1>{t("Scan the code the Manager shows.")}</h1>
        <p>{t("Manager on this phone? Tap Open in Authenticator there, or Copy link there and Paste code here.")}</p>
      {/if}
    </div>
    {#if !inTauri || status === "error" || status === "denied"}
      <div class="field">
        <label for="paste">{t("Paste what the code says")}</label>
        <input id="paste" class="mono" bind:value={pasted} placeholder={'{"link":"https://api.encedo.com/…","user":…}'} />
        <button class="button small" disabled={!pasted.trim() || app.busy} onclick={() => app.scanned(pasted.trim())}>{t("Use this code")}</button>
      </div>
    {/if}
    {#if pasteNote}<p class="eyebrow exposed" role="alert">{tr(pasteNote)}</p>{/if}
    <div class="viewfinder">
      <div class="frame"><i></i><i></i><i></i><i></i></div>
      {#if zoom && status === "scanning"}
        <div class="zoom-row">
          <span class="zoom-lab">{ratio.toFixed(1)}x</span>
          <input type="range" min={zoom.min} max={zoom.max} step={zoom.step} value={ratio} oninput={onZoom} aria-label={t("Camera zoom")} />
        </div>
      {:else}
        <div class="hint">{status === "scanning" ? t("Manager · Paired phones · Pair a phone") : inTauri ? t("camera off") : t("no camera in a browser")}</div>
      {/if}
    </div>
  </div>
  <div class="screen-actions row">
    <button class="button plain" onclick={leave}>{t("Cancel")}</button>
    <!-- The Manager on this same phone: "Copy link" there, t("Paste code") here.
         The clipboard is read only on this tap. -->
    <button class="button plain" disabled={app.busy} onclick={paste}>{t("Paste code")}</button>
    {#if status === "denied"}
      <button class="button" onclick={() => openAppSettings()}>{t("Open settings")}</button>
    {:else if inTauri && status !== "scanning"}
      <button class="button" onclick={start}>{t("Scan again")}</button>
    {:else if !inTauri}
      <button class="button" onclick={() => app.scanned(JSON.stringify({ link: "https://api.encedo.com/notify/pairing/3f9a…", user: "alex", hostname: "hem-wh.encedo.local", email: "alex@example.com" }))}>{t("Simulate a scan")}</button>
    {/if}
  </div>
</div>
