# Parytet z v1 — stan na 30 listopada 2026 (dev.19 z Actions na S24)

Legenda: ✅ przeniesione i sprawdzone na żywo · 🟡 przeniesione, czeka na test na żywo · ⬜ nie przeniesione ·
➖ celowo pominięte (decyzja z PLAN-V2) · 🧪 pokryte testem automatycznym.

Testy: `cargo test` w `src-tauri` uruchamia 41 testów rdzenia (`tests/core.rs`) przeciwko
brokerowi na 127.0.0.1 i modułowi, który sprawdza to, co telefon wysyła (`encedo-protocol`
z cechą `hem`). Symulacja nie zastępuje testu na żywym HEM, ale trzyma ścieżki błędów.

## Protokół i broker

| Funkcja v1 | Stan | Uwagi |
|---|---|---|
| Parowanie przez QR (`GET link`, JWT, `POST link {reply, fid, mac, aid}`) | ✅ 🧪 | Manager v1 i v2, żywy HEM, broker routuje zdarzenia do telefonu |
| „Already paired” po `eid` | ✅ 🧪 | ekran z blokadą przycisku Pair |
| Odmowa parowania (`DELETE link`) | 🟡 🧪 | ścieżka rzadka, na żywo niesprawdzona; test sprawdza DELETE i wpis w archiwum |
| X25519, HMAC-SHA256, AES-128-CBC, JWT HS256 | ✅ | wektory z v1 bajt w bajt, `cargo test` |
| `allbypid` → `GET event` → dekrypcja scope | ✅ 🧪 | żywy HEM + OIDC, build 15; test: zdarzenie otwierane raz, `pid` w ścieżce w formie URL |
| Weryfikacja MAC scope, `exp` przed pokazaniem | ✅ 🧪 | **[v2]** testy z podmienionym MAC-iem i z wygasłym zdarzeniem |
| Tabela scope’ów i teksty | ✅ | `scope.rs`, nowy głos (STYLE.md), `keytype2string` |
| Allow z okresem i `:rw` | ✅ 🧪 | **[v2]** 15 min / 1 h / 4 h / 12 h (FW tnie do 12 h), domyślnie `ttl=` z `ctx`, bez niego 15 min; `:rw` tylko gdy o nie proszono (test na żywo 1 grudnia, A3/A5/A6); okres spoza listy i inny niż `ttl` spada do 15 min |
| Deny (`DELETE event`) | ✅ 🧪 | |
| Mapowanie 401 / 404 / 410 cancelled / 410 / 5xx | 🟡 🧪 | każdy kod (plus 418 i śmieci w odpowiedzi) sprawdzony w testach; na żywo niesprawdzone |
| Unpair z aplikacji (`/notify/session` + `subscribers/delete`) | 🟡 🧪 | broker odpowiada 404 także Managerowi, do wyjaśnienia po stronie brokera; test: dowód z nonce przyjęty przez moduł, 404 zostawia moduł, „Remove from this phone anyway” go usuwa |
| Unpair od strony Managera (push `pairing.status == DELETED`) | 🟡 🧪 | obsługa jest, czeka na push z backendu |
| Geolokalizacja wystawcy (`ipinfo_eid`) | ✅ | na ekranie parowania i żądania |
| Odświeżanie tokena push do brokera | 🟡 🧪 | **[v2]** klient gotowy, endpoint `/notify/subscribers/token` nie istnieje w backendzie; test sprawdza MAC i to, że 404 nie jest błędem |

## Push

| Funkcja v1 | Stan | Uwagi |
|---|---|---|
| Rejestracja FCM, token, uprawnienie | ✅ | własny plugin `encedo-push` |
| Token wysyłany przy parowaniu (`fid`) | ✅ | |
| Odbiór pusha w tle i na wierzchu, tap w powiadomienie | ✅ | backend załatany `send_fcm_v2` (FCM HTTP v1), potwierdzone 10 września |
| Zmiana tokena FCM | 🟡 🧪 | **[v2]** każdy moduł pamięta token, który ma u niego broker; nowy token jest oferowany każdemu modułowi, który go nie ma, przy każdym starcie i odblokowaniu, aż go przyjmie. Karta Notifications w Settings mówi, ile modułów ma aktualny token, i podaje te bez niego. Endpoint `/notify/subscribers/token` jeszcze nie istnieje, więc do tego czasu pomaga tylko ponowne parowanie |
| Odpytanie po pushu, po powrocie z tła, po odblokowaniu | ✅ | plus co 15 s na ekranie Now jako zapas; push działa, ale właściciel chce zostawić tę opcję |
| Kanał powiadomień | ✅ | `encedo_requests`, tworzony przez aplikację, adresowany przez backend |
| Własne dźwięki (`blackberry`, `crystal`, `msn`) | ➖ | domyślny dźwięk systemu wystarcza |

