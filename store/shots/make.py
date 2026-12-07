#!/usr/bin/env python3
"""Store screenshots and the Play feature graphic, from the app's demo screens.

Each shot is the app (browser build, mock data, `?demo=`) in a rounded frame
under a caption from captions.json, rendered by headless Chromium at the exact
pixel size each store asks for:

    android   1080 x 1920   store/android/metadata/<lang>/images/phoneScreenshots/
    feature   1024 x 500    store/android/metadata/<lang>/images/featureGraphic.png (+ icon.png 512)
    ios       1320 x 2868   store/ios/screenshots/<lang>/            (iPhone 6.9")
    preview   store/preview.html: every text with its limit and every image, to review in one place

    npx vite build && npx vite preview --port 5181 &    # the browser build, no file watchers
    python3 store/shots/make.py [android|ios|feature ...] [--lang en-GB] [--base URL]

The folders follow fastlane's layout (supply for Play, deliver for the App Store),
so an upload can be scripted later. Needs chromium-browser (a snap one reads and
writes only under $HOME) and Pillow. Fonts are the system ones the app uses; on
this Linux box that is Noto Sans, so the iOS set is worth re-rendering on the Mac
before it goes out.
"""
import argparse
import base64
import glob
import html
import io
import json
import os
import shutil
import subprocess
import tempfile
import urllib.request

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
STORE = os.path.dirname(HERE)
ROOT = os.path.dirname(STORE)

# Canvas in CSS px x scale = store pixels. Text sits top left; the phone (outer
# width `phone`, from `top`) runs off the bottom edge so the app keeps its shape.
TARGETS = {
    "android": dict(w=360, h=640, k=3, pad=30, text=34, eyebrow=9.5, head=27, sub=12.5, top=200, phone=276, bezel=5, bar=30),
    "ios": dict(w=440, h=956, k=3, pad=36, text=46, eyebrow=11, head=33, sub=15, top=272, phone=338, bezel=6, bar=40),
}
APP_WIDTH, APP_HEIGHT = 390, 844  # the app is laid out for this, as on a common phone

# The page is always dark (Encedo greens); the app inside keeps its own theme, light by default.
PAGE, PAGE_GLOW, INK, SOFT, ACCENT, EDGE = "#060A09", "#0E5544", "#F2F8F5", "#93ADA5", "#47C6A3", "#24413A"
GROUND = {"light": ("#F1F4F3", "#0F1414"), "dark": ("#0A0E0E", "#E8F0ED")}  # the app's --ground and --ink
SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif'
MONO = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace'
CLOCK = "10:08"


def chromium(page: str, out: str, w: int, h: int, k: float) -> None:
    page = page if page.startswith("http") else "file://" + page
    subprocess.run(["chromium-browser", "--headless", "--disable-gpu", "--hide-scrollbars",
                    f"--force-device-scale-factor={k}", f"--window-size={w},{h}",
                    "--virtual-time-budget=4000", f"--screenshot={out}", page],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)


def save(src: str, dst: str, size: tuple[int, int]) -> None:
    im = Image.open(src).convert("RGB")  # neither store wants an alpha channel
    if im.size != size:
        raise SystemExit(f"{dst}: rendered {im.size}, wanted {size}")
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst, "PNG", optimize=True)


def app_url(base: str, demo: str, theme: str) -> str:
    q = demo.split("&", 1)
    return f"{base}?demo={q[0]}&theme={theme}" + (f"&{q[1]}" if len(q) > 1 else "")


def app_shot(url: str, out: str, view_h: int, dsf: float) -> str:
    # The app on its own, at the pixel density it will have inside the frame. An
    # iframe would be simpler, but a cross-origin one is not held by virtual time
    # and gets photographed half-loaded.
    chromium(url, out, APP_WIDTH, view_h, dsf)
    return out


def screen_width(t: dict) -> float:
    return t["phone"] - 2 * t["bezel"]


def nobreak(text: str) -> str:
    """Keep hyphenated words (tamper-evident, six-digit) and the product name on one line."""
    return html.escape(text).replace("-", "\u2011").replace("Encedo HEM", "Encedo\u00a0HEM")


