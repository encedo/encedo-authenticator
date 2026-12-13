# Encedo Mobile Authenticator

Aplikacja mobilna do zatwierdzania żądań dostępu z Encedo HEM (push → allow/deny). Repo ma dwie gałęzie:

- `v1`: snapshot v1 (Cordova 12, app 1.0.3 w Google Play jako `com.encedo.mobile.auth.android`). Tylko referencja protokołu i ekranów; nie rozwijamy.
- `main`: v2, przepisanie od zera w Tauri 2 na Android i iOS. Tu trwa praca. Repo na GitHubie (`encedo/encedo-authenticator`) jest publiczne.

Zacznij od `docs/`:

- `docs/PLAN-V2.md` — plan, decyzje (co ustalone, co domyślne), fazy 0–7, zmiany po stronie backendu, tokeny stylu.
- `docs/PROTOCOL.md` — bajtowy opis parowania, żądania i unpair z v1, z odsyłaczami do linii; podstawa modułu w Ruście.
- `../encedo-authenticator-private/ENVIRONMENT.md` — maszyny i jak na nich budować (poza repo, nie publikujemy).
- `../encedo-authenticator-private/JOURNAL.md` — dziennik sesji: co zrobiono, co dalej (poza repo).
- `docs/PLAN-RKV.md` — plan wydania pod nową firmą: decyzje, rebranding, Play, iOS, backend.
- `docs/PARITY.md` — tabela parytetu z v1: co przeniesione, co czeka na test, co pominięte.
- `docs/TEST-PLAN.md` — plan testów dla testera: skrypt żądań `scripts/hem-scenarios.mjs`, przypadki z identyfikatorami, katalog ekranów `scripts/screens.py`.

Zasady projektu:

- Klucze prywatne i protokół żyją w Ruście; webview dostaje tylko dane do wyświetlenia.
- Backend `api.encedo.com/notify` zostaje bez zmian poza nadawcą push (FCM HTTP v1) i endpointem odświeżania tokena.
- Sekrety (`keystore.jks`, `build.json`, klucze API) nie trafiają do repo.
- Styl UI: tokeny z rkv.pl (sealed = zweryfikowane/Allow, exposed = błąd/Deny), bez gradientów i animacji dekoracyjnych z v1.
- Maszyny: Android buduje `ssh um790` (`source ~/.android-env.sh`), iOS buduje `ssh macmini` (zsh, PATH z `~/.zshenv`). Szczegóły w `../encedo-authenticator-private/ENVIRONMENT.md`.
- Komunikacja z użytkownikiem po polsku; kod, identyfikatory i commity po angielsku.
- Interfejs po angielsku i po polsku (Ustawienia → Language, domyślnie Automatic = język telefonu, angielski dla każdego innego). W kodzie tekst jest po angielsku i sam jest kluczem: `t("…")`, `tn(n, "one", "other")` z `src/lib/i18n.svelte.ts`; polski w `src/lib/i18n/pl.ts`. Tekst z Rusta (dziennik, zakresy, błędy) zostaje angielski i tłumaczy go `tr()` przy wyświetlaniu, także wzorcami z `{…}`. `npm test` pada, gdy w `pl.ts` brakuje tekstu z ekranu. Teksty natywne idą za językiem telefonu: `gen/apple/encedo-authenticator_iOS/*.lproj`, `plugins/encedo-push/android/src/main/res/values-pl`.
