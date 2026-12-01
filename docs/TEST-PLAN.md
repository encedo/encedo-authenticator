# Plan testów — Encedo Authenticator v2 (Android)

Dla testera. Każdy przypadek ma identyfikator; w zgłoszeniu podaj go razem z numerem buildu
(`2.0.0-dev.N`, Settings → About). Wygląd ekranów bez telefonu: `scripts/screens.py` robi
ponumerowany katalog wszystkich ekranów (opis na końcu).

## 1. Co jest potrzebne

| Rzecz | Skąd |
|---|---|
| Telefon z Androidem 10+ z odciskiem palca (główny) | S24 lub inny; drugi telefon bez biometrii przydaje się do D7 |
| Build testowy `.dev` (APK, instalacja z pliku) | od zespołu; pakiet `com.encedo.mobile.auth.android.dev`, nie koliduje z wersją ze sklepu |
| Moduł testowy | wirtualny HEM z playgroundu (`https://<prefix>.playground.ence.do`) z hasłem użytkownika; hasło od właściciela modułu, nigdy w zgłoszeniu |
| Manager | `https://manager.playground.ence.do/?hem=https://<prefix>.playground.ence.do` — parowanie i unpair jak u klienta |
| Skrypt żądań | `scripts/hem-scenarios.mjs` z tego repo, Node 22+, obok katalog `hem-sdk-js` (albo `HEM_SDK=<ścieżka>/hem-sdk.js`) |

Skrypt wysyła żądania z modułu tak, jak robi to serwis (OIDC, Manager), i sprawdza token, który
moduł wydał po odpowiedzi telefonu. Każde żądanie niesie w notatce numer scenariusza i polecenie,
np. „A3 · write is ON? Keep it on, Allow for 8 h” — wystarczy czytać telefon.

```bash
export HEM_URL=https://<prefix>.playground.ence.do HEM_PASS='<hasło modułu>'
node scripts/hem-scenarios.mjs status        # moduł i sparowane telefony
node scripts/hem-scenarios.mjs list          # wszystkie scenariusze
node scripts/hem-scenarios.mjs pair          # kod parowania (JSON do Paste code) i link encedo-auth://
node scripts/hem-scenarios.mjs run A1        # jeden scenariusz; także kilka (A1 A2) lub grupa (B)
node scripts/hem-scenarios.mjs unpair        # odparowanie od strony modułu
```

`pair` z `CONFIRM=<plik>` po odpowiedzi telefonu wypisuje kod parowania i czeka, aż w pliku
pojawi się `yes` albo `no` — tak jak Manager pyta „Is it this one?”. `REPORT=<plik.json>` zapisuje
wynik serii, `WAIT=<s>` zmienia czas czekania na telefon (domyślnie 240 s).

Wynik skryptu: **PASS** (token zgodny z oczekiwaniem), **FAIL** (z opisem różnicy) albo **INFO**
(pytanie otwarte, ocenia człowiek). FAIL bywa też pomyłką przy klikaniu — sprawdź, czy zrobiłeś
to, co mówiła notatka, zanim zgłosisz błąd.

## 2. Pierwsze uruchomienie i blokada (L)

| ID | Kroki | Oczekiwane |
|---|---|---|
| L1 | Instalacja, pierwsze uruchomienie | Ekran powitalny z trzema przełącznikami; po Start prośba o biometrię / PIN telefonu |
| L2 | Lock with biometrics ON, wyjdź z aplikacji, wróć po 10 s | Od razu ekran „Locked”, bez mignięcia poprzedniej treści; po odblokowaniu ten sam ekran co przed wyjściem |
| L3 | Aplikacja otwarta, nie dotykaj 5 min | Blokada jak w L2 |
| L4 | Lista ostatnich aplikacji (przycisk „ostatnie”) | Podgląd aplikacji zakryty (pusta karta), także w dev z „Allow screenshots” OFF |
| L5 | Zrzut ekranu w aplikacji | Zablokowany (czarny / komunikat systemu). W dev: Settings → Allow screenshots ON pozwala, OFF znowu blokuje |
| L6 | Lock with biometrics OFF | Brak blokady przy powrocie; nagłówek Settings mówi, że telefon odpowiada bez pytania |
| L7 | Confirm every Allow ON, potem dowolne Allow | Monit biometrii przed wysłaniem; w tokenie `uvm bio` (skrypt pokazuje `uvm`) |

