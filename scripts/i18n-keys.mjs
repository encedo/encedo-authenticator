// The texts the screens pass to t() and tn(), as the dictionaries key them:
// t("text") by the text, tn(n, "one", "other") by the other form. Used by the
// test to say which ones a dictionary lacks.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const STR = String.raw`"((?:[^"\\]|\\.)*)"`;
const T = new RegExp(String.raw`(?<![\w.])t\(\s*` + STR, "g");
const TN = new RegExp(String.raw`(?<![\w.])tn\(\s*[^,]+,\s*` + STR + String.raw`\s*,\s*` + STR, "g");

/** @param {string} dir @returns {string[]} */
function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "i18n" ? [] : files(p);
    return /\.(svelte|ts)$/.test(f) && !f.endsWith(".test.ts") && !f.startsWith("i18n") ? [p] : [];
  });
}

/** @returns {{ t: Set<string>, tn: Set<string> }} */
export function keys(root = new URL("../src", import.meta.url).pathname) {
  /** @type {{ t: Set<string>, tn: Set<string> }} */
  const out = { t: new Set(), tn: new Set() };
  for (const f of files(root)) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(T)) out.t.add(JSON.parse(`"${m[1]}"`));
    for (const m of src.matchAll(TN)) out.tn.add(JSON.parse(`"${m[2]}"`));
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const k = keys();
  console.log(JSON.stringify({ t: [...k.t], tn: [...k.tn] }, null, 1));
}
