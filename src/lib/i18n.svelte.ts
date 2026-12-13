// The language switch made reactive: screens import from here, never from
// i18n.ts, so a text drawn with t() is drawn again when the language changes.
import { bindLang, type Lang } from "./i18n.ts";

const current = $state<{ code: Lang }>({ code: "en" });
bindLang(current);

export * from "./i18n.ts";