## 3. Parowanie (P)

| ID | Kroki | Oczekiwane |
|---|---|---|
| P1 | Manager → Paired phones → Pair a phone, w aplikacji Pair a module, skan QR | Ekran „Incoming pairing request.”: host, konto, skąd; link pod Show; nazwa do zmiany |
| P2 | To samo przez Copy link w Managerze i Paste code w aplikacji | Jak P1 |
| P3 | Manager otwarty na tym samym telefonie, „Open in Authenticator” | Aplikacja otwiera się na ekranie parowania (także gdy była zablokowana — najpierw odblokowanie) |
| P4 | Pair | Ekran „Check the code.” z 6 cyframi; Manager pokazuje te same i pyta „Is it this one?”; po „Yes, the same” Manager: Paired |
| P5 | Jak P4, ale w Managerze „No, stop” | Manager: pairing stopped; w keychainie modułu brak nowego klucza; na telefonie usuń moduł (P6) |
| P6 | Na ekranie kodu Cancel | „Pairing cancelled.”; moduł znika z listy w aplikacji |
| P7 | Zeskanuj kod modułu, który już jest na liście | „This phone already responds to …”, Pair wyłączony |
| P8 | Zeskanuj dowolny inny QR / wklej przypadkowy tekst | „That code could not be used.” z przyczyną, bez słowa o brokerze; kamera się wyłącza (zielona kropka znika) |
| P9 | Otwórz skaner i od razu Cancel / Back, kilka razy | Kamera zawsze się wyłącza |
| P10 | Refuse na ekranie parowania | Manager dostaje odmowę; nic nie trafia na listę |
| P11 | Szczegóły modułu (Modules → moduł) | Paired, Responses, host, konto, Pairing code, KID i pid z Copy |

## 4. Żądania (skrypt)

Grupy skryptu. Szczegóły i polecenie każdego są w `list` i w notatce na telefonie.

| Grupa | Co sprawdza | Na co patrzeć poza wynikiem skryptu |
|---|---|---|
| **A1–A7** | jeden scope: konfiguracja, użycie klucza (etykieta, typ), dysk z zapisem i bez, log, parowanie (Deny) | nagłówek karty to nazwa słowami („Use the key”), Key id / typ / etykieta pod Show; przy dysku tylko do odczytu **brak** przełącznika zapisu (A5) |
| **T1–T4** | okres: bez `ttl` 15 min; `ttl=3600` → 1 h; `ttl=1800` → dodatkowy przycisk 30 min; zmiana na inny okres | zaznaczony przycisk przy otwarciu; okres na ekranie wyniku |
| **B1–B7** | kilka scope: 3, 3 różne, 8 (maks.), dysk + klucz, Deny, wyłączanie scope na liście | nagłówek „pierwszy + N more”; pod Show lista słowami z przełącznikami; „Allow 2 of 4”; przy wszystkich wyłączonych Allow nieaktywne; wyłączony dysk chowa „Allow writing” |
| **C1–C5** | notatka: polskie litery, 128 bajtów, emoji, brak notatki, HTML | etykieta „Requester's note · not verified”; długa ma Show; `<b>` widać dosłownie, bez pogrubienia |
| **D1–D6** | `ctx`: `uv=pin`, `uv=bio`, nieznane elementy, 64 bajty z polskimi literami, anulowany odcisk, `uv=none` | wiersz „Allow needs”; przy `uv=bio` monit **bez** opcji PIN (aplikacja otwarta przed żądaniem); po anulowaniu żądanie zostaje |
| **E1–E5** | Deny, wycofanie przez zleceniodawcę, dwa żądania naraz, push przy zablokowanym ekranie i przy innej aplikacji | wycofane żądanie znika samo (do 15 s) albo po Allow „withdrew”; dwa żądania w kolejności przyjścia, „Next: …” na ekranie wyniku; push przychodzi i otwiera żądanie |

Dodatkowo ręcznie:

