<script lang="ts">
  import { onMount } from "svelte";
  import { app, PERIODS, fmtPeriod, shortPid } from "../lib/state.svelte";
  import { t, tn, tr } from "../lib/i18n.svelte";
  import Masthead from "../lib/Masthead.svelte";
  import Switch from "../lib/Switch.svelte";

  let { id }: { id: string } = $props();
  const req = $derived(app.request(id));

  // what the request asks for (`ttl=` in ctx), 15 min without it; the person can change it
  // svelte-ignore state_referenced_locally
  let period = $state(app.request(id)?.ttl ?? 900);
  let writable = $state(false);
  let now = $state(Math.floor(Date.now() / 1000));
  let total = 120;

  onMount(() => {
    if (req) { writable = req.writable_default; total = Math.max(1, req.exp - now); }
    const timer = setInterval(() => (now = Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  });

  const left = $derived(req ? Math.max(0, req.exp - now) : 0);
  const pct = $derived(Math.round((left / total) * 100));
  $effect(() => { if (req && left === 0) app.expire(id); });

  // The details in two columns: a long or mono value takes a full row, short
  // ones sit in pairs, and one left without a partner takes the full row too,
  // so the grid never shows an empty cell. What the scope itself says (key id,
  // label, type, drive, the values of a list) waits behind "Show details".
  type Cell = { dt: string; dd: string; mono?: boolean; wide?: boolean; truncate?: boolean };
  function laid(out: Cell[]): Cell[] {
    let run = 0;
    for (let i = 0; i < out.length; i++) {
      if (out[i].wide) { if (run % 2) out[i - 1].wide = true; run = 0; } else run++;
    }
    if (run % 2) out[out.length - 1].wide = true;
    return out;
  }
  const cells = $derived.by(() => {
    if (!req) return [] as Cell[];
    const out: Cell[] = [];
    // DEV-512: the requester's own words, plain text, not verified
    if (req.note) out.push({ dt: t("Requester's note · not verified"), dd: req.note, wide: true, truncate: true });
    // DEV-511: what the requester demands for Allow (ctx)
    if (req.uv) out.push({ dt: t("Allow needs"), dd: req.uv === "bio" ? t("Your fingerprint or face, not the PIN") : t("Your confirmation on this phone"), wide: true });
    // one row for the module: its host, and the name only when it says something else
    const label = req.module_label || shortPid(req.pid);
    if (label !== req.host) out.push({ dt: t("Module"), dd: label, wide: true });
    out.push({ dt: t("Host"), dd: req.host, mono: true, wide: true });
    if (req.issuer) {
      out.push({ dt: t("Asked from"), dd: `${req.issuer.city}, ${req.issuer.country}` });
      out.push({ dt: t("Address"), dd: req.issuer.ip, mono: true });
    }
    return laid(out);
  });
  const more = $derived(req ? laid(req.details.map((d) => ({ dt: tr(d.label), dd: tr(d.value), mono: d.mono, wide: d.mono }))) : []);
  // browser previews only: ?open opens the details, ?off=<i> leaves value i out
  const demo = typeof location !== "undefined" && !("__TAURI_INTERNALS__" in globalThis) ? new URLSearchParams(location.search) : null;
  let showMore = $state(!!demo?.has("open"));

  // Several values: one line each, in words, with a switch to leave it out (the
  // phone may grant less than was asked, never more). A value's own details
  // (a key's label and type, a drive) are its second line; codes stay out.
  type Item = { title: string; value: string; sub: string };
  const items = $derived.by(() => {
    if (!req || req.kind !== "multi") return [] as Item[];
    const out: Item[] = [];
    for (const d of req.details) {
      if (d.mono) out.push({ title: d.label, value: d.value, sub: d.value.startsWith("storage:") ? d.value.replace(/^storage:/, "").replace(/:r[ow]$/, "") : "" });
      else if (out.length && d.label !== "Key id") out.at(-1)!.sub = [d.label === "Label" ? d.value : "", out.at(-1)!.sub, d.label === "Type" ? d.value : ""].filter(Boolean).join(" · ");
    }
    return out;
  });
  // svelte-ignore state_referenced_locally
  let keep = $state<boolean[]>((app.request(id)?.details ?? []).filter((d) => d.mono).map((_, i) => demo?.get("off") !== String(i)));
  const kept = $derived(items.filter((_, i) => keep[i] !== false).length);
  const headTitle = $derived(items.length > 1 ? t("{first} + {n} more", { first: tr(items[0].title), n: items.length - 1 }) : tr(req?.title));

  // a note longer than its line: Show opens the row to the whole text
  let noteOpen = $state(false);
  let noteCut = $state(false);
  function measure(el: HTMLElement) {
    const check = () => { if (!noteOpen) noteCut = el.scrollWidth > el.clientWidth + 1; };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return { destroy: () => ro.disconnect() };
  }

  // the four offered, and the asked one in its place when it is none of them
  const periods = $derived(
    req?.ttl && !PERIODS.some((p) => p.secs === req.ttl)
      ? [...PERIODS, { secs: req.ttl, label: fmtPeriod(req.ttl) }].sort((a, b) => a.secs - b.secs)
      : PERIODS,
  );
  const periodLabel = $derived(fmtPeriod(period));
  const driveKept = $derived(!items.length || items.some((it, i) => keep[i] !== false && it.value.startsWith("storage:")));
  const allowLabel = $derived(
    !req ? "" : items.length && kept < items.length ? t("Allow {kept} of {all} for {period}", { kept, all: items.length, period: periodLabel })
      : req.ask_writable ? (writable ? t("Allow read-write for {period}", { period: periodLabel }) : t("Allow read-only for {period}", { period: periodLabel }))
      // a drive asked read-only: no switch (the phone only narrows), and the button says so
      : /(^|\s)storage:disk[^\s#]*/.test(req.scope) && req.ask_period ? t("Allow read-only for {period}", { period: periodLabel })
      : req.ask_period ? t("Allow for {period}", { period: periodLabel }) : t("Allow"),
  );
</script>

<div class="screen">
  <Masthead />
  {#if req}
    <div class="screen-body">
      <div class="page-head">
        <p class="eyebrow">{t("Access request · scope verified")}</p>
        <h1>{t("Incoming access request.")}</h1>
        <div class="countdown" class:low={left <= 20}>
          <span class="bar"><i style="width:{pct}%"></i></span>
          <span>{t("{s}s left", { s: left })}</span>
        </div>
      </div>

      <div class="card asking">
        <div class="card-head"><span>{t("scope")}</span><span class="v truncate">{headTitle}</span></div>
        <dl class="status-grid laid">
          {#each cells as c}
            {#if c.truncate}
              <div class:wide={c.wide}>
                <dt class="between"><span>{c.dt}</span>{#if noteCut}<button class="copy" aria-expanded={noteOpen} onclick={() => (noteOpen = !noteOpen)}>{noteOpen ? t("Hide") : t("Show")}</button>{/if}</dt>
                <dd class:truncate={!noteOpen} use:measure>{c.dd}</dd>
              </div>
            {:else}
              <div class:wide={c.wide}><dt>{c.dt}</dt><dd class:mono={c.mono}>{c.dd}</dd></div>
            {/if}
          {/each}
          {#if showMore && !items.length}
            {#each more as c, i}
              <div class:wide={c.wide} class:opened={i === 0}><dt>{c.dt}</dt><dd class:mono={c.mono}>{c.dd}</dd></div>
            {/each}
          {/if}
        </dl>
        {#if showMore && items.length}
          <div class="scope-list opened">
            {#each items as it, i}
              <Switch label={tr(it.title)} hint={it.sub || undefined} bind:checked={keep[i]} />
            {/each}
          </div>
        {/if}
        {#if items.length}
          <div class="card-foot"><span>{kept === items.length ? tn(items.length, "{n} scope", "{n} scopes") : tn(items.length, "{kept} of {n} scope", "{kept} of {n} scopes", { kept })}</span><button class="button quiet small" aria-expanded={showMore} onclick={() => (showMore = !showMore)}>{showMore ? t("Hide") : t("Show")}</button></div>
        {:else if more.length}
          <div class="card-foot"><span>{tn(more.length, "{n} detail of the scope", "{n} details of the scope")}</span><button class="button quiet small" aria-expanded={showMore} onclick={() => (showMore = !showMore)}>{showMore ? t("Hide") : t("Show")}</button></div>
        {/if}
      </div>

      {#if req.ask_period}
        <div class="field">
          <span class="label">{t("For how long")}</span>
          <div class="segmented" role="group" aria-label={t("Access period")}>
            {#each periods as p}
              <button aria-pressed={period === p.secs} onclick={() => (period = p.secs)}>{p.label}</button>
            {/each}
          </div>
        </div>
      {/if}
      {#if req.ask_writable && driveKept}
        <div>
          <Switch label={t("Allow writing")} hint={writable ? t("While unlocked, the contents are as safe as the host") : t("Read-only: the host may read the drive, not change it")} bind:checked={writable} />
        </div>
      {/if}
      {#if app.allowNote}
        <div class="status-note">{tr(app.allowNote)}</div>
      {/if}
    </div>
    <div class="screen-actions row">
      <button class="button exposed" disabled={app.busy} onclick={() => app.resolve(id, false, period, writable)}>{t("Deny")}</button>
      <button class="button" disabled={app.busy || (items.length > 0 && kept === 0)} onclick={() => app.resolve(id, true, period, writable && driveKept, items.length && kept < items.length ? items.filter((_, i) => keep[i] !== false).map((it) => it.value) : undefined)}>{app.busy ? t("Sending…") : allowLabel}</button>
    </div>
  {:else}
    <div class="screen-body">
      <div class="page-head">
        <p class="eyebrow muted">{t("Access request")}</p>
        <h1>{t("This request already has a response.")}</h1>
        <p>{t("Another phone responded first, or the module stopped waiting.")}</p>
      </div>
    </div>
    <div class="screen-actions"><button class="button plain" onclick={() => app.go({ name: "home" })}>{t("Back")}</button></div>
  {/if}
</div>
