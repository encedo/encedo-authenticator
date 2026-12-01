<script lang="ts">
  import { onMount } from "svelte";
  import { app, PERIODS, fmtPeriod, shortPid } from "../lib/state.svelte";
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
    const t = setInterval(() => (now = Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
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
    if (req.note) out.push({ dt: "Requester's note · not verified", dd: req.note, wide: true, truncate: true });
    // DEV-511: what the requester demands for Allow (ctx)
    if (req.uv) out.push({ dt: "Allow needs", dd: req.uv === "bio" ? "Your fingerprint or face, not the PIN" : "Your confirmation on this phone", wide: true });
    // one row for the module: its host, and the name only when it says something else
    const label = req.module_label || shortPid(req.pid);
    if (label !== req.host) out.push({ dt: "Module", dd: label, wide: true });
    out.push({ dt: "Host", dd: req.host, mono: true, wide: true });
    if (req.issuer) {
      out.push({ dt: "Asked from", dd: `${req.issuer.city}, ${req.issuer.country}` });
      out.push({ dt: "Address", dd: req.issuer.ip, mono: true });
    }
    return laid(out);
  });
  const more = $derived(req ? laid(req.details.map((d) => ({ dt: d.label, dd: d.value, mono: d.mono, wide: d.mono }))) : []);
  let showMore = $state(false);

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
  const allowLabel = $derived(
    !req ? "" : req.ask_writable ? `Allow ${writable ? "read-write" : "read-only"} for ${periodLabel}`
      // a drive asked read-only: no switch (the phone only narrows), and the button says so
      : /(^|\s)storage:disk[^\s#]*/.test(req.scope) && req.ask_period ? `Allow read-only for ${periodLabel}`
      : req.ask_period ? `Allow for ${periodLabel}` : "Allow",
  );
</script>

<div class="screen">
  <Masthead />
  {#if req}
    <div class="screen-body">
      <div class="page-head">
        <p class="eyebrow">Access request · scope verified</p>
        <h1>Incoming access request.</h1>
        <div class="countdown" class:low={left <= 20}>
          <span class="bar"><i style="width:{pct}%"></i></span>
          <span>{left}s left</span>
        </div>
      </div>

      <div class="card asking">
        <div class="card-head"><span>scope</span><span class="v truncate">{req.title}</span></div>
        <dl class="status-grid laid">
          {#each cells as c}
            {#if c.truncate}
              <div class:wide={c.wide}>
                <dt class="between"><span>{c.dt}</span>{#if noteCut}<button class="copy" aria-expanded={noteOpen} onclick={() => (noteOpen = !noteOpen)}>{noteOpen ? "Hide" : "Show"}</button>{/if}</dt>
                <dd class:truncate={!noteOpen} use:measure>{c.dd}</dd>
              </div>
            {:else}
              <div class:wide={c.wide}><dt>{c.dt}</dt><dd class:mono={c.mono}>{c.dd}</dd></div>
            {/if}
          {/each}
          {#if showMore}
            {#each more as c}
              <div class:wide={c.wide}><dt>{c.dt}</dt><dd class:mono={c.mono}>{c.dd}</dd></div>
            {/each}
          {/if}
        </dl>
        {#if more.length}
          <div class="card-foot"><span>{more.length} {more.length === 1 ? "detail" : "details"} of the scope</span><button class="button quiet small" aria-expanded={showMore} onclick={() => (showMore = !showMore)}>{showMore ? "Hide" : "Show"}</button></div>
        {/if}
      </div>

      {#if req.ask_period}
        <div class="field">
          <span class="label">For how long</span>
          <div class="segmented" role="group" aria-label="Access period">
            {#each periods as p}
              <button aria-pressed={period === p.secs} onclick={() => (period = p.secs)}>{p.label}</button>
            {/each}
          </div>
        </div>
      {/if}
      {#if req.ask_writable}
        <div>
          <Switch label="Allow writing" hint={writable ? "While unlocked, the contents are as safe as the host" : "Read-only: the host may read the drive, not change it"} bind:checked={writable} />
        </div>
      {/if}
      {#if app.allowNote}
        <div class="status-note">{app.allowNote}</div>
      {/if}
    </div>
    <div class="screen-actions row">
      <button class="button exposed" disabled={app.busy} onclick={() => app.resolve(id, false, period, writable)}>Deny</button>
      <button class="button" disabled={app.busy} onclick={() => app.resolve(id, true, period, writable)}>{app.busy ? "Sending…" : allowLabel}</button>
    </div>
  {:else}
    <div class="screen-body">
      <div class="page-head">
        <p class="eyebrow muted">Access request</p>
        <h1>This request already has a response.</h1>
        <p>Another phone responded first, or the module stopped waiting.</p>
      </div>
    </div>
    <div class="screen-actions"><button class="button plain" onclick={() => app.go({ name: "home" })}>Back</button></div>
  {/if}
</div>