| ID | Kroki | Oczekiwane |
|---|---|---|
| R1 | Żądanie i nic nie rób do końca licznika | „The request expired.”; w module brak tokenu |
| R2 | Tryb samolotowy, potem Allow | Now: „This phone is off the network.”; Allow kończy się „The response did not reach the module.”; po powrocie sieci żądanie znów do odpowiedzi, jeśli nie wygasło |
| R3 | Dwa telefony sparowane z jednym modułem, odpowiedz na jednym | Drugi: żądanie znika albo „This request already has a response.” |
| R4 | Allow i od razu Next na ekranie wyniku | Każde żądanie wymaga osobnego Allow; nie da się zatwierdzić drugiego przypadkiem |

## 5. Odparowanie (U)

| ID | Kroki | Oczekiwane |
|---|---|---|
| U1 | `unpair` w skrypcie albo Unpair w Managerze | Moduł znika z listy w aplikacji sam (push), w Historii wpis o odparowaniu |
| U2 | Modules → moduł → Unpair this module | Moduł znika; Manager po odświeżeniu nie ma telefonu u brokera |
| U3 | Jak U2 w trybie samolotowym | Komunikat o brokerze i „Remove from this phone anyway”; po nim moduł znika tylko z telefonu |

## 6. Historia, powiadomienia, ustawienia (H, N, S)

| ID | Kroki | Oczekiwane |
|---|---|---|
| H1 | Po serii żądań otwórz Historię | Wpis na każde Allow / Deny / parowanie / push; filtry All, Responses, Modules, Push, Broker, System działają |
| H2 | Rozwiń wpis Allow | Pola: przyznany i proszony scope, okres, „Left out” przy zawężonej liście, kontekst logowania (`actx`) |
| H3 | Historia z pieczęcią (nagłówek) | Weryfikacja wpisów zielona; po aktualizacji aplikacji dalej zielona |
| N1 | Wyłącz powiadomienia aplikacji w systemie | Settings → Notifications: „off”, przycisk „Allow notifications”; Now dalej odpytuje co 15 s |
| N2 | Włącz z powrotem | Status „working”, moduły „N of N have it” |
| S1 | Każdy przełącznik w Settings, zamknij i otwórz aplikację | Ustawienia zostają |
| S2 | Motyw: system / jasny / ciemny | Zmienia się od razu, bez nieczytelnych elementów |
| S3 | Build release (nie `.dev`) | Brak sekcji „Developer sections” i przełącznika „Allow screenshots” |

## 7. Przegląd ekranów bez telefonu

```bash
npx vite --port 5181                       # przeglądarka z danymi testowymi
python3 scripts/screens.py http://127.0.0.1:5181/ ekrany.html
```

`ekrany.html` ma każdy ekran i stan (żądania, wyniki, błędy, parowanie, ustawienia) w jasnym i
ciemnym motywie, ponumerowane; uwagi do wyglądu zgłaszaj z numerem z tej strony. Pojedynczy ekran:
`http://127.0.0.1:5181/?demo=<nazwa>&theme=dark`, nazwy w `src/lib/demo.ts`.

## 8. Zgłoszenie błędu

- identyfikator przypadku (np. B6, P5) albo numer ekranu z `ekrany.html`;
- build (`2.0.0-dev.N`) i model telefonu z wersją Androida;
- co zrobiłeś, co było, co powinno być;
- wynik skryptu (linia z PASS / FAIL) i wpis z Historii (rozwinięty);
- zrzut ekranu (w dev: Settings → Allow screenshots ON). Nigdy haseł, kodów QR ani pełnych tokenów.

## 9. Znane ograniczenia (nie zgłaszać)

- Notatka nie jest weryfikowana — pisze ją zleceniodawca; etykieta to mówi.
- Moduł wydaje token na najwyżej 12 h (FW 1.3, DEV-519), stąd okresy 15 min / 1 h / 4 h / 12 h.
- Przy `uv=bio` Android dopuszcza też biometrię klasy „weak” (np. twarz z kamery przedniej) — decyzja właściciela, zostaje.
- Odpowiedź po otwarciu z powiadomienia przy zablokowanej aplikacji: najpierw odblokowanie aplikacji (może przyjąć PIN), potem monit Allow.
- Moduł z playgroundu to symulator: kilka testów firmware (rejestracja domeny, certyfikat EPA) na nim nie przejdzie.
