# Google Play

Pakiet `com.encedo.mobile.auth.android.v2`, nowy listing (A1 w `docs/PLAN-RKV.md`).

## Co jest

| Pole w Play Console | Limit | Plik | Stan |
|---|---|---|---|
| App name | 30 | `metadata/<lang>/title.txt` | gotowe (24) |
| Short description | 80 | `metadata/<lang>/short_description.txt` | gotowe (79 / 74) |
| Full description | 4000 | `metadata/<lang>/full_description.txt` | szkic do przeglądu (~2 tys.) |
| Phone screenshots | 2–8, 9:16, min. 1080 px | `metadata/<lang>/images/phoneScreenshots/` | 8 sztuk, 1080 × 1920, ze skryptu |
| Feature graphic | 1024 × 500, bez przezroczystości | `metadata/<lang>/images/featureGraphic.png` | ze skryptu |
| App icon | 512 × 512 | `metadata/<lang>/images/icon.png` | z `assets/icon-1024.png` |
| Release notes | 500 na język | `metadata/<lang>/changelogs/<versionCode>.txt` | do napisania przy pierwszym wydaniu |

Zrzuty po kolei: żądanie użycia klucza, parowanie z kodem, zawężenie kilku zakresów, okres,
blokada (klucze na telefonie), Now z czekającymi żądaniami, Historia, odmowa.

Tabletów nie deklarujemy, więc zrzuty 7" i 10" nie są potrzebne.

## Formularze w Play Console (propozycje odpowiedzi)

**Kategoria**: Tools (ewentualnie Productivity). Tagi: Security, Authentication.

**Kontakt**: e-mail (wymagany), strona (opcjonalna), polityka prywatności (wymagana, brak).

**Reklamy**: nie.

**Ocena treści (IARC)**: kategoria „Utility, productivity, communication or other”.
Bez przemocy, treści seksualnych, hazardu. Bez treści od użytkowników, które widzą inni.
Wymiany danych z innymi użytkownikami też nie ma: notatka zleceniodawcy pochodzi z modułu
użytkownika. Wynik: PEGI 3 / Everyone.

**Grupa docelowa**: 18+ (narzędzie dla administratorów), bez dzieci.

**Data safety**: szkic, do potwierdzenia przez RKV.

| Dane | Zbierane? | Po co | Udostępniane? | Uwagi |
|---|---|---|---|---|
| Device or other IDs: token push FCM | tak | App functionality | nie | żeby broker `api.encedo.com/notify` obudził telefon; znika po odparowaniu |
| Device or other IDs: nazwa telefonu | tak, raz przy parowaniu | App functionality | nie | trafia do modułu i do Managera, który ją wyświetla |
| Odpowiedź z kontekstem logowania (sposób odblokowania, poziom sprzętu, czas) | tak | App functionality, Security | nie | podpisana i zaszyfrowana do modułu, broker jej nie czyta; **do decyzji, czy Google uzna to za „App activity”** |
| Lokalizacja, kontakty, zdjęcia, pliki | nie | | | aparat tylko do QR, obraz nie opuszcza telefonu |
| Analityka, crash reporty | nie | | | brak SDK analitycznych |

- Szyfrowanie w transmisji: tak (HTTPS, a odpowiedź dodatkowo zaszyfrowana do modułu).
- Prośba o usunięcie danych: odparowanie w aplikacji albo w Managerze usuwa wpis u brokera.
  Play wymaga też adresu WWW z opisem usuwania; może to być strona polityki prywatności.

**App access** (dostęp dla recenzenta): patrz `store/README.md`. Główna funkcja wymaga
Encedo HEM; w polu instrukcji opisujemy, jak recenzent dostanie moduł albo film.

**Uprawnienia do uzasadnienia**: kamera (skan QR), powiadomienia, biometria.
Brak uprawnień wrażliwych w rozumieniu Play (SMS, lokalizacja, dostępność).