## Magazyn i bezpieczeństwo

| Funkcja v1 | Stan | Uwagi |
|---|---|---|
| Szyfrowany magazyn urządzeń, ustawień, archiwum | ✅ | AES-256-GCM, klucz owijający w Android Keystore / Keychainie (v1: SQLCipher + SecureKeyStore) |
| Klucz owijający wiązany z człowiekiem | ✅ 🧪 | **[v2]** `setUserAuthenticationRequired` + okno 30 s (biometria albo PIN); na iOS `.userPresence`, czyli pytanie przy każdym użyciu. Root nie odszyfruje magazynu bez potwierdzenia |
| Klucz tylko przy odblokowanym ekranie, StrongBox | ✅ | **[v2]** `setUnlockedDeviceRequired(true)` i `setIsStrongBoxBacked(true)` z cichym fallbackiem |
| Kopie zapasowe i transfer na nowy telefon wyłączone | ✅ | **[v2]** `allowBackup=false`, `fullBackupContent=false`, `dataExtractionRules` wyklucza wszystko |
| Start od zera po utracie klucza | ✅ 🧪 | **[v2]** `key_lost` → ekran z ceną decyzji i `store_reset`; pierwsza linia dziennika mówi, co przepadło |
| Archiwum zdarzeń z filtrem po urządzeniu | ✅ 🧪 | zastąpione dziennikiem: rodziny (answers / modules / push / broker / app / trace), rozwijanie wpisu, sortowanie, filtr modułu, szukajka |
| Blokada biometryczna przy starcie i po powrocie z tła | ✅ | emulator z PIN-em i S24; po 5 s poza aplikacją, także po wygaszeniu ekranu |
| Blokada po 5 min bezczynności | ✅ | **[v2]** DEV-512, ten sam przełącznik co blokada w tle; S24 |
| Zasłona przy wyjściu z aplikacji | ✅ | **[v2]** natywny widok w kolorze tła nakładany przy wyjściu i zdejmowany, gdy webview narysuje Locked (albo od razu, gdy blokada nie zadziała); S24, dev.19. Na iOS jeszcze no-op |
| „Confirm every Allow” | ✅ | **[v2]** DEV-512, prompt tylko biometryczny (PIN na telefonie bez biometrii); odmowa zostawia żądanie, nic nie idzie; S24 |
| Blokada zrzutów ekranu (`FLAG_SECURE`) | ✅ | od dev.19 w każdym pakiecie; build dev ma w Settings przełącznik „Allow screenshots” do zrzutów testowych, wydanie go ignoruje także natywnie |
| Klucze prywatne poza webview | ✅ | **[v2]** v1 trzymało wszystko w JS |
| Kontekst logowania w odpowiedzi (`actx`) | ✅ 🧪 | **[v2]** DEV-512: `lock`, `uva`, `aos`, `app`, `hw` (`sb` / `tee` / `sw` / `kc`), `uvm` (`bio` / `pin` / `none`), najwyżej 121 B; E2E na test.oidc 14 listopada: `hw sb`, `uvm` zgodne z tym, jak potwierdzono |
| `uv=` w `ctx` żądania i echo `ctx` | ✅ 🧪 | **[v2]** DEV-511/514: `uv=bio` / `uv=pin` wymusza prompt po Allow, `ctx` wraca bajt w bajt, HEM sprawdza go MAC-iem jti; E2E na test.oidc L3 14 listopada |
| Dziennik z pieczęcią (łańcuch SHA-256) | ✅ 🧪 | **[v2]** odpowiedzi, parowania i pushe pieczętują poprzedni wpis; `log_verify` wskazuje miejsce, gdzie łańcuch pęka |
| Retencja 90 dni | ✅ 🧪 | decyzja właściciela: wiek, nie liczba; sufit 20 000 / 5 000 wpisów tylko jako zabezpieczenie pliku |
| Wykrycie i usunięcie danych v1 po aktualizacji | 🟡 | `legacy.rs`, test na plikach; prawdziwa aktualizacja z Play dopiero przy wydaniu |
| Blokada orientacji (portret) | ✅ | manifest Androida i `Info.ios.plist`; portret na S24 i na iPhonie |

## Ekrany

