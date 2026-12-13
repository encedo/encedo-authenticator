<script lang="ts">
  import { onMount } from "svelte";
  import { app } from "../lib/state.svelte";
  import { t, tn } from "../lib/i18n.svelte";
  import { api } from "../lib/api";
  import { missingForStore, product, publisher } from "../lib/publisher";
  import Masthead from "../lib/Masthead.svelte";
  import Help from "../lib/Help.svelte";
  import { inTauri, openPage } from "../lib/native";

  let info = $state<{ version: string; platform: string; broker: string }>({ version: "2.0.0", platform: "browser", broker: "api.encedo.com" });
  let libraries = $state<number | null>(null);

  onMount(async () => {
    if (inTauri) info = await api.appInfo().catch(() => info);
    const data = await import("../lib/licences.json");
    libraries = data.default.groups.reduce((n, g) => n + g.items.length, 0);
  });

  const missing = $derived(missingForStore());
</script>

{#snippet page(url: string)}
  <a class="page-link" href={url} onclick={(e) => { e.preventDefault(); openPage(url); }}>{url.replace(/^https:\/\//, "")}</a>
{/snippet}

<div class="screen">
  <Masthead back={() => app.go({ name: "settings" })} backLabel={t("Settings")} />
  <div class="screen-body">
    <div class="page-head">
      <p class="eyebrow">{t("About")}</p>
      <h1>
        {t("Keys stay inside; this phone responds for you.")}
        <Help
          label={t("What this app is")}
          parts={[
            { term: t("Its half of the job"), text: t("The Authenticator is the other half of every sensitive operation on an Encedo HEM: the module asks, this phone signs the response.") },
            { term: t("What leaves the phone"), text: t("A signed yes or no, and a push token so the broker can wake the app. Nothing else.") },
            { term: t("What stays"), text: t("One private key per module, in the secure element, and ninety days of history, encrypted on this phone.") },
          ]}
        />
      </h1>
    </div>

    <div class="card">
      <div class="card-head"><span>{product}</span><span class="v mono">{info.version}</span></div>
      <dl class="status-grid">
        <div><dt>{t("Platform")}</dt><dd class="mono">{info.platform}</dd></div>
        <div><dt>{t("Made for")}</dt><dd>Encedo HEM</dd></div>
        <div class="wide"><dt>{t("Broker")}</dt><dd class="mono">{info.broker}</dd></div>
        <div class="wide"><dt>{t("Protocol")}</dt><dd class="mono">X25519 · HMAC-SHA256 · AES-128-CBC · JWT HS256</dd></div>
        <div class="wide"><dt>{t("Storage")}</dt><dd class="mono">{t("AES-256-GCM, key in the secure element")}</dd></div>
      </dl>
    </div>

    <div class="card" class:exposed={missing.length > 0}>
      <div class="card-head">
        <span>{t("Publisher")}
          <Help
            label={t("Why this is here")}
            parts={[
              { term: t("What the stores ask for"), text: t("Google Play and the App Store both want a legal name, a contact address and a public privacy policy before they take an app.") },
              { term: t("Where it comes from"), text: t("One file in the source, src/lib/publisher.ts, so the app and both listings say the same thing.") },
            ]}
          />
        </span>
        <span class="v">{publisher.name}</span>
      </div>
      <dl class="status-grid">
        <div class="wide"><dt>{t("Legal name")}</dt><dd class:pending={!publisher.legal}>{publisher.legal || t("not settled")}</dd></div>
        <div class="wide"><dt>{t("Registered address")}</dt><dd class:pending={!publisher.address}>{publisher.address || t("not settled")}</dd></div>
        <div class="wide"><dt>{t("Register")}</dt><dd class="mono" class:pending={!publisher.registration}>{publisher.registration || t("not settled")}</dd></div>
        <div class="wide"><dt>{t("Contact")}</dt><dd class="mono" class:pending={!publisher.contact}>{publisher.contact || t("not settled")}</dd></div>
        <div class="wide"><dt>{t("Privacy policy")}</dt><dd class:pending={!publisher.privacy}>{#if publisher.privacy}{@render page(publisher.privacy)}{:else}{t("not settled")}{/if}</dd></div>
        {#if publisher.terms}<div class="wide"><dt>{t("Terms")}</dt><dd>{@render page(publisher.terms)}</dd></div>{/if}
      </dl>
      {#if missing.length}
        <div class="status-note">{t("Before a store will take this app: {list}. Nothing else is outstanding on the publisher's side.", { list: missing.map((m) => t(m)).join(", ") })}</div>
      {/if}
    </div>

    <div class="card">
      <div class="card-head"><span>{t("Open source")}</span><span class="v">{libraries === null ? "…" : tn(libraries, "{n} library", "{n} libraries")}</span></div>
      <div class="status-note">{t("This app is built on work other people gave away. Every library it ships, its version, its licence and who holds the copyright.")}</div>
      <div class="card-foot">
        <span>{t("attribution")}</span>
        <button class="button quiet small" onclick={() => app.go({ name: "licences" })}>{t("Show the list")}</button>
      </div>
    </div>

    <p class="note">© {new Date().getFullYear()} {publisher.name}</p>
  </div>
</div>

<style>
  /* The address is the link: underlined in the sealed colour, the whole line a target. */
  .page-link { color: var(--sealed); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; -webkit-tap-highlight-color: transparent; }
</style>
