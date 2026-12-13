<script lang="ts">
  import { app, fmtDate, fmtDateTime } from "../lib/state.svelte";
  import { LANGUAGES, t, tn, tr } from "../lib/i18n.svelte";
  import { demoScopes, scopeTitle } from "../lib/mock";
  import Masthead from "../lib/Masthead.svelte";
  import Switch from "../lib/Switch.svelte";
  import Help from "../lib/Help.svelte";
  import { onMount } from "svelte";
  import { api } from "../lib/api";
  import { copyText, inTauri, IOS } from "../lib/native";

  let copied = $state(false);
  let lockNote = $state<string | null>(null);
  // DEV-512: turning the lock off first says why it is on by default.
  let confirmOff = $state(false);
  async function lockSwitched() {
    if (!app.settings.biometric_lock) {
      app.settings.biometric_lock = true;
      confirmOff = true;
      return;
    }
    confirmOff = false;
    lockNote = await app.setBiometricLock(true);
  }
  async function turnLockOff() {
    confirmOff = false;
    lockNote = await app.setBiometricLock(false);
  }
  // DEV-512: where the storage key really is, as the key itself says.
  const levelWord: Record<string, string> = $derived({ sb: "StrongBox", tee: "TEE", sw: t("software"), kc: "Keychain" });
  const levelText: Record<string, string> = $derived({
    sb: t("In a separate secure element (StrongBox), not only in the processor's secure world."),
    tee: t("In the processor's secure world (TEE)."),
    sw: t("In software: this phone keeps it without secure hardware."),
    kc: t("In the iOS Keychain, on this device only; it is not a Secure Enclave key."),
  });
  // The update screens cannot be reached without publishing a release, so a
  // development build can pretend Play said something.
  let isDev = $state(false);
  onMount(async () => {
    void app.loadPushStatus();
    if (inTauri) isDev = (await api.appInfo().catch(() => null))?.version.includes("-dev.") ?? false;
  });

  async function copyToken() {
    if (!app.push.token) return;
    copied = await copyText(app.push.token);
    setTimeout(() => (copied = false), 2000);
  }

  // Push in the terms that matter: will a request wake this phone.
  const behind = $derived(app.pushStatus?.modules.filter((m) => !m.current) ?? []);
  const pushOff = $derived(app.push.permission === "denied");
  const pushBroken = $derived(app.push.status === "error" || (inTauri && app.push.status !== "pending" && !app.push.token));
  const pushWord = $derived(
    !inTauri ? "mockup" : app.push.status === "unavailable" ? "not on this build" : pushOff ? "off" : pushBroken ? "not registered" : app.push.status === "pending" ? "starting" : behind.length ? "needs attention" : "working",
  );
  const pushSafe = $derived(pushWord === "working");
  let retrying = $state(false);
  async function retryPush() {
    retrying = true;
    try { await app.retryPush(); } finally { retrying = false; }
  }
  async function retryToken() {
    retrying = true;
    try { await app.tellPushToken(); } finally { retrying = false; }
  }
  // Android opens a window after one confirmation; iOS asks on every use.
  const window = $derived(
    app.storeStatus?.window_seconds ? t("for {s} s after your confirmation", { s: app.storeStatus.window_seconds }) : t("only when you confirm, every time"),
  );
  const themes: { id: "light" | "dark" | "system"; label: string }[] = $derived([
    { id: "light", label: t("Light") },
    { id: "dark", label: t("Dark") },
    { id: "system", label: t("System") },
  ]);
  const heading = $derived(
    app.settings.biometric_lock ? t("This phone asks who you are before it responds.") : t("This phone responds without asking who you are."),
  );
</script>

