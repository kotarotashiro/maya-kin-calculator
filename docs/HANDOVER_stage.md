STATUS: STAGE3_DONE

# Stage Edition 引き継ぎ（演出つきマヤ暦KIN診断）

最終更新: 2026-12-10 / ブランチ: `claude/stage-edition`（全3段階ローカル commit 済み・push は未実施）

## 1. 今の状態（全3段階完了・朝確認OK）
- **1段階目**: `stage.html` で 生年月日 → 3〜5秒の演出（4テーマ）→ 結果カード。音は Web Audio で合成。
- **2段階目**: URLパラメータ制御、`embed-builder.html`（HP・公式LINE埋め込みコード自動生成）、テーマ別SNS結果カード画像（1080×1920 PNG）、スマホレスポンシブ。
- **3段階目（最終仕上げ）**:
  1. 別サブエージェントによる敵対的コードレビューを実施し、Critical 1件・High 2件・Medium 3件（CI依存ファイル漏れ、生Bidi制御文字、iPhone SEでのfeverはみ出し、Web Audio resume例外、モーダル閉じ忘れ、themeIds引き継ぎ）をすべて修正。
  2. 占い師納品用の買い切り配布ZIP（`dist/maya-kin-stage-edition-v1.0.zip`）および生成スクリプト（`scripts/build-stage-zip.mjs`）を完成。
  3. 販売・告知用テキスト一式（`docs/LAUNCH_KIT_stage.md`：note有料記事案・ココナラ出品案・SNS告知5本）を作成。
- **テスト結果**: `npm test`（`tests/*.test.js` 102件 ＋ `scripts/test-system.js` ＋ `scripts/test-ui.js`）全パス。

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
node --test "tests/*.test.js"              # Stage だけ（102件）
```
画面は `python -m http.server` で配信して `http://127.0.0.1:8000/stage.html` と `http://127.0.0.1:8000/embed-builder.html`。
例: `stage.html?theme=fever&lockTheme=1&brand=星読みサロン&ctaText=LINEで予約する&ctaUrl=https://lin.ee/xxxx`
（`file://` でも開けるが、builder の「見本の結果で確認」と高さ自動調整は http(s) のときだけ動く）

## 9. 星灯りタロットの3D演出（Three.js）

