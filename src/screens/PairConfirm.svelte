<script lang="ts">
  import { app } from "../lib/state.svelte";
  import { t } from "../lib/i18n.svelte";
  import type { PairingPreview } from "../lib/api";
  import Masthead from "../lib/Masthead.svelte";
  import Help from "../lib/Help.svelte";
  let { preview, raw }: { preview: PairingPreview; raw: string } = $props();
  // The whole host, not its first label: "my.ence.do" reads as a module,
  // "my" does not. The field is editable anyway.
  // svelte-ignore state_referenced_locally
  let name = $state(preview.hostname || t("New module"));
  let showLink = $state(false);
</script>

<div class="screen">
  <Masthead back={() => app.go({ name: "pair" })} backLabel={t("Scan")} />
  <div class="screen-body">
    <div class="page-head">
      <p class="eyebrow" class:exposed={preview.already_paired}>{preview.already_paired ? t("Pairing · already paired") : t("Pairing · link verified")}</p>
      {#if preview.already_paired}
        <h1>{t("This phone already responds to {host}.", { host: preview.hostname })}
          <Help
            label={t("Why this is blocked")}
            parts={[{ term: t("Already paired"), text: t("The module is in the list. Pairing again would put a second key in its keychain; unpair first if that is what you want.") }]}
          />
        </h1>
      {:else}
        <h1>{t("Incoming pairing request.")}
          <Help
            label={t("What pairing does")}
            parts={[
              { term: t("On the module"), text: t("Pairing puts a new key in the module's keychain. The Manager waits for your reply.") },
              { term: t("On the broker"), text: t("This phone is subscribed, so the module can wake it for every request.") },
              { term: t("The link"), text: t("It was fetched and its request parsed; the reply is signed with a key made just now for this module.") },
            ]}
          />
        </h1>
      {/if}
    </div>
    {#if app.incomingLink}
      <!-- A second pairing code came by link: never swap the one on screen without asking. -->
      <div class="card">
        <div class="card-head"><span>{t("Another pairing code")}</span><span class="v">{t("link")}</span></div>
        <div class="card-body">
          <p>{t("The Manager opened a new pairing code. Show it instead of this one?")}</p>
          <div class="row-actions">
            <button class="button small plain" disabled={app.busy} onclick={() => app.dismissIncomingLink()}>{t("Keep this one")}</button>
            <button class="button small" disabled={app.busy} onclick={() => app.acceptIncomingLink()}>{t("Show the new code")}</button>
          </div>
        </div>
      </div>
    {/if}
    <div class="card asking">
      <div class="card-head"><span>{t("Request")}</span></div>
      <dl class="status-grid">
        <div class="wide"><dt>{t("Host")}</dt><dd class="mono">{preview.hostname || "—"}</dd></div>
        <div class="wide"><dt>{t("Account")}</dt><dd>{preview.email || preview.user || "—"}</dd></div>
        <div><dt>{t("Asked from")}</dt><dd>{preview.issuer ? `${preview.issuer.city}, ${preview.issuer.country}` : t("unknown place")}</dd></div>
        <div><dt>{t("Address")}</dt><dd class="mono">{preview.issuer?.ip ?? "—"}</dd></div>
      </dl>
    </div>
    <div class="field">
      <div class="field-row">
        <span class="label">{t("Pairing link")}</span>
        <button class="button quiet small" aria-expanded={showLink} onclick={() => (showLink = !showLink)}>{showLink ? t("Hide") : t("Show")}</button>
      </div>
      {#if showLink}<div class="blob">{preview.link}</div>{/if}
    </div>
    <div class="field">
      <label for="label">{t("Name on this phone")}</label>
      <input id="label" bind:value={name} placeholder={t("Module label")} />
      <span class="hint">{t("The name is seen only on this device.")}</span>
    </div>
  </div>
  <div class="screen-actions row">
    <button class="button exposed" disabled={app.busy} onclick={() => app.refusePairing(preview)}>{t("Refuse")}</button>
    <button class="button" disabled={app.busy || preview.already_paired} onclick={() => app.completePairing(name.trim() || preview.hostname, preview)}>{app.busy ? t("Pairing…") : t("Pair")}</button>
  </div>
</div>
