"""
星灯りタロットの画像素材を、file:// でも読める Data URI の JS に変換する。

使い方:
  python scripts/build-tarot-textures.py <裏面の画像> <表面フレームの画像> [<夜空の背景画像>]
例:
  python scripts/build-tarot-textures.py tarot_back_1796859150361.jpg tarot_front_ivory_1796860115454.jpg tarot_bg_night_1796863423178.jpg
  （裏面は濃紺、表面は明るいアイボリーの紙に金の飾り枠、背景は深い夜空と星雲の横長画像）
  元画像が手元に無い素材は、画像の代わりに「-」を書くと、今の tarot-textures.js の中身をそのまま残す。
出力:
  js/stage/assets/tarot-textures.js
  （StageTarotTextures = { back, front, width, height, bgNight, bgWidth, bgHeight }）
  読み込み時に、document があれば CSS変数 --tarot-bg-night（url("data:...")）にも bgNight を入れる。
  css/stage/theme-tarot.css の .bg-tarot がこの変数を背景に使う（無いときは今のグラデーション）。

変換:
  カード（back / front）: 2:3 の縦長（832x1248 など）を 512x768 に縮小し、JPEG 品質80。
  背景（bgNight）: 横長（1344x756 など）を幅1280px（縦横比そのまま）に縮小し、JPEG 品質92（暗い滑らかなグラデーションの段差を出さないため高め）。base64 で 250KB 以内に収める。
元画像はリポジトリに入れない。
"""
import base64
import io
import re
import sys
from pathlib import Path

from PIL import Image

W, H = 512, 768
QUALITY = 80
BG_W = 1280
BG_QUALITY = 92
BG_MAX_BYTES = 250 * 1024
OUT = Path(__file__).resolve().parent.parent / "js" / "stage" / "assets" / "tarot-textures.js"
PREFIX = "data:image/jpeg;base64,"


def encode(im, quality):
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=quality, optimize=True, progressive=False)
    return PREFIX + base64.b64encode(buf.getvalue()).decode("ascii")


def card_uri(path):
    return encode(Image.open(path).convert("RGB").resize((W, H), Image.LANCZOS), QUALITY)


def bg_uri(path):
    """幅 BG_W・縦横比そのまま。大きすぎるときは品質を少しずつ下げる。戻り値は (uri, 幅, 高さ)"""
    src = Image.open(path).convert("RGB")
    bh = round(src.height * BG_W / src.width)
    im = src.resize((BG_W, bh), Image.LANCZOS)
    q = BG_QUALITY
    uri = encode(im, q)
    while len(uri) > BG_MAX_BYTES and q > 50:
        q -= 4
        uri = encode(im, q)
    return uri, BG_W, bh


def read_existing():
    """今の出力ファイルから Data URI と大きさを読む（元画像が無い素材をそのまま残すため）"""
    if not OUT.exists():
        return {}
    text = OUT.read_text(encoding="utf-8")
    found = {}
    for key in ("back", "front", "bgNight"):
        m = re.search(key + r": '(" + re.escape(PREFIX) + r"[A-Za-z0-9+/=]+)'", text)
        if m:
            found[key] = m.group(1)
    m = re.search(r"bgWidth:(\d+), bgHeight:(\d+)", text)
    if m:
        found["bgSize"] = (int(m.group(1)), int(m.group(2)))
    return found


def main(argv):
    if len(argv) not in (3, 4):
        print(__doc__)
        return 1
    old = read_existing()
    srcs = {"back": argv[1], "front": argv[2], "bgNight": argv[3] if len(argv) == 4 else "-"}
    out = {}
    bg_size = old.get("bgSize", (BG_W, round(756 * BG_W / 1344)))
    for key, src in srcs.items():
        if src == "-":
            if key not in old:
                print("「-」を書いた素材 %s は、今のファイルに無いので作れません" % key)
                return 1
            out[key] = old[key]
        elif key == "bgNight":
            out[key], bw, bh = bg_uri(src)
            bg_size = (bw, bh)
        else:
            out[key] = card_uri(src)
    js = (
        "/* 自動生成: scripts/build-tarot-textures.py（手で編集しない） */\n"
        "(function(root){ const T = root.StageTarotTextures = Object.freeze({ "
        "back: '" + out["back"] + "', front: '" + out["front"] + "', width:" + str(W) + ", height:" + str(H) + ", "
        "bgNight: '" + out["bgNight"] + "', bgWidth:" + str(bg_size[0]) + ", bgHeight:" + str(bg_size[1]) + " }); "
        "try { if (root.document && root.document.documentElement) "
        "root.document.documentElement.style.setProperty('--tarot-bg-night', 'url(\"' + T.bgNight + '\")'); } catch (e) { /* 背景が入らなくてもグラデーションで動く */ } "
        "})(typeof globalThis!=='undefined'?globalThis:this);\n"
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(js, encoding="utf-8")
    print("wrote", OUT, len(js), "bytes; bgNight", len(out["bgNight"]), "bytes", bg_size)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