<div class="screen">
  <Masthead />
  <div class="screen-body">
    <div class="page-head">
      <p class="eyebrow">{t("Settings")}</p>
      <h1>
        {heading}
        <Help
          label={t("About the lock")}
          parts={[
            { term: t("What the lock decides"), text: t("Keys stay in the secure element either way. The lock decides who may press Allow.") },
            { term: t("No screen lock on the phone"), text: t("Then the app cannot lock itself. Set one in the system settings first.") },
            ...(lockNote ? [{ term: t("Just now"), text: lockNote }] : []),
          ]}
        />
      </h1>
    </div>
    <div>
      <Switch label={t("Lock with biometrics")} hint={t("On launch, and it binds the storage key to you")} bind:checked={app.settings.biometric_lock} onchange={lockSwitched} />
      {#if confirmOff}
        <div class="card exposed">
          <div class="card-head"><span>{t("Turn the lock off?")}</span></div>
          <div class="status-note">{t("The lock is on by default because it is what makes an Allow yours: without it, anyone holding this phone unlocked can approve a request, and every response tells the module that nobody was verified. The storage key stops being bound to you as well.")}</div>
          <div class="card-foot">
            <button class="button quiet small" onclick={() => (confirmOff = false)}>{t("Keep it on")}</button>
            <button class="button exposed small" onclick={turnLockOff}>{t("Turn it off")}</button>
          </div>
        </div>
      {/if}
      <Switch label={t("Lock when in background")} hint={t("Ask again after switching apps, or after 5 min untouched")} bind:checked={app.settings.lock_on_background} onchange={() => app.saveSettings()} />
      {#if app.settings.biometric_lock}
        <Switch label={t("Confirm every Allow")} hint={t("Ask for your fingerprint again before a response is sent; the PIN only on a phone without one")} bind:checked={app.settings.confirm_each_allow} onchange={() => app.saveSettings()} />
      {/if}
      <!-- Android only: iOS has no way to refuse a screenshot, so there is nothing to switch. -->
      {#if !IOS}
        <Switch label={t("Allow screenshots")} hint={t("Off by default: a screenshot, a screen recording and the app's picture in recent apps show what is on screen, requests included.")} checked={app.allowCapture} onchange={() => app.setAllowCapture(!app.allowCapture)} />
      {/if}
    </div>
    <div class="field">
      <span class="label">{t("Appearance")}</span>
      <div class="segmented" role="group" aria-label={t("Appearance")}>
        {#each themes as th}
          <button aria-pressed={app.settings.theme === th.id} onclick={() => { app.settings.theme = th.id; void app.saveSettings(); }}>{th.label}</button>
        {/each}
      </div>
      <span class="hint">{t("System follows the phone, and is what this app starts with.")}</span>
    </div>
    <div class="field">
      <span class="label">{t("Language")}</span>
      <div class="segmented" role="group" aria-label={t("Language")}>
        {#each LANGUAGES as l}
          <button aria-pressed={(app.settings.language ?? "auto") === l.id} onclick={() => { app.settings.language = l.id; void app.saveSettings(); }}>{l.id === "auto" ? t(l.label) : l.label}</button>
        {/each}
      </div>
      <span class="hint">{t("Automatic follows the phone: Polish when the phone is in Polish, English otherwise.")}</span>
    </div>

    {#if inTauri}
      <div class="card" class:exposed={app.storeStatus ? !app.storeStatus.bound_to_user : false}>
        <div class="card-head">
          <span>{t("Storage key")}
            <Help
              label={t("About the storage key")}
              parts={[
                { term: t("What it protects"), text: t("One key encrypts everything this phone keeps: the private key of every paired module, the history, the push token.") },
                { term: t("Bound to you"), text: t("The secure hardware releases that key {when}. Someone in full control of this phone can ask for it as this app, but not without you.", { when: window }) },
                { term: t("Not bound"), text: t("The key is released to the app whenever it runs, so anything running with the app's rights can read the storage.") },
                { term: t("What it cannot do"), text: t("While the app is open and unlocked, the key is in its memory. A phone taken over at that moment is a phone taken over.") },
                { term: t("Where it lives"), text: levelText[app.storeStatus?.level ?? ""] ?? t("The system does not say.") },
              ]}
            />
          </span>
          <span class="v" class:safe={!!app.storeStatus?.bound_to_user}>{app.storeStatus?.bound_to_user ? t("bound to you") : t("not bound")}</span>
        </div>
        <dl class="status-grid">
          <div><dt>{t("Released after")}</dt><dd>{app.storeStatus?.bound_to_user ? window : t("nothing; whenever the app runs")}</dd></div>
          <div><dt>{t("Key is in")}</dt><dd class:risk={app.storeStatus?.level === "sw"}>{levelWord[app.storeStatus?.level ?? ""] ?? t("unknown")}</dd></div>
          <div><dt>{t("Screen lock")}</dt><dd class:risk={app.storeStatus ? !app.storeStatus.credential : false}>{app.storeStatus?.credential ? t("set on this phone") : t("none, so the key cannot be bound")}</dd></div>
          <div><dt>{t("While locked")}</dt><dd>{t("nothing is decrypted")}</dd></div>
        </dl>
        {#if app.storeStatus && !app.storeStatus.bound_to_user && app.storeStatus.credential}
          <div class="status-note">{t("Turn the lock on above to bind the key to you.")}</div>
        {/if}
      </div>
    {/if}
    <div class="card" class:exposed={inTauri && !pushSafe && app.push.status !== "pending"}>
      <div class="card-head">
        <span>{t("Notifications")}
          <Help
            label={t("About notifications")}
            parts={[
              { term: t("What they are for"), text: t("When a module asks for something, the broker wakes this phone through Google's push service. Without it, a request is only seen while the app is open.") },
              { term: t("The token"), text: t("The address the push service gives this phone. Every module you pair gets it, and the service changes it now and then; this app then hands the new one to every module.") },
              { term: t("Needs attention"), text: t("A module still has an old token, so its requests do not wake this phone. The broker cannot take a new token yet; pairing that module again fixes it.") },
            ]}
          />
        </span>
        <span class="v" class:safe={pushSafe}>{t(pushWord)}</span>
      </div>
      <dl class="status-grid">
        <div><dt>{t("Permission")}</dt><dd class:risk={pushOff}>{app.push.permission === "granted" ? t("allowed") : pushOff ? t("not allowed") : inTauri ? t("not asked yet") : "n/a"}</dd></div>
        <div><dt>{t("Last arrived")}</dt><dd>{app.pushStatus?.last_push ? fmtDateTime(app.pushStatus.last_push) : t("nothing yet")}</dd></div>
        <div>
          <dt class="between"><span>{t("Token")}</span>{#if app.push.token}<button class="copy" class:done={copied} onclick={copyToken}>{copied ? t("Copied") : t("Copy")}</button>{/if}</dt>
          <dd class:risk={pushBroken}>{app.push.token ? (app.pushStatus?.token_at ? t("since {date}", { date: fmtDate(app.pushStatus.token_at) }) : t("issued")) : (app.push.error ? t("none") : "—")}</dd>
        </div>
        <div><dt>{t("Modules")}</dt><dd class:risk={behind.length > 0}>{app.pushStatus?.modules.length ? t("{n} of {all} have it", { n: app.pushStatus.modules.length - behind.length, all: app.pushStatus.modules.length }) : t("none paired")}</dd></div>
      </dl>
      {#if pushOff}
        <div class="status-note">{t("Notifications are off for this app in the phone's settings, so requests only show while it is open.")}</div>
      {:else if pushBroken && app.push.error}
        <div class="status-note">{tr(app.push.error)}</div>
      {:else if behind.length}
        <div class="status-note">{tn(behind.length, "{names} still has this phone's old token, so its requests only show while the app is open. Pairing again fixes it until the broker can take a new token.", "{names} still have this phone's old token, so their requests only show while the app is open. Pairing again fixes it until the broker can take a new token.", { names: behind.map((m) => m.label).join(", ") })}</div>
      {/if}
      {#if inTauri && app.push.permission !== "granted"}
        <div class="card-foot"><span>{t("the system asks once")}</span><button class="button quiet small" onclick={() => app.askPushPermission()}>{t("Allow notifications")}</button></div>
      {:else if pushBroken}
        <div class="card-foot"><span>{t("ask the system for a token again")}</span><button class="button quiet small" disabled={retrying} onclick={retryPush}>{retrying ? t("Asking…") : t("Try again")}</button></div>
      {:else if behind.length}
        <div class="card-foot"><span>{t("offer the token again")}</span><button class="button quiet small" disabled={retrying} onclick={retryToken}>{retrying ? t("Asking…") : t("Try again")}</button></div>
      {/if}
    </div>

    {#if isDev || !inTauri}
      <div class="section-rule"><span>Developer sections</span></div>
    {/if}

    {#if !inTauri}
      <div class="card">
        <div class="card-head"><span>Mockup</span><span class="v">pretend a push arrived</span></div>
        <ul class="records">
          {#each demoScopes as s}
            <li><button class="rowbtn" onclick={() => app.simulateRequest(s)}>
              <span class="main"><span class="name">{scopeTitle(s)}</span><span class="sub">{s}</span></span>
              <svg class="chev" viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" /></svg>
            </button></li>
          {/each}
          <li><button class="rowbtn" onclick={() => (app.online = !app.online)}><span class="main"><span class="name">Toggle network</span><span class="sub">{app.online ? "online" : "offline"}</span></span></button></li>
          <li><button class="rowbtn" onclick={() => app.go({ name: "problem", message: "api.encedo.com did not answer within 10 seconds. The request, if any, is still open on the module." })}><span class="main"><span class="name">Show a failure</span><span class="sub">broker unreachable</span></span></button></li>
          <li><button class="rowbtn" onclick={() => app.go({ name: "lock" })}><span class="main"><span class="name">Lock now</span></span></button></li>
        </ul>
      </div>
    {/if}

    {#if isDev}
      <div class="card">
        <div class="card-head"><span>Update screens</span><span class="v">development build</span></div>
        <div class="status-note">Pretend Play answered, to see what a person would be shown. Both take over the screen; the blocking one has no way past it, the other has Later. Nothing is downloaded and nothing leaves this phone.</div>
        <div class="segmented" role="group" aria-label="Pretend an update">
          <button onclick={() => app.simulateUpdate("none")}>None</button>
          <button onclick={() => app.simulateUpdate("recommended")}>Recommended</button>
          <button onclick={() => app.simulateUpdate("critical")}>Blocking</button>
        </div>
      </div>
    {/if}

    <button class="button plain" onclick={() => app.go({ name: "about" })}>{t("About this app")}</button>
  </div>
</div>