def phone(width: float, bezel: float, bar: float, img: str, theme: str, lift: float = 0) -> str:
    """A plain handset: dark bezel with a hairline edge, a status bar in the app's
    own ground colour, then the app. Height is left to the caller (it bleeds off)."""
    ground, ink = GROUND[theme]
    r = width * .14
    icons = f"""<svg viewBox="0 0 54 12" height="{bar * .34}" fill="{ink}"><rect x="0" y="8" width="3" height="4" rx=".6"/><rect x="4.5" y="6" width="3" height="6" rx=".6"/><rect x="9" y="3.5" width="3" height="8.5" rx=".6"/><rect x="13.5" y="1" width="3" height="11" rx=".6"/>
<path d="M27 11.6l-2.4-2.6a3.4 3.4 0 014.8 0zM22.6 6.9a6.3 6.3 0 018.8 0l-1.3 1.4a4.4 4.4 0 00-6.2 0zM20.5 4.6a9.3 9.3 0 0113 0l-1.3 1.4a7.4 7.4 0 00-10.4 0z"/>
<rect x="37.5" y="1.5" width="14" height="9" rx="2.2" fill="none" stroke="{ink}" stroke-width="1.1" opacity=".45"/><rect x="39" y="3" width="10" height="6" rx="1.2"/><rect x="52.4" y="4.3" width="1.4" height="3.4" rx=".6" opacity=".45"/></svg>"""
    return f"""<div class="phone" style="width:{width}px;padding:{bezel}px;border-radius:{r}px">
<div class="screen" style="border-radius:{r - bezel}px;background:{ground}">
<div class="bar" style="height:{bar}px;padding:0 {bar * .75}px;color:{ink};font-size:{bar * .4}px">{CLOCK}{icons}</div>
<div class="view"><img src="file://{html.escape(img)}" alt="" style="margin-top:{-lift * (width - 2 * bezel) / APP_WIDTH}px"></div></div></div>"""


PHONE_CSS = f"""
.phone {{ position: absolute; height: 2000px; background: #0B1211; box-shadow: 0 0 0 1px {EDGE}, inset 0 0 0 1px #000, 0 30px 80px -10px rgba(0, 0, 0, .7); }}
.screen {{ height: 100%; overflow: hidden; display: flex; flex-direction: column; }}
.view {{ flex: 1; overflow: hidden; }}
.bar {{ flex: none; display: flex; align-items: center; justify-content: space-between; font-family: {SANS}; font-weight: 600; letter-spacing: .01em; }}
.screen img {{ display: block; width: 100%; }}
"""


def page_ground(w: float, h: float, cx: float, cy: float) -> str:
    # One soft green light behind the text, one behind the phone; no shapes.
    return (f"radial-gradient({w * 1.1}px {h * .45}px at {w * .2}px 0, {PAGE_GLOW}66, transparent 70%),"
            f"radial-gradient({w * .7}px {w * .7}px at {cx}px {cy}px, {PAGE_GLOW}38, transparent 70%), {PAGE}")


def shot_page(t: dict, img: str, theme: str, cap: dict, lift: float = 0) -> str:
    left = (t["w"] - t["phone"]) / 2
    eyebrow = f'<span class="eyebrow">{html.escape(cap["eyebrow"])}</span>' if cap.get("eyebrow") else ""
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
* {{ box-sizing: border-box; margin: 0; }}
html, body {{ width: {t['w']}px; height: {t['h']}px; overflow: hidden; background: {page_ground(t['w'], t['h'], t['w'] / 2, t['top'] + t['w'] * .3)}; }}
.cap {{ position: absolute; left: {t['pad']}px; right: {t['pad']}px; top: {t['text']}px; display: flex; flex-direction: column; }}
.eyebrow {{ font: 500 {t['eyebrow']}px/1 {MONO}; letter-spacing: .28em; text-transform: uppercase; color: {ACCENT}; margin-bottom: {t['head'] * .5}px; }}
h1 {{ font: 700 {t['head']}px/1.08 {SANS}; letter-spacing: -.025em; color: {INK}; text-wrap: balance; }}
p {{ font: 400 {t['sub']}px/1.42 {SANS}; color: {SOFT}; margin-top: {t['head'] * .42}px; text-wrap: pretty; max-width: 30em; }}
{PHONE_CSS}
</style></head><body>
<div class="cap">{eyebrow}<h1>{nobreak(cap['head'])}</h1><p>{nobreak(cap['sub'])}</p></div>
<div style="position:absolute;left:{left}px;top:{t['top']}px">{phone(t['phone'], t['bezel'], t['bar'], img, theme, lift)}</div>
</body></html>"""


FEATURE_PHONE = dict(phone=176, bezel=4, bar=18, top=30)


def head_mark(out: str) -> str:
    """The Encedo head alone, without the icon's circle: the white silhouette of the
    notification icon, cropped and tinted in the accent colour, at full resolution."""
    src = Image.open(os.path.join(ROOT, "assets", "notification-icon.png")).convert("RGBA")
    alpha = src.getchannel("A").crop(src.getbbox())
    mark = Image.new("RGBA", alpha.size, ACCENT)
    mark.putalpha(alpha)
    mark.save(out)
    return out


def feature_page(img: str, cap: dict, mark: str, theme: str) -> str:
    f = FEATURE_PHONE
    left = 512 - 40 - f["phone"]
    # 512 x 250 CSS at 2x. Play may crop the edges and lays its own button over the
    # middle in some places, so the words sit left and the phone right.
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
* {{ box-sizing: border-box; margin: 0; }}
html, body {{ width: 512px; height: 250px; overflow: hidden; background: {page_ground(512, 250, left + f['phone'] / 2, 150)}; }}
.words {{ position: absolute; left: 40px; top: 0; bottom: 0; width: 250px; display: flex; flex-direction: column; justify-content: center; }}
.brand {{ display: flex; align-items: center; gap: 10px; font: 600 12px/1.2 {SANS}; color: {ACCENT}; margin-bottom: 14px; }}
.brand img {{ height: 30px; width: auto; }}
h1 {{ font: 700 24px/1.08 {SANS}; letter-spacing: -.025em; color: {INK}; text-wrap: balance; }}
p {{ font: 400 11px/1.45 {SANS}; color: {SOFT}; margin-top: 10px; }}
{PHONE_CSS}
</style></head><body>
<div class="words"><span class="brand"><img src="file://{html.escape(mark)}" alt="">Encedo HEM Authenticator</span>
<h1>{nobreak(cap['head'])}</h1><p>{nobreak(cap['sub'])}</p></div>
<div style="position:absolute;left:{left}px;top:{f['top']}px">{phone(f['phone'], f['bezel'], f['bar'], img, theme)}</div>
</body></html>"""


