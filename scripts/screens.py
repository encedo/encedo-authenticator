#!/usr/bin/env python3
"""Every screen of the app in one HTML file, numbered, light and dark side by side.

Runs the browser build with its mock data (`npm run dev`, or `npx vite --port 5181`)
and takes each screen through `?demo=` (src/lib/demo.ts), so a screen that needs
a module, a request or a failure is there without a phone.

    python3 scripts/screens.py [base-url] [out.html]

Needs chromium-browser (a snap one writes only under $HOME) and Pillow.
"""
import base64
import html
import io
import os
import subprocess
import sys
import tempfile

from PIL import Image

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5181/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "screens.html"
# SCREENS_LANG=pl: the screens in Polish (`&lang=` in src/lib/demo.ts)
LANG = os.environ.get("SCREENS_LANG", "")
WIDTH, TALL, NORMAL = 384, 1500, 860

# (group, query, title, what to look at) - the number is the position
SCREENS = [
    ("Start i blokada", "welcome", "Pierwsze uruchomienie", "Przełączniki blokady (biometria, w tle, potwierdzanie każdego Allow) i start."),
    ("Start i blokada", "lock", "Blokada", "Ekran po powrocie do aplikacji albo po 5 min bezczynności; odblokowanie biometrią lub PIN-em."),
    ("Now", "home", "Now z modułami", "Nic nie czeka; ostatnie 24 h, moduły z hostem i ostatnim użyciem, przycisk Check for requests."),
    ("Now", "home-pending", "Now: żądania czekają", "Dwa żądania na liście u góry, nagłówek mówi ile."),
    ("Now", "home-empty", "Now: świeża instalacja", "Brak modułów: podpis i przycisk Pair a module."),
    ("Now", "offline", "Now: bez sieci", "Telefon poza siecią: nagłówek i notatka, że odpowiedzi nie da się wysłać."),
    ("Now", "update-soon", "Aktualizacja zalecana", "Pasek / ekran aktualizacji z Play z przyciskiem Later."),
    ("Now", "must-update", "Aktualizacja wymagana", "Blokujący ekran aktualizacji bez wyjścia."),
    ("Moduły i parowanie", "modules", "Lista modułów", "Nazwa, host i data parowania w drugiej linii."),
    ("Moduły i parowanie", "module", "Szczegóły modułu", "Paired / Responses, host, konto, kod parowania, KID i pid z Copy, Unpair."),
    ("Moduły i parowanie", "pair", "Parowanie: skaner", "Kamera do QR, Paste code."),
    ("Moduły i parowanie", "pair-confirm", "Incoming pairing request", "Host, konto, skąd; link parowania pod Show; nazwa na telefonie; Refuse / Pair."),
    ("Moduły i parowanie", "already-paired", "Już sparowany", "Ten moduł już jest na liście: Pair wyłączony, wyjaśnienie pod (?)."),
    ("Moduły i parowanie", "paired", "Check the code", "Po parowaniu: kod 6 cyfr do porównania z Managerem, nazwa, konto, KID; Cancel / Done."),
    ("Moduły i parowanie", "pair-cancelled", "Pairing cancelled", "Po Cancel na ekranie kodu: telefon wypisany, przerwij też w Managerze."),
    ("Moduły i parowanie", "unpaired", "Unpaired", "Moduł zapomniał telefon (unpair z telefonu)."),
    ("Żądania", "request-keymgmt:use", "Żądanie: użycie klucza", "Notatka zleceniodawcy (not verified), host, skąd; okres 15 min / 1 h / 4 h / 12 h."),
    ("Żądania", "request-keymgmt:use&open", "Klucz: szczegóły pod Show", "Pod grubą linią Key id, typ i etykieta klucza."),
    ("Żądania", "request-longnote", "Długa notatka", "Notatka w jednej linii z Show, które rozwija cały tekst."),
    ("Żądania", "request-storage:disk", "Dysk z zapisem", "Prośba o :rw: przełącznik Allow writing włączony, przycisk read-write."),
    ("Żądania", "request-ro", "Dysk tylko do odczytu", "Prośba bez :rw: brak przełącznika, przycisk Allow read-only."),
    ("Żądania", "request-system:upgrade", "Aktualizacja oprogramowania", "Pojedynczy scope systemowy."),
    ("Żądania", "request-logger:del", "Usunięcie logu", "Pojedynczy scope logu."),
    ("Żądania", "request-auth:ext:pair", "Sparowanie kolejnego telefonu", "Scope auth:ext:pair jako żądanie."),
    ("Żądania", "request-multi", "Kilka scope", "Nagłówek „pierwszy + 3 more”, w stopce 4 scopes · Show."),
    ("Żądania", "request-multi&open", "Kilka scope: lista", "Pod grubą linią każdy scope słowami z przełącznikiem."),
    ("Żądania", "request-multi&open&off=2", "Kilka scope: jeden wyłączony", "Dysk wyłączony: znika Allow writing, przycisk Allow 3 of 4."),
    ("Żądania", "request-uvpin", "Wymaga potwierdzenia (uv=pin)", "Wiersz Allow needs: po Allow monit z PIN-em lub biometrią."),
    ("Żądania", "request-uvbio", "Wymaga biometrii (uv=bio)", "Allow needs: odcisk lub twarz, nie PIN; z notatką."),
    ("Żądania", "request-nobio", "uv=bio bez biometrii", "Telefon bez biometrii: notatka, że Allow nie jest możliwe."),
    ("Żądania", "request-ttl", "Okres z żądania (ttl=1800)", "Dodatkowy przycisk 30 min, zaznaczony."),
    ("Żądania", "request-gone", "Żądanie już obsłużone", "Inny telefon odpowiedział albo moduł przestał czekać."),
    ("Wyniki", "granted-rows", "Access granted", "Po Allow: Request, For, Key id, Note; Next przy kolejnym żądaniu."),
    ("Wyniki", "denied", "Access denied", "Po Deny."),
    ("Wyniki", "expired", "Request expired", "Moduł przestał czekać przed odpowiedzią."),
    ("Wyniki", "cancelled", "Withdrawn", "Zleceniodawca wycofał żądanie."),
    ("Wyniki", "error", "Not delivered", "Broker nieosiągalny: odpowiedź nie doszła."),
    ("Wyniki", "rejected", "Refused", "Broker odrzucił odpowiedź."),
    ("Wyniki", "problem", "Problem", "Ogólny ekran błędu."),
    ("Historia i ustawienia", "history", "Historia", "Dziennik z filtrami (All, Responses, Modules, Push, Broker, System) i pieczęcią."),
    ("Historia i ustawienia", "module-history", "Historia modułu", "Ta sama historia zawężona do jednego modułu."),
    ("Historia i ustawienia", "settings", "Settings", "Przełączniki, wygląd, klucz magazynu, powiadomienia, sekcje deweloperskie."),
    ("Historia i ustawienia", "about", "About", "Wersja, wydawca, licencje."),
    ("Historia i ustawienia", "licences", "Licences", "Lista 229 bibliotek z licencjami."),
]
LONG = {"settings", "licences", "history", "module-history", "about", "module"}


