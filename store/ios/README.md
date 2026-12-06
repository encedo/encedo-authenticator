# App Store

Bundle id `com.encedo.mobile.auth.ios.v2`. iOS rusza po Androidzie (decyzja z 1 grudnia 2026).

## Co jest

| Pole w App Store Connect | Limit | Plik | Stan |
|---|---|---|---|
| Name | 30 | `metadata/<lang>/name.txt` | gotowe (24) |
| Subtitle | 30 | `metadata/<lang>/subtitle.txt` | gotowe (27 / 30) |
| Promotional text | 170 | `metadata/<lang>/promotional_text.txt` | gotowe; można zmieniać bez nowej wersji |
| Description | 4000 | `metadata/<lang>/description.txt` | szkic: tekst z Play, ale fakty dla iPhone'a |
| Keywords | 100, po przecinku | `metadata/<lang>/keywords.txt` | szkic (90 / 93) |
| Screenshots iPhone 6.9" | 1–10, 1320 × 2868 | `screenshots/<lang>/` | 8 sztuk ze skryptu |
| Support URL, Privacy Policy URL | wymagane | `metadata/<lang>/support_url.txt`, `privacy_url.txt` | **brak adresów** |
| What's New | 4000 | `metadata/<lang>/release_notes.txt` | przy pierwszym wydaniu nie jest potrzebne |

Różnice w opisie względem Play:
- klucz modułu jest zaszyfrowany kluczem z Pęku kluczy, który zostaje na tym urządzeniu (bez Secure Enclave);
- blokada: Face ID, Touch ID albo kod;
- nie piszemy o blokadzie zrzutów, bo na iOS jest tylko zasłona w przełączniku aplikacji;
- nie piszemy, że push nie zawiera treści żądania: na iOS trzeba to najpierw sprawdzić
  (APNs bez widocznego alertu bywa dławiony).

Zrzuty z Androida i iOS mają te same ekrany. Na iOS zmienia się tylko podpis piątego (Face ID).
App Store skaluje 6.9" w dół do mniejszych iPhone'ów, więc jeden zestaw wystarczy.
Jeśli aplikacja ma działać na iPadzie, potrzebny będzie zestaw 13" (2064 × 2752).
Propozycja: tylko iPhone.

## Formularze w App Store Connect (propozycje)

**Kategoria**: Utilities, druga Business.

**Age rating**: 4+ (brak treści z listy).

**App Privacy** (etykiety): odpowiedniki z Play.
- *Identifiers → Device ID*: token push, do funkcji aplikacji, niepowiązany z tożsamością,
  bez śledzenia.
- Nazwa telefonu: tak samo.
- Reszta: „Data Not Collected”. Do potwierdzenia przez RKV.

**Export compliance**: aplikacja używa kryptografii (X25519, Ed25519, AES-GCM) do
uwierzytelnienia i ochrony własnych danych. Prawdopodobnie zwolnienie (kategoria 5 część 2,
uwierzytelnianie). W `Info.plist` ustawiamy `ITSAppUsesNonExemptEncryption`. **Do decyzji
przez RKV**; od tego zależy, czy trzeba składać roczny raport.

**App Review**: notatka dla recenzenta i film (patrz `store/README.md`). Bez tego odrzucenie
z powodu 2.1 (App Completeness) jest niemal pewne.