def preview(langs: list[str], out: str) -> None:
    """Everything a reviewer needs in one file: texts with their limits, then the images."""
    def img(path: str, width: int) -> str:
        im = Image.open(path).convert("RGB")
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=84, optimize=True)
        return f'<img src="data:image/jpeg;base64,{base64.b64encode(buf.getvalue()).decode()}" alt="">'

    def texts(folder: str, fields: list[tuple[str, int]]) -> str:
        rows = []
        for name, limit in fields:
            f = os.path.join(folder, name)
            if not os.path.exists(f):
                continue
            t = open(f, encoding="utf-8").read().rstrip("\n")
            over = " over" if len(t) > limit else ""
            rows.append(f'<div class="field"><div class="label">{name} <span class="count{over}">{len(t)} / {limit}</span></div><pre>{html.escape(t)}</pre></div>')
        return "".join(rows)

    parts = []
    for lang in langs:
        a = os.path.join(STORE, "android", "metadata", lang)
        i = os.path.join(STORE, "ios", "metadata", lang)
        shots_a = sorted(glob.glob(os.path.join(a, "images", "phoneScreenshots", "*.png")))
        shots_i = sorted(glob.glob(os.path.join(STORE, "ios", "screenshots", lang, "*.png")))
        feature = os.path.join(a, "images", "featureGraphic.png")
        parts.append(f"""<section><h2>{lang} · Google Play</h2>
{texts(a, [("title.txt", 30), ("short_description.txt", 80), ("full_description.txt", 4000)])}
<div class="label">featureGraphic.png 1024 × 500</div>{img(feature, 1024) if os.path.exists(feature) else ""}
<div class="label">phoneScreenshots 1080 × 1920</div><div class="shots">{"".join(f'<figure>{img(f, 540)}<figcaption>{html.escape(os.path.basename(f))}</figcaption></figure>' for f in shots_a)}</div>
<h2>{lang} · App Store</h2>
{texts(i, [("name.txt", 30), ("subtitle.txt", 30), ("promotional_text.txt", 170), ("keywords.txt", 100), ("description.txt", 4000)])}
<div class="label">iPhone 6.9" 1320 × 2868</div><div class="shots">{"".join(f'<figure>{img(f, 540)}<figcaption>{html.escape(os.path.basename(f))}</figcaption></figure>' for f in shots_i)}</div>
</section>""")
    page = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Store listing preview</title><style>
