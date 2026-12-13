<script lang="ts">
  import { app } from "../lib/state.svelte";
  import { t, tr } from "../lib/i18n.svelte";
  import Masthead from "../lib/Masthead.svelte";
  import Switch from "../lib/Switch.svelte";
  import Help from "../lib/Help.svelte";

  // What Continue is waiting for, while it waits; and why it stopped, if it did.
  let step = $state<string | null>(null);
  let problem = $state<string | null>(null);

  async function proceed() {
    problem = null;
    step = "…";
    try {
      problem = await app.finishOnboarding((text) => (step = text));
    } finally {
      step = null;
    }
  }
</script>

<div class="screen">
  <Masthead />
  <div class="screen-body">
    <div class="page-head">
      <p class="eyebrow">Encedo HEM Authenticator</p>
      <h1>{t("This phone will answer for your module.")}
        <Help
          label={t("How this works")}
          parts={[
            { term: t("What happens here"), text: t("Every request to use a key, unlock a drive or change the module comes here first. Nothing happens until you allow it.") },
            { term: t("What this phone holds"), text: t("One private key per paired module, kept in the secure element. It signs your responses and never leaves the phone.") },
            { term: t("What it needs"), text: t("Notifications, to hear a request. The camera, to pair. Both are asked for when first used.") },
          ]}
        />
      </h1>
    </div>
    <div>
      <Switch label={t("Lock with biometrics")} hint={t("Face, fingerprint or screen lock on launch and after time away")} bind:checked={app.settings.biometric_lock} />
      <Switch label={t("Lock when in background")} hint={t("Ask again after switching apps, or after 5 min untouched")} bind:checked={app.settings.lock_on_background} />
    </div>
  </div>
  <div class="screen-actions">
    {#if problem}<p class="problem" role="alert">{tr(problem)}</p>{/if}
    <button class="button" disabled={step !== null} aria-busy={step !== null} onclick={proceed}>{step ?? t("Continue")}</button>
  </div>
</div>

<style>
  .problem { color: var(--exposed); font-size: 14px; line-height: 1.5; }
</style>
