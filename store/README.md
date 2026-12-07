# Materiały do sklepów

Teksty, zrzuty i grafiki do Google Play i App Store.
Układ katalogów jest taki, jakiego oczekuje fastlane (`supply` dla Play,
`deliver` dla App Store), więc wysyłkę da się później oskryptować bez przenosin.

```
store/
├── shots/            generator zrzutów i grafiki: make.py + captions.json (podpisy EN i PL)
├── android/          Google Play: README (wymagania, formularze), metadata/<język>/*.txt
└── ios/              App Store: README, metadata/<język>/*.txt
```

Języki: `en-GB` (domyślny, angielski brytyjski jak w aplikacji) i `pl-PL`.
Aplikacja jest tylko po angielsku; polski listing to mówi.

## Ton

Decyzje właściciela z 6 grudnia 2026: układ jak w popularnych aplikacjach (Signal, WhatsApp,
Proton), ale tekst ma brzmieć profesjonalnie, po brytyjsku, a nie jak typowy tekst z AI.

- **Brytyjska angielszczyzna, rzeczowo i bez przesady**: krótkie zdania oznajmujące, konkretne
  rzeczowniki (key use, drive unlocks, configuration changes), pisownia brytyjska.
- **Unikamy klisz**: „in your pocket”, „one tap… one tap”, „you choose”, „Done.”, „seamless”,
  „you can trust”, pytań retorycznych, wyliczanek dla rytmu i myślników przed opisem.
- **Na zrzutach**: nagłówek w sentence case bez kropki („Pair with a QR code”) i jedno
  zdanie wyjaśnienia pod nim.
- **W opisie**: akapit wstępu, potem sekcje z nagłówkami wersalikami (CLEAR REQUESTS, PAIRING,
  KEYS HELD ON THE DEVICE…), na końcu REQUIREMENTS i przejście z 1.x.
- **Każde twierdzenie musi zgadzać się z kodem.** Klucz modułu nie leży *w* StrongBox, tylko jest
  zaszyfrowany kluczem ze StrongBox. Na iOS piszemy o Pęku kluczy, nie o Secure Enclave.
- Sprzęt nazywamy „Encedo HEM”, potem „the module”.

Wygląd (7 grudnia 2026): tło zawsze ciemne, zielone Encedo z miękką poświatą; nad telefonem eyebrow
monospace, duży pogrubiony nagłówek i jedno zdanie. Telefon z ramką i paskiem stanu wychodzi poza dolną
krawędź. Aplikacja w środku w motywie jasnym, dla kontrastu z tłem; cały zestaw można przełączyć
(`make.py --theme light|dark`). Ekrany z treścią wyśrodkowaną w pionie mają w `captions.json` pole
`lift`, które podnosi obraz aplikacji pod pasek stanu.

## Zrzuty i grafiki

```sh
npm ci && npx vite build && npx vite preview --port 5181 &   # wersja przeglądarkowa z danymi testowymi
python3 store/shots/make.py                # wszystko: android, feature, ios × en-GB, pl-PL (~1 min)
python3 store/shots/make.py ios --lang en-GB
python3 store/shots/make.py --theme dark   # cały zestaw w ciemnym motywie
python3 store/shots/make.py preview        # store/preview.html: teksty z limitami i obrazy
```

Każdy zrzut to ekran aplikacji z trybu demo (`?demo=`, `src/lib/demo.ts`) w ramce,
pod podpisem z `shots/captions.json`. Zmiana tekstu = edycja JSON i ponowne uruchomienie.
Parametr `&at=<selektor>` (albo `end`, albo liczba pikseli) przewija ekran do miejsca, które ma być widać.
Dane w zrzutach są neutralne: `alex@example.com`, adres 203.0.113.7 (zakres dokumentacyjny),
host `my.ence.do`.

Obrazy są w `.gitignore`: powstają ze skryptu, a w historii git ważyłyby po kilka MB
przy każdej poprawce podpisu.

Fonty: na tej maszynie systemowy sans to Noto Sans. Na telefonie będzie Roboto albo SF.
Zestaw na iOS warto wyrenderować na macmini (Chrome albo Safari), zanim pójdzie do sklepu.

## Wspólne braki, które blokują oba sklepy

- **Polityka prywatności pod stałym adresem** (A7 w `docs/PLAN-RKV.md`), np. `rkv.pl/...`
  albo `authenticator.encedo.com/privacy`.
- **Adres wsparcia**: strona (App Store wymaga URL) i e-mail (Play wymaga e-maila;
  `office@rkv.pl` czy osobny?).
- **Dostęp dla recenzenta.** Bez Encedo HEM aplikacja nie ma nic do pokazania, a recenzent
  Google i Apple musi przejść główną funkcję. Do wyboru: film pokazujący parowanie i żądanie
  (Apple przyjmuje film dla aplikacji zależnych od sprzętu), dostęp do modułu z playgroundu
  na czas recenzji albo jedno i drugie. Do decyzji przed pierwszym wysłaniem.
