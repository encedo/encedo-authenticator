<script lang="ts">
  // One screen, two tempers. A release nobody may skip has no way past it; a
  // release that is merely newer says so once a launch and then steps aside.
  import { app } from "../lib/state.svelte";
  import { t, tn, tr } from "../lib/i18n.svelte";
  import Help from "../lib/Help.svelte";

  const u = $derived(app.update);
  const blocking = $derived(u?.level === "critical");
  const inPlace = $derived(u?.can_update_in_app ?? false);
  // The blocking screen covers Settings, including the button that started a
  // pretence, so a development build gets its way back here.
  const pretended = $derived(u?.pretended ?? false);
</script>

<div class="screen">
  <div class="screen-body centered">
    <div class="stack">
      <div class="mark-big" class:exposed={blocking}>
        {#if blocking}
          <svg viewBox="0 0 20 20"><path d="M10 4v7M10 15v1" /></svg>
        {:else}
          <svg viewBox="0 0 20 20"><path d="M10 15V5M6 9l4-4 4 4" /></svg>
        {/if}
      </div>
      <div class="page-head" style="padding-top:0">
        <p class="eyebrow" class:exposed={blocking} class:muted={!blocking}>{blocking ? t("Must be updated") : t("Update waiting")}</p>
        <h1>
          {blocking ? t("This version cannot be used.") : t("A newer version is ready.")}
          <Help
            label={blocking ? t("Why the app stopped") : t("What this is about")}
            parts={blocking
              ? [
                  { term: t("What happened"), text: t("The publisher marked a newer release as one nobody may skip. That is only done for a fault that puts your modules at risk, so this build answers nothing until it is replaced.") },
                  { term: t("What was wrong"), text: t("The release notes say it: What's new, on the app's page in Play.") },
                  { term: t("Your modules"), text: t("They are untouched. Nothing was unpaired, and the keys on this phone are where they were.") },
                  { term: t("If Play cannot do it here"), text: t("This build did not come from Play, so the button opens the store page instead and the new version is installed from there.") },
                ]
              : [
                  { term: t("Nothing is wrong"), text: t("This build still answers your modules. The newer one is simply better, and the release notes say how.") },
                  { term: t("Later"), text: t("Carries on with this build. The screen comes back the next time the app starts, until the newer version is installed.") },
                  { term: t("Your modules"), text: t("An update changes nothing about them: the keys stay on this phone, in the secure element.") },
                ]}
          />
        </h1>
        <p>
          {blocking
            ? t("A release that fixes a security fault is waiting. Until it is installed, this app will not answer a module.")
            : t("A newer release is in Play. What changed is in its release notes.")}
        </p>
      </div>

      <div class="card" class:exposed={blocking}>
        <div class="card-head"><span>{t("This build")}</span><span class="v mono">{u?.current_version ?? "—"}</span></div>
        <dl class="status-grid">
          <div><dt>{blocking ? t("Needed") : t("Waiting")}</dt><dd class="mono">{u?.required_version ?? "—"}</dd></div>
          <div><dt>{t("Urgency")}</dt><dd>{u ? t("{n} of 5", { n: u.priority }) : "—"}</dd></div>
          {#if (u?.stale_days ?? -1) >= 0}
            <div class="wide"><dt>{t("Behind by")}</dt><dd>{tn(u?.stale_days ?? 0, "{n} day", "{n} days")}</dd></div>
          {/if}
          <div class="wide"><dt>{t("What changed")}</dt><dd>{t("Written in the release notes; the button below opens them with the update.")}</dd></div>
        </dl>
      </div>
    </div>
  </div>
  <div class="screen-actions">
    <button class="button" disabled={app.busy} onclick={() => app.startUpdate()}>
      {app.busy ? t("Opening Play…") : inPlace ? t("Update now") : t("Open Play")}
    </button>
    {#if app.lastError}
      <p class="note risk">{tr(app.lastError)}</p>
    {/if}
    {#if blocking}
      <button class="button plain" onclick={() => app.checkUpdate()}>{t("Check again")}</button>
      {#if pretended}
        <button class="button plain" onclick={() => app.simulateUpdate("none")}>{t("Leave the pretence (development build)")}</button>
      {/if}
    {:else}
      <button class="button plain" onclick={() => app.deferUpdate()}>{t("Later")}</button>
    {/if}
  </div>
</div>
