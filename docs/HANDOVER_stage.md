STATUS: STAGE2_DONE

# Stage Edition 引き継ぎ（演出つきマヤ暦KIN診断）

最終更新: 2026-12-10 / ブランチ: `claude/stage-edition`（ローカルに commit 済み・push は未実施）

## 1. 今の状態（2段階目まで完了）
- **1段階目**: `stage.html` で 生年月日 → 3〜5秒の演出（4テーマ）→ 結果カード。音は Web Audio で合成。
- **2段階目（今回）**: 占い師が自分のHP・公式LINEに、コードを書かずに組み込める状態にした。
  1. `stage.html` の URL パラメータ（`theme` / `lockTheme` / `embed` / `brand` / `ctaText` + `ctaUrl`）。
  2. 占い師向けの `embed-builder.html`（入力 → プレビュー → ①LINE用URL ②HP用 iframe コードをコピー）。
  3. テーマ別の SNS シェア用結果カード画像（1080×1920 PNG、Canvas、屋号入り、生年月日なし）。
  4. スマホ幅（320〜430px）向けの仕上げと、iframe 埋め込み時の省スペース表示。
- テスト: `npm test` = `tests/*.test.js`（stage 12件 + embed 13件 + sharecard 12件 = 37件）+ 既存 `scripts/test-system.js` + `scripts/test-ui.js`。全パス。
- 既存の `index.html` / `kantei.html` / `js/maya-calculator.js` / `data/` は今回まったく変更していない（それらにある未コミットの変更は別作業のもの。今回のコミットには入れていない）。

## 2. 占い師向けの使い方（そのまま説明に使える）
1. 診断ページ一式（このフォルダ）を https で公開する（例: `https://example.com/maya/`）。
2. `https://example.com/maya/embed-builder.html` を開く。屋号・テーマ・テーマ固定・誘導先URL（公式LINE `https://lin.ee/...` など）・ボタン文言を入れる。
3. 右（スマホでは下）のプレビューで確認 →「見本の結果で確認」で結果画面と誘導ボタンを見る。
4. ①「公式LINEに貼る専用URL」をコピー → LINE公式アカウントの管理画面 → リッチメニュー等のアクション「リンク」に貼る。
5. ②「ホームページに貼るコード」をコピー → WordPress「カスタムHTML」/ Wix「埋め込み → HTMLコード」/ ペライチ・ジンドゥー「HTML」に貼る。
   スクリプトが消されるサービスでも、iframe だけで高さ固定（既定 820px、中でスクロール）で動く。

## 3. URL パラメータの仕様
| 名前 | 値 | 動き |
|---|---|---|
| `theme` | `tarot` `wamodern` `pop` `fever` | 初期テーマ。登録済み id 以外は無視。URL 指定のテーマは localStorage に保存しない（お客さんの好みを上書きしない） |
| `lockTheme` | `1` / `true` だけ真 | テーマ切替チップと「テーマを変えてもう一度見る」を隠す。チップ経由の切替も無効 |
| `embed` | `1` / `true` | 余白・装飾を抑えた表示（`body[data-embed="1"]`）。iframe 内なら親へ高さを通知 |
| `brand` | 文字（30文字まで） | ヘッダー（`#brand-line`）・結果カード下部（`#rc-brand`「提供：屋号」）・`document.title`・シェア画像の下部 |
| `ctaText` | 文字（24文字まで。空なら「詳しく相談する」） | 結果の下の誘導ボタンの文言 |
| `ctaUrl` | `http://` `https://` の絶対URLだけ | 誘導ボタンのリンク先（`target=_blank rel="noopener noreferrer"`）。ボタン下に「lin.ee へ移動します」と行き先のホスト名を出す（偽装対策）。URL が不正ならボタン自体を出さない |
- 同じ名前が複数あるときは最初の1つだけ使う。

## 4. 安全設計（ここを崩さないこと）
- **URL を読む入口は1か所**: `StageEmbedUI.init` → `StageParams.parse(location.search)`。他のファイルで `location.search` を読まない（テスト s2 で検査）。
- **文字**（`sanitizeText`）: NFC 正規化、C0/C1 制御文字・ゼロ幅・書字方向の上書き（U+202E 等）・行区切りを除去、空白を1つにまとめ、絵文字を壊さず文字数で切る。表示は必ず `textContent`（`innerHTML` は stage・builder とも使用禁止。テスト h / s2 / b1）。
- **URL**（`safeHttpUrl`）: 空白・制御文字・`\` を含むものを拒否 → `^https?://ホスト` で始まるものだけ → `new URL()` で解析し protocol が http/https、ホストあり、`user:pass@` なしを確認 → 正規化した `href` を返す。`javascript:`（大文字・前置空白・%エンコード含む）、`data:`、`vbscript:`、`//evil`、相対URL などはすべて空文字。href に入れるのはこの戻り値だけ。
- **iframe コード**（`StageEmbed.buildIframeCode`）: URL は `URLSearchParams` でエンコード、属性は `escapeHtml`、スクリプトに入れる origin は `jsString`（`<` `>` `&` U+2028 をエスケープ）。`sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"`、`allow="web-share"`、`referrerpolicy`。
- **高さ通知**: stage → 親へ `{ type: 'stage:height', height: 数値 }` だけを `'*'` に送る（中身は高さの数値だけで秘密がないため。送り先を固定するには HP の origin を知る必要があり、占い師の手間が増えるので採用しなかった）。受け側スクリプトは `e.origin === stage の配信元` かつ `e.source === その iframe` かつ 高さが数値で範囲内 のときだけ反映。
- embed 表示では `vh` に連動する最小高さを使わない（iframe の高さ ↔ 中身の高さの伸び続けループを防ぐ）。高さは `#stage` の実寸を測る。

