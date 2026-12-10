// Build distributable ZIP package for Maya KIN Stage Edition v1.0
// Usage: node scripts/build-stage-zip.mjs
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const DIST_DIR = join(ROOT, "dist");
const STAGE_DIR = join(DIST_DIR, "_staging_maya-kin-stage-edition-v1.0");
const OUT_ZIP = join(DIST_DIR, "maya-kin-stage-edition-v1.0.zip");

const INCLUDE_ITEMS = [
  "stage.html",
  "embed-builder.html",
  "css/builder.css",
  "css/stage",
  "js/maya-calculator.js",
  "js/stage",
  "js/vendor",
  "js/builder",
  "data/kin-table-1910-1929.js",
  "data/kin-table-1930-1949.js",
  "data/kin-table-1950-1969.js",
  "data/kin-table-1970-1989.js",
  "data/kin-table-1990-2009.js",
  "data/kin-table-2010-2029.js",
  "data/kin-table-2030-2065.js",
  "data/kin-descriptions.js",
  "data/kin-quotes-260.js",
];

const GUIDE_TEXT = `============================================================
  マヤ暦KIN診断 Stage Edition v1.0 導入ガイド
============================================================

このたびはご購入ありがとうございます。
このキットは、ご自身のホームページや公式LINEの中に
「5つの演出テーマつきマヤ暦KIN診断」を組み込むためのファイル一式です。
月額サーバー費用や外部API契約は不要で、そのまま動きます。

------------------------------------------------------------
1. まずは自分のパソコンで動かしてみる
------------------------------------------------------------
1) このZIPファイルを右クリックして「すべて展開」します。
2) 展開したフォルダの中の「stage.html」をダブルクリックすると、
   ブラウザで診断画面が開きます。
3) 画面下のボタンで5つのテーマを切り替えられます：
   - 星巡りの刻（天文台・天球儀の雰囲気。最初に表示されます）
     ※3D演出です。古い端末などで3Dが使えない場合は、自動で軽い演出に切り替わります。
   - 星灯りタロット（大人の女性・サロン向け）
     ※3D演出です。古い端末などで3Dが使えない場合は、自動で軽い演出に切り替わります。
   - 和モダン金箔（本格占い向け）
   - ポップガチャ（子ども・ファミリー向け）
     ※こちらも3D演出です。古い端末などで3Dが使えない場合は、自動で軽い演出に切り替わります。
   - 激アツ確変（SNS動画・エンタメ向け）

------------------------------------------------------------
2. ホームページ・公式LINEに組み込む手順
------------------------------------------------------------
1) 展開したフォルダの中身をまるごと、ご自身のWebサーバー
   （エックスサーバー・ロリポップ・GitHub Pages・Cloudflare Pages 等）
   にアップロードします。
2) フォルダ内の「embed-builder.html」をブラウザで開きます。
3) 以下の項目を入力すると、リアルタイムでプレビューを確認できます：
   - あなたの屋号・サロン名（例：〇〇サロン）
   - お好みの演出テーマ（固定する／お客さんに選ばせる）
   - 公式LINEや予約ページのURL、ボタンの文字
4) 画面下のボタンから
   - 公式LINEのリッチメニューに貼る「専用URL」
   - ホームページに貼る「埋め込みコード（iframe）」
   をコピーして貼り付ければ導入完了です。

------------------------------------------------------------
3. お客さんがSNSでシェアする機能
------------------------------------------------------------
診断結果の画面にある「結果カードを保存」ボタンを押すと、
選んだテーマに合わせたスマホ縦長サイズの結果画像（PNG）が保存されます。
ご自身の屋号もカード下部に入るため、お客さんがストーリーやXに
投稿すると、そのままあなたの広報につながります。

------------------------------------------------------------
4. うまく設置できない場合
------------------------------------------------------------
サーバーへのアップロードや公式LINEへの接続が難しい場合は、
「設置代行オプション」もご用意しています。購入元のページより
お気軽にご相談ください。
`;

rmSync(STAGE_DIR, { recursive: true, force: true });
mkdirSync(STAGE_DIR, { recursive: true });

for (const rel of INCLUDE_ITEMS) {
  const src = join(ROOT, rel);
  if (!existsSync(src)) {
    throw new Error(`Missing required file for package: ${rel}`);
  }
  const dest = join(STAGE_DIR, rel);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest, { recursive: true });
}

writeFileSync(join(STAGE_DIR, "README_導入ガイド.txt"), GUIDE_TEXT, "utf8");

if (existsSync(OUT_ZIP)) rmSync(OUT_ZIP, { force: true });

if (process.platform === "win32") {
  // Compress-Archive occasionally fails when freshly copied files are still locked (e.g. by antivirus): retry a few times
  for (let attempt = 1; ; attempt++) {
    try {
      execFileSync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          `$ErrorActionPreference = 'Stop'; Start-Sleep -Milliseconds ${attempt === 1 ? 0 : 1500}; Compress-Archive -Path "${STAGE_DIR}\\*" -DestinationPath "${OUT_ZIP}" -Force`,
        ],
        { stdio: "inherit" },
      );
      break;
    } catch (err) {
      if (existsSync(OUT_ZIP)) rmSync(OUT_ZIP, { force: true });
      if (attempt >= 3) { rmSync(STAGE_DIR, { recursive: true, force: true }); throw err; }
      console.warn(`Compress-Archive failed (attempt ${attempt}); retrying...`);
    }
  }
} else {
  execFileSync("zip", ["-r", OUT_ZIP, "."], { cwd: STAGE_DIR, stdio: "inherit" });
}

rmSync(STAGE_DIR, { recursive: true, force: true });
if (!existsSync(OUT_ZIP)) throw new Error(`ZIP was not created: ${OUT_ZIP}`);
console.log(`Built package: ${OUT_ZIP}`);