def shot(query: str, theme: str, tmp: str) -> str:
    q = query.split("&", 1)
    url = f"{BASE}?demo={q[0]}&theme={theme}" + (f"&{q[1]}" if len(q) > 1 else "") + (f"&lang={LANG}" if LANG else "")
    height = TALL if q[0] in LONG else NORMAL
    out = os.path.join(tmp, f"{q[0].replace(':', '_')}-{len(query)}-{theme}.png")
    subprocess.run(["chromium-browser", "--headless", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                    f"--window-size={WIDTH},{height}", "--virtual-time-budget=3000", f"--screenshot={out}", url],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
    im = Image.open(out).convert("RGB")
    im = im.resize((im.width * 3 // 4, im.height * 3 // 4), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=82, optimize=True)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def main() -> None:
    tmp = tempfile.mkdtemp(dir=os.path.expanduser("~"), prefix="screens-")
    groups: dict[str, list[str]] = {}
    index: list[str] = []
    for n, (group, query, title, desc) in enumerate(SCREENS, 1):
        light, dark = shot(query, "light", tmp), shot(query, "dark", tmp)
        anchor = f"s{n}"
        index.append(f'<a href="#{anchor}"><b>{n}</b> {html.escape(title)}</a>')
        groups.setdefault(group, []).append(f"""
<article id="{anchor}">
  <header><span class="n">{n}</span><div><h3>{html.escape(title)}</h3><p>{html.escape(desc)}</p><code>?demo={html.escape(query)}</code></div></header>
  <div class="pair"><img loading="lazy" src="{light}" alt="{n} light"><img loading="lazy" src="{dark}" alt="{n} dark"></div>
</article>""")
        print(f"{n:2} {query}", flush=True)
    for f in os.listdir(tmp):
        os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    body = "".join(f"<section><h2>{html.escape(g)}</h2>{''.join(items)}</section>" for g, items in groups.items())
    page = f"""<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ekrany aplikacji</title><style>
:root {{ --bg:#F4F6F5; --surface:#FFFFFF; --ink:#16201E; --muted:#5E6B68; --rule:#D5DCD9; --sealed:#0F5F4B; }}
@media (prefers-color-scheme: dark) {{ :root {{ --bg:#0B0F0E; --surface:#121918; --ink:#E6ECEA; --muted:#8C9996; --rule:#232D2C; --sealed:#4CC9A4; }} }}
* {{ box-sizing: border-box; }}
body {{ margin:0; background:var(--bg); color:var(--ink); font:15px/1.5 system-ui, sans-serif; }}
main {{ max-width:1100px; margin:0 auto; padding:24px 16px 64px; }}
h1 {{ font-size:26px; margin:0 0 4px; }} h2 {{ font-size:13px; letter-spacing:.14em; text-transform:uppercase; color:var(--muted); margin:40px 0 12px; }}
nav {{ display:grid; grid-template-columns:repeat(auto-fill,minmax(230px,1fr)); gap:4px 16px; margin:16px 0; font-size:14px; }}
nav a {{ color:var(--ink); text-decoration:none; }} nav a b {{ color:var(--sealed); display:inline-block; min-width:2ch; }}
article {{ background:var(--surface); border:1px solid var(--rule); border-radius:8px; padding:16px; margin:0 0 16px; }}
article header {{ display:flex; gap:12px; align-items:flex-start; margin-bottom:12px; }}
.n {{ flex:none; width:40px; height:40px; border-radius:50%; background:var(--sealed); color:var(--surface); display:grid; place-items:center; font-weight:700; }}
h3 {{ margin:0; font-size:17px; }} article p {{ margin:2px 0 4px; color:var(--muted); }} code {{ font-size:12px; color:var(--muted); }}
.pair {{ display:grid; grid-template-columns:1fr 1fr; gap:12px; }} .pair img {{ width:100%; height:auto; border:1px solid var(--rule); border-radius:6px; }}
@media (max-width:560px) {{ .pair {{ grid-template-columns:1fr; }} }}
</style></head><body><main>
<h1>Ekrany aplikacji Encedo Authenticator</h1>
<p style="color:var(--muted)">{len(SCREENS)} ekranów i stanów, każdy w jasnym i ciemnym motywie (dane testowe z przeglądarki, szerokość 384 px). Numer służy do odwoływania się w uwagach.</p>
<nav>{''.join(index)}</nav>{body}</main></body></html>"""
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(page)
    print(f"{OUT}: {os.path.getsize(OUT) // 1024} KB")


if __name__ == "__main__":
    main()
