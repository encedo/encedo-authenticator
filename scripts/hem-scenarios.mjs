#!/usr/bin/env node
// Scripted requests from a playground module to a phone running the Authenticator, one per
// feature of the app (scopes, several scopes, note, ctx / uv, answers, withdrawal, queue, unpair).
// Each request carries in its `note` what the person holding the phone is to do, so they need
// nothing but the phone; the script checks the HEM token that comes back.
//
//   node scripts/hem-scenarios.mjs status          what the module is, which phones it has
//   node scripts/hem-scenarios.mjs pair            print a pairing link / code, wait for the phone
//   node scripts/hem-scenarios.mjs list            the scenarios
//   node scripts/hem-scenarios.mjs run [ids|all]   run scenarios (A1 B2 ... or a group letter: A, B, ...)
//   node scripts/hem-scenarios.mjs unpair [pid]    unpair from the module side (the phone gets a push)
//
// Environment:
//   HEM_URL   https://<prefix>.playground.ence.do (default mgrp-tester0)
//   HEM_PASS  the module's password (never printed); default from MGR_P_PASS in
//             ../hem-playground/.local/mgr-live.env when HEM_URL is the default
//   HEM_SDK   path to hem-sdk.js (default ../hem-sdk-js/hem-sdk.js)
//   REPORT    file for the JSON report of a run (default: none)
//   WAIT      seconds to wait for the phone per request (default 240)
//   CONFIRM   pair: a file to wait for after the phone answers, holding "yes" or "no" - the
//             person's verdict on the pairing code, as the Manager asks it (default: go on)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const SDK = process.env.HEM_SDK ?? path.resolve(repo, '../hem-sdk-js/hem-sdk.js');
const { HEM, Broker, jwtParse, pairingCode } = await import(pathToFileURL(SDK).href);

const DEFAULT_URL = 'https://mgrp-tester0.playground.ence.do';
const HEM_URL = process.env.HEM_URL ?? DEFAULT_URL;
const BROKER = 'https://api.encedo.com';
const WAIT = Number(process.env.WAIT ?? 240) * 1000;

function password() {
  if (process.env.HEM_PASS) return process.env.HEM_PASS;
  if (HEM_URL === DEFAULT_URL) {
    const env = path.resolve(repo, '../hem-playground/.local/mgr-live.env');
    const m = fs.existsSync(env) && /^MGR_P_PASS=(.*)$/m.exec(fs.readFileSync(env, 'utf8'));
    if (m) return m[1].trim();
  }
  console.error('HEM_PASS is needed');
  process.exit(2);
}

const hem = new HEM(HEM_URL);
const broker = new Broker(BROKER);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bytes = (s) => Buffer.byteLength(s, 'utf8');
const fill = (s, n) => s + '.'.repeat(n - bytes(s));

async function ready() {
  const st = await hem.getStatus();
  if ('inited' in st) throw new Error(`${HEM_URL} is in its box (not personalised)`);
  if (!('time' in st)) await hem.hemCheckin();
}

let tokens = {};
async function token(scope) {
  if (!tokens[scope]) tokens[scope] = await hem.authorizePassword(password(), scope, { expSeconds: 3600 });
  return tokens[scope];
}