| Ekran v1 | Stan | Uwagi |
|---|---|---|
| Welcome / onboarding | ✅ | jeden krok z ustawieniami blokady |
| Dashboard / lista urządzeń / szczegóły | ✅ | Now, Modules, moduł |
| Parowanie z kamerą | ✅ | zoom, wklejenie kodu, sprawdzenie `hash` |
| Parowanie na tym samym telefonie | ✅ 🧪 | **[v2]** link `encedo-auth://pair?qr=…` z Managera i „Paste code” (schowek czytany tylko po dotknięciu); także z blokadą aplikacji; S24 8 listopada |
| Kod parowania (6 cyfr) | ✅ | **[v2]** SHA-256("encedo-pair-code" ‖ reply) na ekranie Paired, w szczegółach modułu i w Managerze, który pyta przed `ext/validate` (hem-sdk-js `pairingCode` / `onReply`); Cancel na telefonie wypisuje go od razu; na żywo 1 grudnia |
| Kilka scope w jednym żądaniu (DEV-436) | ✅ | **[v2]** nagłówek „pierwszy + N more”, pod Show lista słowami z przełącznikiem na każdy; telefon odsyła podzbiór w kolejności żądania, nigdy więcej (SDK `onNarrowed` / `requireAll`); na żywo 1 grudnia (B1–B7) |
| Żądanie z opcjami | ✅ | |
| Wynik: granted / denied / błąd | ✅ | plus expired, cancelled, paired, unpaired |
| Archiwum | ✅ | jako zakładka History: dziennik wszystkiego, co telefon zrobił |
| Ustawienia | ✅ | blokada (trzy przełączniki), motyw, klucz magazynu, powiadomienia; stan brokera jest na Now, pieczęć w Historii; pod separatorem „Developer sections” tylko w buildzie dev |
| O aplikacji | ✅ | wersja, broker, protokół, magazyn, dane wydawcy i czego brakuje do sklepu |
| Lista bibliotek open source | ✅ | **[v2]** 229 pozycji (Rust 208, JS 5, Android 14, iOS 2) z wersją, licencją i właścicielem praw, zbierane przez `scripts/licences.py`: tylko to, co jest zlinkowane, bez makr proceduralnych i skryptów builda; osobny ekran z szukajką, tekstami licencji i „Copy all” do listingu |
| Ukryta konsola (`consolelog`) | ✅ | zastąpiona rodziną Trace w Historii (Copy, Clear); karta Diagnostics zniknęła |
| Brak sieci / awaria | ✅ | |
| Shake-to-lock | ➖ | |
| FAQ, Terms, Help, Tutorial, Tips | ➖ | |
| Crashlytics, Analytics | ➖ | |

## Wydanie

| Element | Stan | Uwagi |
|---|---|---|
| Buildy Android | ✅ | testowe na um790: `scripts/sync-um790.sh`, potem `scripts/um790-dev-apk.sh` (APK `.dev` podpisany tym samym kluczem co Actions, `versionCode` 2100000 + `DEV_N`); GitHub Actions tylko ręcznie i dla tagu `v*`: APK `.dev` (opcjonalnie pre-release) i AAB `.v2` |
| Wymuszona aktualizacja po incydencie | ✅ 🧪 | **[v2]** Play In-App Updates: `inAppUpdatePriority` ≥ 4 blokuje starą wersję pełnoekranową planszą, 1–3 daje pasek na Now; werdykt zapamiętany, więc odcięcie sieci go nie omija. Na iOS brak odpowiednika — do zrobienia przez `itunes.apple.com/lookup` po publikacji |
| Podpis kluczem upload, AAB do Play | ⬜ | czeka na aktywację konta Google RKV: nowy listing, klucz upload (sekrety `UPLOAD_*`), wpisy Firebase dla `…android.v2` / `…ios.v2` |
| iOS — na telefonie | ✅ | iPhone 15 Pro (iOS 26.6.1), podpis darmowym zespołem: parowanie, biometria, magazyn na Keychainie, skaner, odpytywanie brokera |
| iOS — push (kod) | 🟡 | plugin z Firebase Messaging działa w aplikacji; token APNs nie powstanie bez uprawnienia `aps-environment`, którego darmowy zespół nie daje (sprawdzone: `codesign -d --entitlements` pokazuje tylko `application-identifier`, `team-identifier`, `get-task-allow`) |
| iOS — podpis i wydanie | ⬜ | konto Apple Developer jest (listopad 2026); profil z uprawnieniem push, TestFlight, Secure Enclave (`hw: se`) — po Androidzie |
| Zdalne repo | ✅ | `github.com/encedo/encedo-authenticator`, publiczne od 3 października 2026, historia bez konfigów Firebase |

## Przeprowadzka na RKV

Decyzje (nowy listing, pakiet `…android.v2` / `…ios.v2`, nazwa „Encedo HEM Authenticator”,
dane wydawcy) i to, co zostało, są w `docs/PLAN-RKV.md`. Stan na 30 listopada: konto Apple
jest, konto Google czeka na aktywację; jeden projekt Firebase (FCM) na obie platformy.
