<script lang="ts">
  import { app, fmtDateTime, fmtTime, shortPid } from "../lib/state.svelte";
  import { t, tn, tr } from "../lib/i18n.svelte";
  import Masthead from "../lib/Masthead.svelte";
  import Help from "../lib/Help.svelte";
  import { onMount } from "svelte";
  import { inTauri } from "../lib/native";

  // Until push is certain, the phone asks the broker itself while this screen
  // is open. Cheap: allbypid with a handful of pids.
  onMount(() => {
    if (!inTauri) return;
    const timer = setInterval(() => { if (app.modules.length && !app.busy) void app.refresh(); }, 15_000);
    return () => clearInterval(timer);
  });

  const DAY = 86_400;
  const answers = $derived(app.log.filter((e) => e.outcome !== null));
  const recent = $derived(answers.filter((e) => e.at > Math.floor(Date.now() / 1000) - DAY).slice(0, 4));
  const n = $derived(app.pending.length);
  const heading = $derived(
    !app.online ? t("This phone is off the network.") : n ? tn(n, "{N} request is waiting for you.", "{N} requests are waiting for you.") : t("Nothing is waiting for you."),
  );
  const pushLine = $derived(
    app.push.status === "registered"
      ? t("Registered on this phone, so a request wakes the app even when it is closed.")
      : app.push.status === "pending"
        ? t("Registering with the notification service.")
        : t("Off in this build, so this screen asks the broker every 15 seconds instead."),
  );
</script>

<div class="screen">
  <Masthead />
  <div class="screen-body">
    <div class="page-head">
      <p class="eyebrow" class:exposed={!app.online}>{t("Now")}</p>
      <h1>
        {heading}
        <Help
          label={t("What this screen is doing")}
          parts={[
            { term: t("Push"), text: pushLine },
            { term: t("Modules"), text: tn(app.modules.length, "{N} module can ask you. A request from anything else is refused.", "{N} modules can ask you. A request from anything else is refused.") },
            ...(app.online ? [] : [{ term: t("Off the network"), text: t("A response cannot be sent. The module keeps waiting, then gives up on its own.") }]),
            ...(app.busy ? [{ term: t("Right now"), text: t("Asking the broker what is waiting.") }] : []),
          ]}
        />
      </h1>
    </div>

    {#if app.update?.level === "recommended"}
      <div class="card">
        <div class="card-head"><span>{t("Update waiting")}</span><span class="v">{t("build {v}", { v: app.update.required_version })}</span></div>
        <div class="status-note">{t("A newer version is in Play. Nothing is wrong with this one; the release notes say what changed.")}</div>
        <div class="card-foot">
          <span>{t("this build: {v}", { v: app.update.current_version })}</span>
          <button class="button quiet small" disabled={app.busy} onclick={() => app.startUpdate()}>{t("Update")}</button>
        </div>
      </div>
    {/if}

    {#if app.modules.length && !n}
      <button class="button plain" disabled={app.busy} onclick={() => app.refresh()}>{app.busy ? t("Asking the broker…") : t("Check for requests")}</button>
    {/if}

    {#if n}
      <div class="card asking lifted">
        <div class="card-head"><span>{t("Needs you")}</span><span class="v">{n}</span></div>
        <ul class="records">
          {#each app.pending as r (r.id)}
            <li><button class="rowbtn" onclick={() => app.go({ name: "request", id: r.id })}>
              <span class="main"><span class="name">{t("{host} wants to {what}", { host: r.host, what: tr(r.phrase) })}</span><span class="sub">{r.module_label || shortPid(r.pid)} · {r.scope.split("#")[0].slice(0, 28)}</span></span>
              <svg class="chev" viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" /></svg>
            </button></li>
          {/each}
        </ul>
      </div>
    {/if}

    <div class="card">
      <div class="card-head"><span>{t("Last 24 hours")}</span></div>
      {#if recent.length}
        <ul class="records">
          {#each recent as e (e.id)}
            <li><div class="row">
              <span class="at">{fmtTime(e.at)}</span>
              <span class="dot" class:good={e.level === "good"} class:bad={e.level === "bad"}></span>
              <span class="main"><span class="name">{tr(e.title)}</span><span class="sub">{app.module(e.pid)?.label ?? shortPid(e.pid)}{e.summary ? " · " + tr(e.summary) : ""}</span></span>
              <span class="pill" class:sealed={e.outcome === "granted" || e.outcome === "paired"} class:exposed={e.level === "bad"}><i></i>{t(e.outcome ?? "")}</span>
            </div></li>
          {/each}
        </ul>
      {:else}
        <div class="empty">{answers.length ? tn(answers.length, "Nothing today. {N} response before that.", "Nothing today. {N} responses before that.") : t("This phone has not responded to a request yet.")}</div>
      {/if}
      <div class="card-foot"><span>{app.health ? tn(app.health.entries, "{n} sealed entry", "{n} sealed entries") : t("history")}</span><button class="button quiet small" onclick={() => app.go({ name: "history" })}>{t("Open history")}</button></div>
    </div>

    <div class="card">
      <div class="card-head"><span>{t("Modules")}</span><span class="v">{app.modules.length}</span></div>
      {#if app.modules.length}
        <ul class="records">
          {#each app.modules as m (m.pid)}
            <li><button class="rowbtn" onclick={() => app.go({ name: "module", pid: m.pid })}>
              <span class="main"><span class="name truncate">{m.label}</span><span class="sub">{m.label === m.host ? "" : `${m.host} · `}{m.last_used ? t("used {when}", { when: fmtDateTime(m.last_used) }) : t("never used")}</span></span>
              <svg class="chev" viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" /></svg>
            </button></li>
          {/each}
        </ul>
      {:else}
        <!-- A first run lands here: say what to do instead of an empty card. -->
        <div class="status-note">{t("No module is paired with this phone yet, so nothing can ask it.")}</div>
        <div class="card-foot"><span>{t("first step")}</span><button class="button quiet small" onclick={() => app.go({ name: "pair" })}>{t("Pair a module")}</button></div>
      {/if}
    </div>
  </div>
</div>
