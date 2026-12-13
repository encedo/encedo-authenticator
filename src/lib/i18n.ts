// The interface in the person's language. The code is written in English and
// the English text is the key: `t("Allow")` reads "Allow" in English and
// "Zezwól" in Polish. A text with no translation stays English, so a missing
// entry is a lapse, never a blank. A new language is a dictionary like pl.ts
// and a line in LANGUAGES.
import { pl } from "./i18n/pl.ts";

export type Lang = "en" | "pl";
/** What Settings stores: "auto" follows the phone. */
export type LanguageSetting = "auto" | Lang;

/** Offered in Settings, each in its own language. */
export const LANGUAGES: { id: LanguageSetting; label: string }[] = [
  { id: "auto", label: "Automatic" },
  { id: "en", label: "English" },
  { id: "pl", label: "Polski" },
];

/** A translation: one text, or for a count the forms Intl.PluralRules names. */
export type Entry = string | { one: string; few?: string; many?: string; other: string };
export type Dictionary = Record<string, Entry>;

const DICTS: Record<Lang, Dictionary> = { en: {}, pl };
const LOCALES: Record<Lang, string> = { en: "en-GB", pl: "pl-PL" };

/** Which language is on. i18n.svelte.ts swaps in a reactive one, so every
 *  text on screen follows a change at once; the tests use this plain one. */
export let lang: { code: Lang } = { code: "en" };
export function bindLang(holder: { code: Lang }) {
  holder.code = lang.code;
  lang = holder;
}

/** The phone's language, when it is one this app speaks; English otherwise. */
export function systemLang(languages: readonly string[] = typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language]): Lang {
  for (const l of languages) {
    const base = l.toLowerCase().split(/[-_]/)[0];
    if (base in DICTS) return base as Lang;
  }
  return "en";
}

export function setLanguage(setting: LanguageSetting | undefined, languages?: readonly string[]) {
  lang.code = !setting || setting === "auto" ? systemLang(languages) : setting;
  if (typeof document !== "undefined") document.documentElement.lang = lang.code;
}

/** For toLocaleDateString and friends. */
export function locale(): string {
  return LOCALES[lang.code];
}

function fill(text: string, params?: Record<string, string | number>): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

function lookup(text: string): Entry | undefined {
  return lang.code === "en" ? undefined : DICTS[lang.code][text];
}

/** A text of the interface, with `{name}` filled from `params`. */
export function t(text: string, params?: Record<string, string | number>): string {
  const e = lookup(text);
  return fill(typeof e === "string" ? e : text, params);
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

/** A text about a number of things. `one` and `other` are the English forms;
 *  the dictionary has the language's own under `other`. `{n}` is the number,
 *  `{N}` the English word for it below ten ("Two requests"). */
export function tn(n: number, one: string, other: string, params?: Record<string, string | number>): string {
  const p = { ...params, n, N: n < 10 ? WORDS[n] : n };
  const e = lookup(other);
  if (e === undefined) return fill(n === 1 ? one : other, p);
  if (typeof e === "string") return fill(e, p);
  const form = new Intl.PluralRules(locale()).select(n) as keyof typeof e;
  return fill(e[form] ?? e.other, p);
}

// Text from the Rust core (journal entries, request titles, errors) is
// English, and the journal keeps it as it was sealed. It is translated where
// it is shown: the whole text when the dictionary has it, otherwise a pattern
// from the dictionary whose `{name}` parts stand for whatever the core put in
// ("Play offers build {a}, this phone runs {b}"). Those parts are translated
// in turn, so "{n} waiting, {m} shown" and "yes" both come out right.
let patterns: { lang: Lang; list: { re: RegExp; keys: string[]; text: string; strict: boolean }[] } | null = null;

function patternList() {
  if (patterns?.lang !== lang.code) {
    const list = Object.entries(DICTS[lang.code])
      .filter(([k, v]) => typeof v === "string" && /\{\w+\}/.test(k))
      .map(([k, v]) => {
        const keys: string[] = [];
        const src = k.split(/(\{\w+\})/).map((part) => {
          const m = /^\{(\w+)\}$/.exec(part);
          if (!m) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          keys.push(m[1]);
          return "(.+?)";
        });
        // A join made of words ("{a} and {b}") only applies when every part is
        // itself translated; otherwise an English sentence that happens to contain
        // " and " would come out half Polish. Punctuation joins ("{a} · {b}") apply
        // regardless, since a part left as it is (a scope, a host) reads the same.
        const literal = k.replace(/\{\w+\}/g, "");
        const strict = keys.length > 1 && /\p{L}/u.test(literal) && !/\p{L}/u.test(literal.replace(/\b(and|or)\b/g, ""));
        return { re: new RegExp(`^${src.join("")}$`, "s"), keys, text: v as string, strict };
      })
      // word joins first: they split "unlock a and use key b" before "unlock {disk}"
      // swallows the rest, and step aside when a part is not translated; then the
      // most literal text, so "{n} module(s) paired" beats "{a} · {b}"
      .sort((a, b) => Number(b.strict) - Number(a.strict) || b.re.source.replace(/\(\.\+\?\)/g, "").length - a.re.source.replace(/\(\.\+\?\)/g, "").length);
    patterns = { lang: lang.code, list };
  }
  return patterns.list;
}

/** Text that came from the core, translated where the dictionary knows it. */
export function tr(text: string | null | undefined, depth = 0): string {
  if (!text) return text ?? "";
  if (lang.code === "en") return text;
  const e = lookup(text);
  if (typeof e === "string") return e;
  if (depth > 4) return text;
  for (const p of patternList()) {
    const m = p.re.exec(text);
    if (!m) continue;
    const vals: Record<string, string> = {};
    p.keys.forEach((k, i) => (vals[k] = tr(m[i + 1], depth + 1)));
    if (p.strict && p.keys.some((k, i) => vals[k] === m[i + 1])) continue;
    return fill(p.text, vals);
  }
  return text;
}
