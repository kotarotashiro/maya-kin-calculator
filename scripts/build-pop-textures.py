"""
ポップガチャの画像素材を、file:// でも読める Data URI の JS に変換する。

使い方:
  python scripts/build-pop-textures.py <スタジオ背景の画像> <景品メダル表面の画像>
例:
  python scripts/build-pop-textures.py pop_bg_studio_1796877009828.jpg pop_medal_front_1796877026675.jpg
出力:
  js/stage/assets/pop-textures.js
  （StagePopTextures = { medal, medalSize, bgStudio, bgWidth, bgHeight }）
  読み込み時に、document があれば CSS変数 --pop-bg-studio（url("data:...")）にも bgStudio を入れる。
  css/stage/theme-pop.css の .bg-pop がこの変数を背景に使う（無いときはグラデーション）。

変換:
  メダル（medal）: 正方形の画像から金の円の外縁を探し、その外接正方形（+1% の余白）で切り抜いて
    512x512 に縮小し、JPEG 品質85。円が見つからないときは中央 84% の正方形で切り抜く。
  背景（bgStudio）: 横長を幅1280px（縦横比そのまま）に縮小し、JPEG 品質88。base64 で 200KB 以内に収める。
元画像はリポジトリに入れない。
"""
import base64
import io
import sys
from pathlib import Path

from PIL import Image

MEDAL = 512
MEDAL_QUALITY = 85
BG_W = 1280
BG_QUALITY = 88
BG_MAX_BYTES = 200 * 1024
OUT = Path(__file__).resolve().parent.parent / "js" / "stage" / "assets" / "pop-textures.js"
PREFIX = "data:image/jpeg;base64,"


def encode(im, quality):
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=quality, optimize=True, progressive=False)
    return PREFIX + base64.b64encode(buf.getvalue()).decode("ascii")


def ring_bounds(im):
    """金の輪（背景のクリームより暗く、黄色みの強い画素）の外接範囲。見つからなければ None"""
    small = im.resize((256, 256), Image.BILINEAR)
    px = small.load()
    xs, ys = [], []
    for y in range(256):
        for x in range(256):
            r, g, b = px[x, y]
            if r > 150 and g > 110 and b < 120 and r - b > 90:  # 金色
                xs.append(x)
                ys.append(y)
    if len(xs) < 200:
        return None
    k = im.width / 256
    return min(xs) * k, min(ys) * k, (max(xs) + 1) * k, (max(ys) + 1) * k


def medal_uri(path):
    src = Image.open(path).convert("RGB")
    b = ring_bounds(src)
    if b:
        cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        half = max(b[2] - b[0], b[3] - b[1]) / 2 * 1.01
    else:
        cx, cy = src.width / 2, src.height / 2
        half = min(src.width, src.height) * 0.42
    box = (round(cx - half), round(cy - half), round(cx + half), round(cy + half))
    im = src.crop(box).resize((MEDAL, MEDAL), Image.LANCZOS)
    print("medal crop", box, "of", src.size)
    return encode(im, MEDAL_QUALITY)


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


def main(argv):
    if len(argv) != 3:
        print(__doc__)
        return 1
    bg, bw, bh = bg_uri(argv[1])
    medal = medal_uri(argv[2])
    js = (
        "/* 自動生成: scripts/build-pop-textures.py（手で編集しない） */\n"
        "(function(root){ const T = root.StagePopTextures = Object.freeze({ "
        "medal: '" + medal + "', medalSize:" + str(MEDAL) + ", "
        "bgStudio: '" + bg + "', bgWidth:" + str(bw) + ", bgHeight:" + str(bh) + " }); "
        "try { if (root.document && root.document.documentElement) "
        "root.document.documentElement.style.setProperty('--pop-bg-studio', 'url(\"' + T.bgStudio + '\")'); } catch (e) { /* 背景が入らなくてもグラデーションで動く */ } "
        "})(typeof globalThis!=='undefined'?globalThis:this);\n"
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(js, encoding="utf-8")
    print("wrote", OUT, len(js), "bytes; medal", len(medal), "bgStudio", len(bg), (bw, bh))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