async function moduleHttp(method, p, body) {
  const r = await fetch(HEM_URL + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}

// ---- keys the scenarios ask to use ------------------------------------------------------
const KEYS = [
  { label: 'authn-e2e sign', type: 'ED25519' },
  { label: 'authn-e2e Wireguard peer 04', type: 'CURVE25519' },
];
async function keys() {
  const t = await token('keymgmt:list');
  const have = [];
  for (let offset = 0; ; offset += 15) {
    const page = await hem.listKeys(t, { offset, limit: 15 });
    const list = Array.isArray(page) ? page : page.list ?? [];
    have.push(...list);
    if (list.length < 15) break;
  }
  const out = {};
  for (const k of KEYS) {
    let found = have.find((h) => h.label === k.label);
    if (!found) found = await hem.createKeyPair(await token('keymgmt:gen'), k.label, k.type);
    out[k.label] = found.kid;
  }
  return out;
}

// ---- the scenarios ------------------------------------------------------------------------
// expect: answer 'allow' | 'deny' | 'withdrawn'; period (s) the token should live; scope the
// token should hold (array); uvm one of; ctx echoed. info: shown, not judged.
function scenarios(k) {
  const sign = `keymgmt:use:${k['authn-e2e sign']}`;
  const wg = `keymgmt:use:${k['authn-e2e Wireguard peer 04']}`;
  return [
    // A: one scope each, the screens of the scope table
    { id: 'A1', scope: 'system:config', note: 'A1 · Allow for 15 min', expect: { answer: 'allow', period: 900, scope: ['system:config'] } },
    { id: 'A2', scope: sign, note: 'A2 · key "authn-e2e sign", ED25519 shown? Allow for 1 h', expect: { answer: 'allow', period: 3600, scope: [sign] } },
    { id: 'A3', scope: 'storage:disk0:rw', note: 'A3 · write is ON? Keep it on, Allow for 8 h', expect: { answer: 'allow', period: 28800, scope: ['storage:disk0:rw'] } },
    { id: 'A4', scope: 'storage:disk1:rw', note: 'A4 · turn write OFF, Allow for 15 min (read-only)', expect: { answer: 'allow', period: 900, scope: ['storage:disk1'] } },
    { id: 'A5', scope: 'storage:disk0', note: 'A5 · read-only asked: write is OFF? Turn it ON, Allow', info: 'can the phone widen a read-only request to :rw?', expect: { answer: 'allow' } },
    { id: 'A6', scope: 'logger:get', note: 'A6 · Allow for 12 h', expect: { answer: 'allow', period: 43200, scope: ['logger:get'] } },
    { id: 'T1', scope: 'keymgmt:list', note: 'T1 · no ttl: 15 min chosen? Allow as it is', expect: { answer: 'allow', period: 900 } },
    { id: 'T2', scope: 'keymgmt:list', ttl: 3600, note: 'T2 · ttl=3600: 1 h chosen? Allow as it is', expect: { answer: 'allow', period: 3600, ctx: 'ttl=3600' } },
    { id: 'T3', scope: 'keymgmt:list', ttl: 1800, note: 'T3 · ttl=1800: a "30 min" button, chosen? Allow as it is', expect: { answer: 'allow', period: 1800, ctx: 'ttl=1800' } },
    { id: 'T4', scope: 'keymgmt:list', ttl: 1800, note: 'T4 · ttl=1800 asked: choose 4 h instead, Allow', expect: { answer: 'allow', period: 14400 } },
    { id: 'A7', scope: 'auth:ext:pair', note: 'A7 · "Pair a phone" - Deny', expect: { answer: 'deny' } },

    // B: several scopes in one request
    { id: 'B1', scope: ['keymgmt:list', 'keymgmt:get', 'keymgmt:gen'], note: 'B1 · three key scopes listed? Allow for 15 min', expect: { answer: 'allow', period: 900, scope: ['keymgmt:list', 'keymgmt:get', 'keymgmt:gen'] } },
    { id: 'B2', scope: ['system:config', 'storage:disk0:rw', wg], note: 'B2 · config + drive + key "authn-e2e Wireguard peer 04"; write ON, Allow 1 h', expect: { answer: 'allow', period: 3600, scope: ['system:config', 'storage:disk0:rw', wg] } },
    { id: 'B3', scope: ['system:config', 'system:upgrade', 'system:shutdown', 'logger:get', 'logger:del', 'keymgmt:list', 'keymgmt:del', 'keymgmt:derive'], note: 'B3 · eight scopes (the most a module takes): all readable? Allow 15 min', expect: { answer: 'allow', period: 900, scope: ['system:config', 'system:upgrade', 'system:shutdown', 'logger:get', 'logger:del', 'keymgmt:list', 'keymgmt:del', 'keymgmt:derive'] } },
    { id: 'B4', scope: ['storage:disk1:rw', sign], note: 'B4 · drive + key, write OFF, Allow 15 min', expect: { answer: 'allow', period: 900, scope: ['storage:disk1', sign] } },
    { id: 'B5', scope: ['keymgmt:upd', 'keymgmt:imp', 'keymgmt:search'], note: 'B5 · Deny', expect: { answer: 'deny' } },
    { id: 'B6', scope: ['logger:get', sign, 'storage:disk1:rw', 'system:config'], note: 'B6 · Show, turn OFF "Read the log" and the drive, Allow 15 min', expect: { answer: 'allow', period: 900, scope: [sign, 'system:config'] } },
    { id: 'B7', scope: ['logger:get', 'system:config'], note: 'B7 · Show, turn both OFF: Allow greyed? Then turn one ON, Allow', expect: { answer: 'allow' } },

    // C: the note
    { id: 'C1', scope: 'keymgmt:list', note: 'C1 · Zażółć gęślą jaźń - Polish letters intact? Allow', expect: { answer: 'allow' } },
    { id: 'C2', scope: 'keymgmt:list', note: fill('C2 · A long note of exactly 128 bytes, to see how one line holds it on a narrow phone screen: Allow. ', 128), expect: { answer: 'allow' } },
    { id: 'C3', scope: 'keymgmt:list', note: 'C3 · 🔐 emoji and ✓ marks shown? Allow. The next one has no note: Allow it too', expect: { answer: 'allow' } },
    { id: 'C4', scope: 'keymgmt:list', note: null, say: 'C4 (no note on the phone): Allow', expect: { answer: 'allow' } },
    { id: 'C5', scope: 'keymgmt:list', note: 'C5 · <b>not bold</b> &amp; {braces} "quotes" - shown as typed? Allow', expect: { answer: 'allow' } },

    // D: ctx and the user verification it asks for
    { id: 'D1', scope: 'system:config', require: { uv: 'pin' }, note: 'D1 · uv=pin: after Allow a prompt (PIN or finger). Allow 15 min', expect: { answer: 'allow', uvm: ['pin', 'bio'], ctx: 'uv=pin' } },
    { id: 'D2', scope: 'system:config', require: { uv: 'bio' }, note: 'D2 · uv=bio: after Allow a fingerprint only, no PIN option. Allow', expect: { answer: 'allow', uvm: ['bio'], ctx: 'uv=bio' } },
    { id: 'D3', scope: 'system:config', ctx: 'op=sign;x=1', require: { uv: 'bio' }, note: 'D3 · unknown ctx items ignored, finger asked. Allow', expect: { answer: 'allow', uvm: ['bio'], ctx: 'op=sign;x=1;uv=bio' } },
    { id: 'D4', scope: 'system:config', ctx: 'ąę'.repeat(13) + 'abcde', require: { uv: 'pin' }, note: 'D4 · ctx of 64 bytes with Polish letters, echoed. Allow', expect: { answer: 'allow', ctx: 'ąę'.repeat(13) + 'abcde;uv=pin' } },
    { id: 'D5', scope: 'system:config', require: { uv: 'bio' }, note: 'D5 · Allow, CANCEL the fingerprint, request must stay; then Deny', expect: { answer: 'deny' } },
    { id: 'D6', scope: 'system:config', ctx: 'uv=none', note: 'D6 · uv=none (not a level): no prompt expected. Allow', expect: { answer: 'allow', ctx: 'uv=none' } },

    // E: answers and the life of a request
    { id: 'E1', scope: 'logger:del', note: 'E1 · Deny', expect: { answer: 'deny' } },
    { id: 'E2', scope: 'system:shutdown', note: 'E2 · do NOTHING for 30 s: it is withdrawn. Then tap Allow', withdrawAfter: 30, expect: { answer: 'withdrawn' } },
    { id: 'E3', scope: ['keymgmt:list'], note: 'E3 · first of two: Allow 15 min', pair: { scope: 'keymgmt:get', note: 'E3 · second of two: Deny. Then LOCK the phone, the next comes by push in 30 s' }, expect: { answer: 'allow' }, expect2: { answer: 'deny' } },
    { id: 'E4', scope: 'system:config', delay: 30, say: 'E4: lock the phone now; in 30 s a push comes - open it from the notification, unlock, Allow', note: 'E4 · came by push while locked. Allow, then go to another app; the next comes in 30 s', expect: { answer: 'allow' } },
    { id: 'E5', scope: 'system:config', delay: 30, say: 'E5: switch to another app now; the push comes in 30 s - tap the notification, Allow', note: 'E5 · came while in another app. Allow', expect: { answer: 'allow' } },
  ];
}

// ---- one request, the way hem-sdk-js authorizeRemote does it, with the answer kept whole -------
async function ask(s, { log }) {
  const session = await broker.session();
  const ctx = [s.ctx, s.require?.uv && `uv=${s.require.uv}`, s.ttl && `ttl=${s.ttl}`].filter(Boolean).join(';') || null;
  const body = { ...session, scope: s.scope };
  if (ctx) body.ctx = ctx;
  if (s.note) body.note = s.note;
  if (s.note && bytes(s.note) > 128) throw new Error(`note is ${bytes(s.note)} bytes`);
  const req = await moduleHttp('POST', '/api/auth/ext/request', body);
  if (req.status !== 200) return { error: `ext/request ${req.status} ${req.text.slice(0, 120)}` };
  const { eventid } = await broker.eventNew(req.json);
  log(`  sent ${s.id}, event ${eventid}`);
  const ac = new AbortController();
  let withdrawn = false;
  const timer = s.withdrawAfter && setTimeout(() => { withdrawn = true; ac.abort(); }, s.withdrawAfter * 1000);
  let result;
  try {
    result = await broker.waitEvent(eventid, { pollInterval: 2000, pollTimeout: WAIT, signal: ac.signal });
  } catch (e) {
    await broker.eventDelete(eventid).catch(() => {});
    if (withdrawn) return { answer: 'withdrawn', ctx };
    return { error: `${e.code ?? ''} ${e.message}`, ctx };
  } finally {
    clearTimeout(timer);
  }
  if (result.deny) return { answer: 'deny', ctx };
  if (!result.authreply) return { error: `broker answer without authreply: ${JSON.stringify(result).slice(0, 120)}`, ctx };
  const reply = jwtParse(result.authreply);
  const tok = await moduleHttp('POST', '/api/auth/ext/token', { authreply: result.authreply });
  if (tok.status !== 200) return { answer: 'allow', error: `ext/token ${tok.status}`, reply, ctx };
  return { answer: 'allow', token: jwtParse(tok.json.token), reply, ctx };
}

function judge(s, exp, r) {
  const fails = [];
  if (r.error) fails.push(r.error);
  if (exp.answer && r.answer !== exp.answer) fails.push(`answer ${r.answer ?? '-'} (wanted ${exp.answer})`);
  const t = r.token;
  if (t) {
    const life = t.exp - t.iat;
    if (exp.period && Math.abs(life - exp.period) > 90) fails.push(`token lives ${life} s (wanted ${exp.period})`);
    const got = Array.isArray(t.scope) ? t.scope : [t.scope];
    if (exp.scope && (got.length !== exp.scope.length || exp.scope.some((v) => !got.includes(v)))) fails.push(`scope ${got.join(' ')} (wanted ${exp.scope.join(' ')})`);
    if (exp.uvm && !exp.uvm.includes(t.actx?.uvm)) fails.push(`uvm ${t.actx?.uvm} (wanted ${exp.uvm.join('|')})`);
    if (exp.ctx !== undefined && t.ctx !== exp.ctx) fails.push(`ctx ${JSON.stringify(t.ctx)} (wanted ${JSON.stringify(exp.ctx)})`);
    if (!t.actx) fails.push('no actx in the token');
  }
  return fails;
}

function describe(r) {
  const t = r.token;
  if (!t) return r.answer ?? '';
  const scope = Array.isArray(t.scope) ? t.scope.join(' ') : t.scope;
  const a = t.actx ?? {};
  return `scope ${scope.replace(/[0-9a-f]{32}/g, (m) => m.slice(0, 6) + '…')}, ${t.exp - t.iat} s, uvm ${a.uvm}, lock ${a.lock}, hw ${a.hw}${t.ctx ? `, ctx ${JSON.stringify(t.ctx)}` : ''}`;
}

async function run(ids) {
  await ready();
  const k = await keys();
  const all = scenarios(k);
  const pick = !ids.length || ids.includes('all') ? all
    : all.filter((s) => ids.some((id) => id === s.id || (id.length === 1 && s.id.startsWith(id.toUpperCase()))));
  const rows = [];
  const log = (m) => console.log(m);
  for (const s of pick) {
    if (s.say) log(`>> ${s.say}`);
    if (s.delay) { log(`  waiting ${s.delay} s`); await sleep(s.delay * 1000); }
    log(`${s.id} ${Array.isArray(s.scope) ? s.scope.join(' ') : s.scope}${s.note ? `  [${s.note}]` : ''}`);
    let r, r2, fails;
    if (s.pair) {
      const second = { ...s.pair, id: `${s.id}b` };
      [r, r2] = await Promise.all([ask(s, { log }), sleep(1500).then(() => ask(second, { log }))]);
      fails = [...judge(s, s.expect, r), ...judge(second, s.expect2, r2).map((f) => `second: ${f}`)];
    } else {
      r = await ask(s, { log });
      fails = judge(s, s.expect, r);
    }
    const verdict = fails.length ? 'FAIL' : s.info ? 'INFO' : 'PASS';
    log(`  ${verdict}  ${describe(r)}${r2 ? ` / second: ${describe(r2)}` : ''}${fails.length ? `\n  ${fails.join('\n  ')}` : ''}${s.info ? `\n  (${s.info})` : ''}`);
    rows.push({ id: s.id, scope: s.scope, note: s.note, verdict, fails, info: s.info, result: r, second: r2 });
    await sleep(3000);
  }
  log('\n' + rows.map((r) => `${r.id.padEnd(3)} ${r.verdict}${r.fails.length ? '  ' + r.fails.join('; ') : ''}`).join('\n'));
  if (process.env.REPORT) fs.writeFileSync(process.env.REPORT, JSON.stringify({ module: HEM_URL, at: new Date().toISOString(), rows }, null, 2));
}

async function pair() {
  await ready();
  const t = await token('system:config');
  const res = await hem.registerExtAuth(t, {
    pollTimeout: WAIT,
    onReply: async (code, pid) => {
      console.log(`phone answered, pid ${pid}\npairing code: ${code.slice(0, 3)} ${code.slice(3)}`);
      if (!process.env.CONFIRM) return true;
      console.log(`waiting for "yes" or "no" in ${process.env.CONFIRM}`);
      for (let i = 0; i < 600; i++) {
        const v = fs.existsSync(process.env.CONFIRM) && fs.readFileSync(process.env.CONFIRM, 'utf8').trim();
        if (v === 'yes' || v === 'no') { console.log(`verdict: ${v}`); return v === 'yes'; }
        await sleep(1000);
      }
      return false;
    },
    onQrCode: (qrText) => {
      const link = `encedo-auth://pair?qr=${Buffer.from(qrText).toString('base64url')}`;
      console.log(`code (Paste code):\n${qrText}\n\nlink:\n${link}\n\nwaiting for the phone…`);
    },
  });
  console.log('paired', JSON.stringify(res));
}

async function status() {
  await ready();
  const t = await token('system:config');
  const cfg = await hem.getConfig(t).catch(() => null);
  console.log(HEM_URL, cfg ? `user ${cfg.user}, email ${cfg.email}, hostname ${cfg.hostname}` : '');
  const phones = await hem.listExtAuth(t);
  console.log(`${phones.length ?? 0} paired:`, JSON.stringify(phones, null, 1));
}

async function unpair(pid) {
  await ready();
  const t = await token('system:config');
  const phones = await hem.listExtAuth(t);
  const list = Array.isArray(phones) ? phones : phones.list ?? [];
  const target = pid ?? (list.length === 1 ? list[0].pid : null);
  if (!target) { console.log('which pid?', JSON.stringify(list)); return; }
  console.log('unpair', target, JSON.stringify(await hem.deleteExtAuth(t, target)));
}

const [cmd = 'list', ...args] = process.argv.slice(2);
try {
  if (cmd === 'list') {
    for (const s of scenarios({ 'authn-e2e sign': 'KID-SIGN', 'authn-e2e Wireguard peer 04': 'KID-WG' })) {
      console.log(`${s.id.padEnd(3)} ${(Array.isArray(s.scope) ? s.scope.join(' ') : s.scope).padEnd(50)} ${s.note ?? s.say}`);
    }
  } else if (cmd === 'run') await run(args);
  else if (cmd === 'pair') await pair();
  else if (cmd === 'status') await status();
  else if (cmd === 'unpair') await unpair(args[0]);
  else { console.error(`unknown command ${cmd}`); process.exit(2); }
} catch (e) {
  console.error(`${e.code ?? 'error'}: ${e.message}`);
  process.exit(1);
}
