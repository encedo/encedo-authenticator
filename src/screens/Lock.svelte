<script lang="ts">
  import { onMount } from "svelte";
  import { app } from "../lib/state.svelte";
  import { t, tn, tr } from "../lib/i18n.svelte";
  import Mark from "../lib/Mark.svelte";
  // Before the storage is open nothing has been read yet, not even the settings:
  // the key itself waits for the confirmation.
  const closed = $derived(app.storeStatus?.open === false);
  // DEV-512: no screen lock on the phone: the app lock went off, and the person acknowledges it here.
  const noLock = $derived(["biometryNotEnrolled", "noDeviceCredential", "passcodeNotSet"].includes(app.lockError?.code ?? ""));
  onMount(() => {
    // The browser demo of this screen stays on it, for screenshots.
    if (new URLSearchParams(location.search).get("demo") === "lock") return;
    // Give the activity a moment to be in front before the system prompt.
    const timer = setTimeout(() => void app.unlock(), 250);
    return () => clearTimeout(timer);
  });
</script>

<div class="screen">
  <div class="screen-body centered">
    <div class="stack">
      <Mark size={44} />
      <div class="page-head" style="padding-top:0">
        <p class="eyebrow" class:exposed={!!app.lockError} class:muted={!app.lockError}>{noLock ? t("Lower security") : app.lockError ? t("Not confirmed") : t("Locked")}</p>
        <h1>{closed ? t("This phone is locked.") : app.pending.length ? tn(app.pending.length, "{N} request waiting for you.", "{N} requests waiting for you.") : t("Nothing is waiting for you.")}</h1>
        {#if app.lockError}
          <p>{tr(app.lockError.message)}</p>
        {:else if app.unlocking}
          <p>{t("Confirm it is you with your fingerprint, face or screen lock.")}</p>
        {:else if closed}
          <p>{t("Your keys and history are sealed with a key this phone only releases after you confirm. Nothing has been read yet.")}</p>
        {:else}
          <p>{t("Unlock to see who is asking and for what.")}</p>
        {/if}
      </div>
    </div>
  </div>
  <div class="screen-actions">
    <button class="button" disabled={app.unlocking} onclick={() => app.unlock()}>{app.unlocking ? t("Waiting for the system…") : noLock ? t("I understand, continue") : app.lockError ? t("Try again") : t("Unlock")}</button>
  </div>
</div>
