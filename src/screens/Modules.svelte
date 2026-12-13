<script lang="ts">
  import { app, fmtDate } from "../lib/state.svelte";
  import { t, tn } from "../lib/i18n.svelte";
  import Masthead from "../lib/Masthead.svelte";
  import Help from "../lib/Help.svelte";
</script>

<div class="screen">
  <Masthead />
  <div class="screen-body">
    <div class="page-head">
      <p class="eyebrow">{t("Paired modules")}</p>
      <h1>{app.modules.length ? tn(app.modules.length, "{N} module can ask you.", "{N} modules can ask you.") : t("No module can ask you yet.")}
        <Help
          label={t("About paired modules")}
          parts={[
            { term: t("Pairing"), text: t("A paired module sends its requests to this phone. Open the Manager, choose Paired phones, and scan the code it shows.") },
            { term: t("Unpairing"), text: t("Removes this phone from the module's keychain as well, so requests stop at once.") },
          ]}
        />
      </h1>
    </div>
    <div class="card">
      <div class="card-head"><span>{t("Paired")}</span><span class="v">{tn(app.modules.length, "{n} module", "{n} modules")}</span></div>
      {#if app.modules.length}
        <ul class="records">
          {#each app.modules as m (m.pid)}
            <li><button class="rowbtn" onclick={() => app.go({ name: "module", pid: m.pid })}>
              <span class="main"><span class="name truncate">{m.label}</span><span class="sub">{m.label === m.host ? "" : `${m.host} · `}{t("paired {date}", { date: fmtDate(m.paired_at) })}</span></span>
              <svg class="chev" viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" /></svg>
            </button></li>
          {/each}
        </ul>
      {:else}
        <div class="empty">{t("Open the Manager, choose Paired phones, and scan the code it shows.")}</div>
      {/if}
    </div>
  </div>
  <div class="screen-actions">
    <button class="button" onclick={() => app.go({ name: "pair" })}>{t("Pair a module")}</button>
  </div>
</div>