- 構成: `js/stage/themes/tarot.js`（指揮・CSS 版へのフォールバック）／`js/stage/themes/tarot-3d.js`（Three.js の場面・動き・後始末）／`js/stage/themes/tarot-3d-face.js`（表面の絵・光の粒・光沢の筋・画像読み込み）／`js/stage/themes/tarot-3d-hold.js`（演出後の「タップして鑑定結果を見る」待ち。読み込み順は face → hold → 3d → tarot）／`js/stage/assets/tarot-textures.js`（カード画像の Data URI。file:// でも読める）／`js/vendor/three.min.js`（three@0.159.0・MIT。先頭の非推奨警告1文だけ削除。詳細は `js/vendor/THREE_README.txt`）。
- 流れ（総 4600ms。performance.now 基準）: 降臨 0–1.2s → 溜め 1.2–2.1s → 反転 2.1–3.1s（金の光の粒は 2.4s）→ 余韻 3.1–4.6s（光沢の筋は 3.55s〜）。光輪・白いドーナツ状の光は廃止し、金の塵と、反転時のやわらかい金の残光だけにした。4.6s のあとは「待ち」（下記）。`onPhase` で descend / gather / flip / linger / shimmer を通知し、音と字幕は tarot.js が鳴らす。
- 使えない・失敗したとき: THREE や WebGL が無ければ最初から CSS 版。途中の失敗（文脈喪失など）は `console.warn` を出し、残り時間に収めた CSS 版へ切り替える。スキップ・時間切れは何もせず抜ける。
- 後始末: 終了・abort・例外のどれでも1回だけ `dispose()`（rAF 停止、resize 解除、Geometry/Material/Texture の dispose、renderer.dispose → forceContextLoss、canvas 除去）。ブラウザで 60 回連続再生して WebGL の警告が出ないことを確認済み。
- 画像の差し替え: `python scripts/build-tarot-textures.py <裏面> <表面フレーム> [<夜空の背景>]`（カードは 512×768 の JPEG 品質80。背景は 1280×720・品質92・250KB 以内。`-` を渡すと、今の出力にある画像をそのまま残す）。背景は `StageTarotTextures.bgNight` と CSS 変数 `--tarot-bg-night` になり、`.bg-tarot` が cover/center で使う（変数が無いときは従来のグラデーション）。元画像はリポジトリに入れない。表面フレームは明るいアイボリーの紙。文字色は `drawFront` の `INK`（バッジ・飾り線 #9c7322／紋章名 #131a3d／サブタイトル #3b4266）。
- 確認の方法: `python -m http.server` で出して stage.html を開く（file:// は内蔵ブラウザで開けない）。THREE を消す（`delete window.THREE`）と CSS 版で最後まで動く。
- 配布ZIP: `scripts/build-stage-zip.mjs` の INCLUDE_ITEMS に `js/vendor` を追加済み（assets は `js/stage` に含まれる）。
- 時間と中断: 経過時間は performance.now() 基準で、安全タイマーは play 開始の直後（最初の await より前）に張る（準備が長引いても約 4630ms で終わる）。重い段（renderer 生成・環境マップ・compileAsync）の間に setTimeout(0) を挟み、そのたびに abort を確かめる。compileAsync の確認中に abort されたら、canvas はすぐ外し、Material などの dispose は確認が終わってから（最長500ms）行う。
- 音: フレームが飛んで phase を越えたとき、onPhase(name, latest) は全部呼ばれるが、音は latest=true の phase だけ鳴らす。
- スクロール: 3D の canvas は演出エリアより上下に最大80px大きく置くが、画面（viewport）の外へは出さない（はみ出すとページが伸びて縦スクロールが出るため。`layout()` の ext）。base.css や body の overflow は触っていない。320×568 と 390×844 で、再生中に body.scrollHeight == clientHeight を確認済み。
- WebGL 判定: 判定用の文脈と renderer の両方に `failIfMajorPerformanceCaveat: true`。ソフトウェア描画の端末は CSS 版になる。
- embed-builder.html: tarot.js を読むのはテーマ一覧（名前・説明）のためだけで、builder 自体は演出を再生しない（3D の素材も three も読まない。意図どおり）。プレビューは iframe で stage.html を開くので、そこでは3D版も動く。
- 待機（ホールド）の作り: tarot は `holdsForTap: true`。controller は reduced-motion でないときだけ `ctx.holdBegin` を渡し、演出の終わり（4.6秒）にテーマが `holdBegin()` を呼ぶと、controller の打ち切りタイマーが外れる。待機中も `state.running` は true のまま、時間制限は無い。待機の中身（ボタン・入力・後始末）は `StageTarotHold`（tarot-3d-hold.js）が持ち、3D 版・CSS 版で共通。
  - 進む操作: 実体の `<button>`（タップして鑑定結果を見る。フォーカス済み）、画面のタップ・クリック、Enter・Space → 0.45 秒（`StageTarotHold.LEAVE_MS`。ここ1か所）でフェードアウトして結果へ。スキップ・Escape はすぐ結果へ。音ボタン（`.stage-controls` の中）では進まない。
  - 進まない操作: 待機に入って 300ms 以内、マウスで 10px 以上ドラッグして離したとき、Ctrl/Cmd/Alt 付き・長押しのリピート・変換中の Enter/Space。
  - iOS Safari・LINE 内ブラウザ対策: クリック可能でない要素へのタップは click にならないことがあるため、待機中だけ演出エリアと `#screen-play` に `.tr-holding`（cursor:pointer, touch-action:manipulation）を付け、`#screen-play`（無ければ演出エリア）の `pointerup` でも受ける。document の click と二重に来ても `done` フラグで1回だけ進む。終わったらクラスもリスナーも外す。
  - 時計のずれ（M2）: controller のタイマーは `playTheme` の先頭から、3D の 4600ms は `isSupported()` の確認・準備のあとから数える。そのため待機するテーマだけ打ち切りの上限を `planned + 1200ms`（最大 6000ms）にした（`HOLD_SLACK` / `HOLD_LIMIT_MAX`）。待機に入らないテーマ・低モーションは従来どおり `planned + 300ms`（4.9 秒）。待機に入れないほど遅い端末でも 5.8 秒で結果へ進み、固まらない。
  - 失敗の扱い: `StageTarotHold.create` が例外を出したら 3D 版は `finish()` して結果へ進む。**待機中に WebGL の文脈が失われたときも、CSS 版へ戻らず結果へ進む（仕様。L4）**。長い待機（30 秒超）は描画を 4 フレームに 1 回へ間引く（勝手には進めない）。
  - 傾きは最大約 5〜6° でポインタに追従、金の光沢も追従。reduced-motion は待たない（900ms の「診断中…」→ 結果のまま）。他のテーマは `holdsForTap` を持たず影響なし。
  - レイアウト確認済み: 390x844・320x568・embed（`.play-area` 440px）で、待機ボタンはカードと重ならない（ボタンは演出エリアの下端 1%）。focus-visible は 2px の明るい枠＋光。
- 見た目（タロット限定）: すべて `body[data-theme="tarot"]` の下。二重罫のパネル、下線だけの入力、角 2px のボタン、文字と下線だけのチップ、`.rc-rank { display:none }`（SR は出さない）。`css/stage/theme-tarot.css` のみ。
- 加算合成の注意: 透明な WebGL canvas に加算合成すると alpha が a の2乗になり、8bit で 0 に落ちて薄い所が四角・楕円に「切れて」見える。広く薄い残光（glow）は通常合成にしてある。加算合成は小さな塵・火花・光沢の筋だけに使う。
- テスト: `tests/stage-hold.test.js`（待機の部品・CSS 版・controller・静的検査）／`tests/stage-tarot-flow.test.js`（実の controller + tarot.js + 3D + hold を通しで動かす。低速端末の時計のずれ・スキップ・Escape・部品の例外）／`tests/helpers/tarot-world.js`（偽の THREE・DOM・時計。`makeApp` で通し用の世界も作る）／`tests/stage-tarot3d-play.test.js`／`tests/stage-tarot3d.test.js`（登録・素材・ZIP・CSS 版の時間配分）／`tests/stage-tarot3d-play.test.js`（偽の THREE・DOM・時計で play() を動かし、abort 各所の後始末・安全タイマー・phase 通知を確認）。

## 10. 鑑定文と共有画像の本文（補足）

- `js/stage/stage-maya-copy.js`: 鑑定文（lead と message）を、20の紋章 x 13の音から組み立てる（`StageMayaCopy.build(kin)`）。message は大事な順（紋章の文A → 音の文 → 紋章の文B）に並べてある。
- `StageShareCard.fitMessage`（stage-sharecard.js）: 共有画像で本文が行数に収まらないとき、後ろの文から外して「。」までの文だけを出す（途中で切らない。1文目すら収まらないときだけ最終行を「…」にする）。