## 5. ファイル構成と役割（2段階目で増えたもの）
| ファイル | 行数 | 役割 |
|---|---|---|
| `js/stage/stage-params.js` | 104 | URL パラメータの安全化（純粋関数）。`StageParams.parse / sanitizeText / safeHttpUrl / urlHost` |
| `js/stage/stage-embed.js` | 123 | LINE用URL・iframe コードの組み立て（純粋関数）。`StageEmbed.normalizeConfig / buildStageUrl / buildIframeCode / resolveBase` |
| `js/stage/stage-embed-ui.js` | 105 | 屋号・CTA・embed・テーマ固定を画面に当てる。親への高さ通知。`StageEmbedUI.init / get / notifyHeight` |
| `js/stage/stage-sharecard-themes.js` | 427 | シェア画像のテーマ4種（背景・枠・飾り・配色・フォント）。`StageShareThemes.get / ids / util` |
| `js/stage/stage-sharecard.js` | 234 | シェア画像の共通レイアウト。`StageShareCard.draw(ctx, result, {themeId, brand}) / render / toBlob / wrapText` |
| `js/stage/stage-share-ui.js` | 150 | 画像のプレビュー・保存（`<a download>`）・シェア（Web Share API、使える端末だけ）・長押し保存の案内のモーダル |
| `css/stage/embed.css` | 81 | 屋号・誘導ボタン・embed 表示・320〜374px の調整 |
| `css/stage/share.css` | 61 | シェアモーダル（iframe 内ではボタンの近くに出す） |
| `embed-builder.html` + `js/builder/embed-builder.js` + `js/builder/builder-copy.js` + `css/builder.css` | 177 / 281 / 40 / 165 | 占い師向けの埋め込みコード生成ツール（`noindex`） |
| `tests/stage-embed.test.js` | 287 | 安全化・コード生成・偽 DOM での表示・builder の静的検査 |
| `tests/stage-sharecard.test.js` | 366 | 4テーマ × 260 KIN で描画、はみ出しなし、生年月日なし、モーダルの動き |
- 変更: `stage.html`（屋号・CTA・シェアボタンの受け皿と script/link の追加）、`js/stage/stage-controller.js`（URL 設定の適用、テーマ固定、シェアボタン、`StageApp.getConfig()`）。
- 1段階目のファイル（契約・アダプター・音・演出・テーマ）の説明は git の前の版（commit `8b68950` の本ファイル）を参照。仕組みは変わっていない。
- `StageApp` に `getConfig()` を追加（安全化済みの URL 設定を返す）。

## 6. 3段階目への引き継ぎ（候補。上から優先）
1. **実機確認**（最優先・未実施）: このセッションではブラウザを起動できず、画面・画像は自動テスト（偽の DOM / 偽の Canvas）でしか確認していない。iPhone SE・大型 iPhone・Android の Chrome、LINE 内ブラウザ、WordPress の iframe で、(a) 4テーマのシェア画像の見た目、(b) 長押し保存・「画像を保存」・「シェアする」、(c) 誘導ボタンで LINE が開くか、(d) 高さ自動調整、(e) 320px で横はみ出しがないか、を確認する。
2. **CI を通す**: `stage.html` は `data/kin-quotes-260.js` を読み、`npm test` は `scripts/` を使うが、どちらも git 未追跡（別作業の分）。そのため GitHub の CI は今は失敗する。別作業側と相談してコミットする。
3. **算命学エンジン**: `adapter-sanmei.js` を足す（1段階目の手順どおり）。シェア画像・埋め込みはエンジンに依存しない（StageResult だけを見る）のでそのまま使える。
4. **集客の計測**: 誘導ボタンのクリック数を占い師が知りたくなるはず。外部送信を増やさない方法（`ctaUrl` に占い師自身が UTM を付ける案内など）から検討。
5. **KIN 番号だけで開く `?kin=114`**: アダプターに「KIN から StageResult を作る」関数が必要（未実装）。
6. シェア画像のフォント: Google Fonts が読めない環境では OS の明朝・丸ゴ・ゴシックで描く（崩れはしないが雰囲気は落ちる）。

## 7. 既知の制約・注意
- `ctaUrl` は http/https なら どのドメインでも通る（占い師が自由に誘導先を決めるため）。細工した URL を配られた場合の偽装対策として、ボタンの下に行き先のホスト名を必ず表示している。
- LINE 内ブラウザでは `download` が効かないことがある → モーダルで「長押しで保存」を案内。Web Share API は対応端末だけボタンを出す。
- iPhone のマナーモードでは Web Audio が鳴らない（1段階目から）。
- `calculateKin` の `leapYearAdjust=true`（既定）はうるう年の3月だけ +1（1段階目から。仕様どおりかの確認が必要）。
- `tmp-builder/`（builder の確認用スクリプト）は作業用。コミットしていない。
- ファイルは1つ500行以内（テスト f / b1 / sharecard で検査）。

## 8. 確認の手順
```
npm test                                   # 全部
node --test "tests/*.test.js"              # Stage だけ（37件）
```
画面は `python -m http.server` で配信して `http://127.0.0.1:8000/stage.html` と `http://127.0.0.1:8000/embed-builder.html`。
例: `stage.html?theme=fever&lockTheme=1&brand=星読みサロン&ctaText=LINEで予約する&ctaUrl=https://lin.ee/xxxx`
（`file://` でも開けるが、builder の「見本の結果で確認」と高さ自動調整は http(s) のときだけ動く）