:root {{ --bg:#F1F4F3; --surface:#fff; --ink:#0F1414; --muted:#6A7773; --rule:#D5DCD9; --sealed:#0F5F4B; --exposed:#94422A; }}
@media (prefers-color-scheme: dark) {{ :root {{ --bg:#0A0E0E; --surface:#121918; --ink:#E8F0ED; --muted:#7C8C87; --rule:#232D2C; --sealed:#47C6A3; --exposed:#DE8467; }} }}
* {{ box-sizing:border-box; }} body {{ margin:0; background:var(--bg); color:var(--ink); font:15px/1.5 system-ui, sans-serif; }}
main {{ max-width:1180px; margin:0 auto; padding:24px 16px 64px; }}
h1 {{ font-size:26px; margin:0 0 4px; }} h2 {{ font:13px/1 ui-monospace, monospace; letter-spacing:.14em; text-transform:uppercase; color:var(--sealed); margin:48px 0 16px; }}
.label {{ font:11.5px/1 ui-monospace, monospace; letter-spacing:.12em; text-transform:uppercase; color:var(--muted); margin:18px 0 8px; }}
.count {{ color:var(--sealed); }} .count.over {{ color:var(--exposed); }}
pre {{ white-space:pre-wrap; font:15px/1.55 system-ui, sans-serif; background:var(--surface); border:1px solid var(--rule); border-radius:5px; padding:12px 14px; margin:0; max-width:72ch; }}
img {{ display:block; max-width:100%; height:auto; border-radius:5px; border:1px solid var(--rule); }}
.shots {{ display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:12px; }}
figure {{ margin:0; }} figcaption {{ font:12px ui-monospace, monospace; color:var(--muted); margin-top:4px; }}
</style></head><body><main><h1>Store listing preview</h1>
<p style="color:var(--muted)">Generated by store/shots/make.py from store/*/metadata and the rendered images.</p>
{"".join(parts)}</main></body></html>"""
    open(out, "w", encoding="utf-8").write(page)
    print(f"{out}: {os.path.getsize(out) // 1024} KB")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("what", nargs="*", default=["android", "feature", "ios"])
    ap.add_argument("--lang", action="append")
    ap.add_argument("--base", default="http://127.0.0.1:5181/")
    ap.add_argument("--theme", choices=["light", "dark"], help="one app theme for every shot, instead of each shot's own")
    a = ap.parse_args()
    data = json.load(open(os.path.join(HERE, "captions.json"), encoding="utf-8"))
    langs = a.lang or ["en-GB", "pl-PL"]
    icon = os.path.join(ROOT, "assets", "icon-1024.png")
    if any(w != "preview" for w in a.what):
        try:
            urllib.request.urlopen(a.base, timeout=5).read(64)
        except OSError as e:
            raise SystemExit(f"{a.base} does not answer ({e}); start the browser build first")
    tmp = tempfile.mkdtemp(dir=os.path.expanduser("~"), prefix="store-shots-")
    try:
        chromium(a.base + "?demo=home", os.path.join(tmp, "warm.png"), APP_WIDTH, 800, 1)  # vite compiles on first load
        for lang in langs:
            for what in a.what:
                if what == "preview":
                    continue
                if what == "feature":
                    images = os.path.join(STORE, "android", "metadata", lang, "images")
                    page = os.path.join(tmp, "feature.html")
                    fw = FEATURE_PHONE["phone"] - 2 * FEATURE_PHONE["bezel"]
                    img = app_shot(app_url(a.base, "request-keymgmt:use", a.theme or "light"), os.path.join(tmp, "feature-app.png"), round(250 * APP_WIDTH / fw), 2 * fw / APP_WIDTH)
                    open(page, "w", encoding="utf-8").write(feature_page(img, data["feature"][lang], head_mark(os.path.join(tmp, "mark.png")), a.theme or "light"))
                    png = os.path.join(tmp, "feature.png")
                    chromium(page, png, 512, 250, 2)
                    save(png, os.path.join(images, "featureGraphic.png"), (1024, 500))
                    Image.open(icon).convert("RGB").resize((512, 512), Image.LANCZOS).save(os.path.join(images, "icon.png"), optimize=True)
                    print(f"{lang} feature graphic, icon")
                    continue
                t = TARGETS[what]
                out = (os.path.join(STORE, "android", "metadata", lang, "images", "phoneScreenshots") if what == "android"
                       else os.path.join(STORE, "ios", "screenshots", lang))
                shutil.rmtree(out, ignore_errors=True)
                for n, s in enumerate(data["shots"], 1):
                    cap = dict(s[lang])
                    cap["sub"] = cap.get(what, cap["sub"])
                    page = os.path.join(tmp, f"{what}-{n}.html")
                    img = app_shot(app_url(a.base, s["demo"], a.theme or s["theme"]), os.path.join(tmp, f"{what}-{n}-app.png"), APP_HEIGHT, t["k"] * screen_width(t) / APP_WIDTH)
                    open(page, "w", encoding="utf-8").write(shot_page(t, img, a.theme or s["theme"], cap, s.get("lift", 0)))
                    png = os.path.join(tmp, f"{what}-{n}.png")
                    chromium(page, png, t["w"], t["h"], t["k"])
                    save(png, os.path.join(out, f"{n}_{s['id']}.png"), (t["w"] * t["k"], t["h"] * t["k"]))
                    print(f"{lang} {what} {n} {s['id']}", flush=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if "preview" in a.what:
        preview(langs, os.path.join(STORE, "preview.html"))


if __name__ == "__main__":
    main()
