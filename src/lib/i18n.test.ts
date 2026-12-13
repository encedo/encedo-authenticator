/**
 * The translations: every text the screens pass to t() / tn() has its Polish,
 * the `{name}` parts agree, counts pick the right Polish form, and text from
 * the core is translated whole or by pattern.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { keys } from "../../scripts/i18n-keys.mjs";
import { pl } from "./i18n/pl.ts";
import { setLanguage, systemLang, t, tn, tr, type Entry } from "./i18n.ts";

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const forms = (e: Entry) => (typeof e === "string" ? [e] : Object.values(e).filter((x): x is string => !!x));

test("every text on screen has its Polish", () => {
  const k = keys();
  const missing = [...k.t, ...k.tn].filter((x) => !(x in pl));
  assert.deepEqual(missing, []);
});

test("counts are translated with their forms, plain texts without", () => {
  const k = keys();
  for (const x of k.tn) assert.equal(typeof pl[x], "object", `"${x}" needs one / few / many / other`);
  for (const x of k.t) assert.equal(typeof pl[x], "string", `"${x}" is a plain text`);
});

test("the Polish keeps the {parts} of the English", () => {
  for (const [en, e] of Object.entries(pl)) {
    const want = holes(en).filter((h) => h !== "N");
    for (const f of forms(e)) {
      // a count may spell "one" out instead of {n}
      const got = holes(f).filter((h) => h !== "n" || want.includes("n"));
      const need = want.filter((h) => h !== "n" || f.includes("{n}"));
      assert.deepEqual(got, need, `"${en}" -> "${f}"`);
    }
  }
});

test("English is the code itself, and the fallback", () => {
  setLanguage("en");
  assert.equal(t("Allow"), "Allow");
  assert.equal(t("Allow for {period}", { period: "1 h" }), "Allow for 1 h");
  assert.equal(tn(1, "{N} request waiting for you.", "{N} requests waiting for you."), "One request waiting for you.");
  assert.equal(tn(3, "{N} request waiting for you.", "{N} requests waiting for you."), "Three requests waiting for you.");
  setLanguage("pl");
  assert.equal(t("a text nobody translated"), "a text nobody translated");
});

test("Polish counts take the form the number needs", () => {
  setLanguage("pl");
  const n = (x: number) => tn(x, "{n} module", "{n} modules");
  assert.deepEqual([1, 2, 5, 12, 22, 25].map(n), ["1 moduł", "2 moduły", "5 modułów", "12 modułów", "22 moduły", "25 modułów"]);
});

test("text from the core: whole, by pattern, and in parts", () => {
  setLanguage("pl");
  assert.equal(tr("Unlock a drive"), "Odblokowanie dysku");
  assert.equal(tr("unlock vault"), "odblokować vault");
  assert.equal(tr("Unlock a drive + Use the key"), "Odblokowanie dysku + Użycie klucza");
  assert.equal(tr("unlock vault and use key signing"), "odblokować vault i użyć klucza signing");
  assert.equal(tr("lock off · theme dark · first run finished"), "blokada wyłączona · motyw ciemny · pierwsze uruchomienie zakończone");
  assert.equal(tr("2.0.12 · 3 module(s) paired"), "2.0.12 · sparowane moduły: 3");
  assert.equal(tr("hem.example.com"), "hem.example.com");
  // an English sentence with " and " in it is not a join of two scope phrases
  const sentence = "The scope and its MAC disagree, so the phone never showed it";
  assert.equal(tr(sentence), sentence);
  setLanguage("en");
  assert.equal(tr("Unlock a drive"), "Unlock a drive");
});

test("Automatic follows the phone, English for any language this app does not speak", () => {
  assert.equal(systemLang(["pl-PL", "en-GB"]), "pl");
  assert.equal(systemLang(["de-DE", "pl"]), "pl");
  assert.equal(systemLang(["de-DE", "fr-FR"]), "en");
  assert.equal(systemLang([]), "en");
});
