"""
星灯りタロットの画像素材を、file:// でも読める Data URI の JS に変換する。

使い方:
  python scripts/build-tarot-textures.py <裏面の画像> <表面フレームの画像>
例:
  python scripts/build-tarot-textures.py tarot_back_1796859150361.jpg tarot_front_ivory_1796860115454.jpg
  （裏面は濃紺、表面は明るいアイボリーの紙に金の飾り枠）
出力:
  js/stage/assets/tarot-textures.js （StageTarotTextures = { back, front, width, height }）

元画像（832x1248 など 2:3 の縦長）は、512x768 に縮小して JPEG にする。
元画像はリポジトリに入れない。
"""
import base64
import io
import sys
from pathlib import Path

from PIL import Image

W, H = 512, 768
QUALITY = 80
OUT = Path(__file__).resolve().parent.parent / "js" / "stage" / "assets" / "tarot-textures.js"


def to_data_uri(path):
    im = Image.open(path).convert("RGB").resize((W, H), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=QUALITY, optimize=True, progressive=False)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def main(argv):
    if len(argv) != 3:
        print(__doc__)
        return 1
    back, front = to_data_uri(argv[1]), to_data_uri(argv[2])
    js = (
        "/* 自動生成: scripts/build-tarot-textures.py（手で編集しない） */\n"
        "(function(root){ root.StageTarotTextures = Object.freeze({ "
        "back: '" + back + "', front: '" + front + "', width:" + str(W) + ", height:" + str(H) + " }); "
        "})(typeof globalThis!=='undefined'?globalThis:this);\n"
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(js, encoding="utf-8")
    print("wrote", OUT, len(js), "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
