STATUS: STAGE3_DONE

# Stage Edition 引き継ぎ（演出つきマヤ暦KIN診断）

最終更新: 2026-12-10 / ブランチ: `claude/stage-edition`（全3段階ローカル commit 済み・push は未実施）

## 1. 今の状態（全3段階完了・朝確認OK）
- **1段階目**: `stage.html` で 生年月日 → 演出（2026-12-12 時点の現行は **3テーマ**＝星巡りの刻・星灯りタロット・ポップガチャ。どれも約7秒の3幕で、タップ待機あり＝第13・14節。和モダン・確変フィーバーは削除＝第15節。最初は3〜5秒の4テーマだった）→ 結果カード。音は Web Audio で合成。
- **2段階目**: URLパラメータ制御、`embed-builder.html`（HP・公式LINE埋め込みコード自動生成）、テーマ別SNS結果カード画像（1080×1920 PNG）、スマホレスポンシブ。
- **3段階目（最終仕上げ）**:
  1. 別サブエージェントによる敵対的コードレビューを実施し、Critical 1件・High 2件・Medium 3件（CI依存ファイル漏れ、生Bidi制御文字、iPhone SEでのfeverはみ出し、Web Audio resume例外、モーダル閉じ忘れ、themeIds引き継ぎ）をすべて修正。
  2. 占い師納品用の買い切り配布ZIP（`dist/maya-kin-stage-edition-v1.0.zip`）および生成スクリプト（`scripts/build-stage-zip.mjs`）を完成。
  3. 販売・告知用テキスト一式（`docs/LAUNCH_KIT_stage.md`：note有料記事案・ココナラ出品案・SNS告知5本）を作成。
- **テスト結果**: `npm test`（`tests/*.test.js` 160件 ＋ `scripts/test-system.js` ＋ `scripts/test-ui.js`）全パス。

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
| `theme` | `chrono` `tarot` `pop`（`wamodern` `fever` は削除済み＝指定しても無視されて chrono） | 初期テーマ。登録済み id 以外は無視。URL 指定のテーマは localStorage に保存しない（お客さんの好みを上書きしない） |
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
| `js/stage/stage-sharecard-themes.js` | 361 | シェア画像のテーマ（タロット。和モダン・確変は削除済み。背景・枠・飾り・配色・フォント）。`StageShareThemes.get / ids / util / register` |
| `js/stage/stage-sharecard-pop.js` | 181 | シェア画像のポップガチャ（スタジオ・インディゴ枠・カプセル・シール）。themes.js のあとに読み込み、`register` で自分を足す |
| `js/stage/stage-sharecard.js` | 272 | シェア画像の共通レイアウト。`StageShareCard.draw(ctx, result, {themeId, brand}) / render / toBlob / wrapText` |
| `js/stage/stage-share-ui.js` | 152 | 画像のプレビュー・保存（`<a download>`）・シェア（Web Share API、使える端末だけ）・長押し保存の案内のモーダル |
| `css/stage/embed.css` | 81 | 屋号・誘導ボタン・embed 表示・320〜374px の調整 |
| `css/stage/share.css` | 61 | シェアモーダル（iframe 内ではボタンの近くに出す） |
| `embed-builder.html` + `js/builder/embed-builder.js` + `js/builder/builder-copy.js` + `css/builder.css` | 177 / 281 / 40 / 165 | 占い師向けの埋め込みコード生成ツール（`noindex`） |
| `tests/stage-embed.test.js` | 287 | 安全化・コード生成・偽 DOM での表示・builder の静的検査 |
| `tests/stage-sharecard.test.js` | 447 | 3テーマ × 260 KIN で描画、はみ出しなし、生年月日なし、モーダルの動き |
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
node --test "tests/*.test.js"              # Stage だけ（160件）
```
画面は `python -m http.server` で配信して `http://127.0.0.1:8000/stage.html` と `http://127.0.0.1:8000/embed-builder.html`。
例: `stage.html?theme=pop&lockTheme=1&brand=星読みサロン&ctaText=LINEで予約する&ctaUrl=https://lin.ee/xxxx`
（`file://` でも開けるが、builder の「見本の結果で確認」と高さ自動調整は http(s) のときだけ動く）

## 9. 星灯りタロットの3D演出（Three.js）

- 構成: `js/stage/themes/tarot.js`（指揮・CSS 版へのフォールバック）／`js/stage/themes/tarot-3d.js`（Three.js の場面・動き・後始末）／`js/stage/themes/tarot-3d-face.js`（表面の絵・光の粒・光沢の筋・画像読み込み）／`js/stage/themes/tarot-3d-hold.js`（演出後の「タップして鑑定結果を見る」待ち。読み込み順は face → hold → 3d → tarot）／`js/stage/assets/tarot-textures.js`（カード画像の Data URI。file:// でも読める）／`js/vendor/three.min.js`（three@0.159.0・MIT。先頭の非推奨警告1文だけ削除。詳細は `js/vendor/THREE_README.txt`）。
- （旧 v1。**2026-12-12 から約7秒の3幕＝第14節**）流れ（総 4600ms。performance.now 基準）: 降臨 0–1.2s → 溜め 1.2–2.1s → 反転 2.1–3.1s（金の光の粒は 2.4s）→ 余韻 3.1–4.6s（光沢の筋は 3.55s〜）。光輪・白いドーナツ状の光は廃止し、金の塵と、反転時のやわらかい金の残光だけにした。4.6s のあとは「待ち」（下記）。`onPhase` で descend / gather / flip / linger / shimmer を通知し、音と字幕は tarot.js が鳴らす。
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
  - 時計のずれ（M2）: controller のタイマーは `playTheme` の先頭から、3D の 4600ms は `isSupported()` の確認・準備のあとから数える。そのため待機するテーマだけ打ち切りの上限を `planned + 1200ms`（最大 6000ms。2026-12-12 から 8500ms＝第13・14節）にした（`HOLD_SLACK` / `HOLD_LIMIT_MAX`）。待機に入らないテーマ・低モーションは従来どおり `planned + 300ms`（4.9 秒）。待機に入れないほど遅い端末でも 5.8 秒で結果へ進み、固まらない。
  - 失敗の扱い: `StageTarotHold.create` が例外を出したら 3D 版は `finish()` して結果へ進む。**待機中に WebGL の文脈が失われたときも、CSS 版へ戻らず結果へ進む（仕様。L4）**。長い待機（30 秒超）は描画を 4 フレームに 1 回へ間引く（勝手には進めない）。
  - 傾きは最大約 5〜6° でポインタに追従、金の光沢も追従。reduced-motion は待たない（900ms の「診断中…」→ 結果のまま）。他のテーマは `holdsForTap` を持たず影響なし。
  - レイアウト確認済み: 390x844・320x568・embed（`.play-area` 440px）で、待機ボタンはカードと重ならない（ボタンは演出エリアの下端 1%）。focus-visible は 2px の明るい枠＋光。
- 見た目（タロット限定）: すべて `body[data-theme="tarot"]` の下。二重罫のパネル、下線だけの入力、角 2px のボタン、文字と下線だけのチップ、`.rc-rank { display:none }`（SR は出さない）。`css/stage/theme-tarot.css` のみ。
- 加算合成の注意: 透明な WebGL canvas に加算合成すると alpha が a の2乗になり、8bit で 0 に落ちて薄い所が四角・楕円に「切れて」見える。広く薄い残光（glow）は通常合成にしてある。加算合成は小さな塵・火花・光沢の筋だけに使う。
- テスト: `tests/stage-hold.test.js`（待機の部品・CSS 版・controller・静的検査）／`tests/stage-tarot-flow.test.js`（実の controller + tarot.js + 3D + hold を通しで動かす。低速端末の時計のずれ・スキップ・Escape・部品の例外）／`tests/helpers/tarot-world.js`（偽の THREE・DOM・時計。`makeApp` で通し用の世界も作る）／`tests/stage-tarot3d-play.test.js`／`tests/stage-tarot3d.test.js`（登録・素材・ZIP・CSS 版の時間配分）／`tests/stage-tarot3d-play.test.js`（偽の THREE・DOM・時計で play() を動かし、abort 各所の後始末・安全タイマー・phase 通知を確認）。

## 10. 鑑定文と共有画像の本文（補足）

- `js/stage/stage-maya-copy.js`: 鑑定文（lead と message）を、20の紋章 x 13の音から組み立てる（`StageMayaCopy.build(kin)`）。message は大事な順（紋章の文A → 音の文 → 紋章の文B）に並べてある。
- `StageShareCard.fitMessage`（stage-sharecard.js）: 共有画像で本文が行数に収まらないとき、後ろの文から外して「。」までの文だけを出す（途中で切らない。1文目すら収まらないときだけ最終行を「…」にする）。

## 11. ポップガチャの3D演出（Three.js・2026-12-10）

星灯りタロット（第9節）と同じ作りで、ポップガチャを「ツヤツヤの立体カプセル × おもちゃ撮影スタジオ」にした。仕様の原本は `C:\Users\田代\.gemini\antigravity\brain\32d911ad-b19b-4e7e-81d2-471ebc7be7b1\CLAUDE_HANDOFF_pop_threejs.md`（第2節・第4節）。入力画面・結果画面・背景の見た目は `css/stage/theme-pop.css`（別の担当が作り替え）、演出まわりの CSS は `css/stage/theme-pop-play.css`。

- 構成: `js/stage/themes/pop.js`（指揮・CSS 版へのフォールバック・待機）／`pop-3d.js`（Three.js の場面・動き・後始末）／`pop-3d-medal.js`（メダルの文字入りテクスチャ・色の整え方・部品づくり＝カプセル・メダル・紙吹雪と星・環境マップ・影）／`js/stage/assets/pop-textures.js`（メダル枠 512x512 とスタジオ背景 1280x720 の Data URI。自動生成なので手で編集しない）。待機の部品は星灯りタロットの `tarot-3d-hold.js`（`StageTarotHold`）を使い回す。読み込み順は three → pop-textures（defer）→ tarot 一式 → pop-3d-medal → pop-3d → pop。
- （旧 v1。**2026-12-12 から約7秒の3幕＝第14節**）流れ（総 4200ms。performance.now 基準）: 0–0.85s 斜めに回って落下し床で2回弾む（影が連動。0.4s の着地で pon）→ 0.85–2.1s ガタガタ揺れる（段の変わり目で一瞬止まる。後半は速く小刻み。shake+picopico を 0.85 / 1.3 / 1.75s。合わせ目から金の光、カメラが少し寄る）→ 2.1–2.9s 上下の殻が弾け飛びメダルが裏から1.5回転して表が正面へ（pon、2.35s に fanfare。紙吹雪と立体の星）→ 2.9–4.2s 余韻（2.9s で「ゲットしたよ！」、3.45s に光沢の筋が1回走って字幕を消す）→ 待機。`onPhase` は drop / land / shake / shake2 / shake3 / open / prize / linger / shimmer。フレームが飛んだときは全部通知し、音は最後の1つだけ（タロットと同じ）。
- 見た目: カプセルの上半分は半透明クリア（内側と外側の2枚。うっすら紋章色に染める）、下半分はキャンディ樹脂（MeshPhysicalMaterial。clearcoat）、合わせ目に白いリム。色は `StagePopMedal.candyColor(result.accent)`: 赤→コーラルレッド #ff4558、青→スカイブルー #1ea7f2、黄→サンフラワーイエロー #ffbb1c、それ以外の色→彩度を上げた同じ色相、彩度が低い（白・灰・不正な値）→パールホワイト #ebe5f5（ごく淡いラベンダー。クリーム背景に溶けないよう iridescence 0.85 と陰影も足す）＋金のリム。合わせ目のリムは球よりほんの少し大きいだけ（半径 0.985R・太さ 0.032）。メダルは側面と縁がサテンゴールド（#e5b94c, metalness .75, roughness .28）、表は 1024x1024 の CanvasTexture（面の地色はクリーム #fff6dc）（`StagePopTextures.medal` の上に バッジ・名前・音を丸ゴシック `Zen Maru Gothic` の濃いインディゴ #2b2e4a で。名前は円に収まるよう縮小・2行）、裏はサテンゴールドの星。床の接地影は放射グラデーションで、高さに応じて大きさ・濃さが変わる。紙吹雪（72片。スマホは44）と立体の星（16個。スマホは10個）は InstancedMesh。
- 禁止にしたもの: ワイヤーフレームの輪、白い輪っか、端で切れる衝撃波。光（合わせ目・背後・開封の閃光）はすべて通常合成の放射グラデーション（加算合成は使わない。第9節の注意と同じ）で、背後の光は見えている範囲の94%以内に収める。
- 質感の注意: メダルの表と裏は環境マップを切り、ACES のトーンマップも通さない（`toneMapped: false`。通すとクリームが灰色に寄るため）。ライトが強い（面の明るさが 1.5 倍前後）ので、色 0xb8b8b8＋emissive 0.16 で下げて、描画結果が約 #eee5d0（右側の明るい所は #fffbe0）のはっきりしたクリームになるよう合わせた。文字は濃いインディゴのまま読める。環境マップは明るい擬似スタジオ（暗めの球に白いソフトボックス）で、ガチャ玉とメダルの縁のツヤに使う。
- 待機: `holdsForTap: true`。controller は低モーション設定でないときだけ `ctx.holdBegin` を渡し、4.2秒に `holdBegin()` が呼ばれる（打ち切りは planned+1200ms まで）。`StageTarotHold.create` に任意の `label` と `btnClass` を足した（省略時はタロットの文言・クラスのまま）。ポップは「タップして結果をみる」・`pp-hold-btn`（白地＋インディゴ2px縁＋下に厚みの影。:active で沈む）。メダルは浮遊し、ポインターに合わせて最大約 17° 傾き、金の光と光沢の筋が追従する。タップ・クリック・Enter・Space で 0.45 秒フェード、スキップ・Escape は即結果。30秒を超えたら描画を4フレームに1回へ間引く。待機に入ったあとの失敗（文脈喪失・部品の例外）は CSS 版へ戻らず結果へ進む。最初のフレームを描く前に安全タイマー（4.23秒）が来たときは、空の待機にせず結果へ進む。ボタンの浮遊は transform（`.is-abs` の translateX(-50%) を保つ別キーフレーム）、フォーカスの輪はインディゴ #2b2e4a。低モーションでは従来どおり 900ms の「診断中…」→結果（3D も待機も無し）。
- 使えない・失敗したとき: THREE・`StagePopTextures`・WebGL が無ければ最初から CSS 版（落下→揺れ→開封→景品カード。`css/stage/theme-pop-play.css` の `.pp-*`。待機は景品カードが浮遊して同じボタン）。3D の途中の失敗は `console.warn('[stage] pop 3D failed…')` のうえ、残り時間に収めた CSS 版へ。後始末は終了・abort・例外のどれでも1回だけ（rAF 停止、リスナー解除、Geometry/Material/Texture/InstancedMesh の dispose、renderer.dispose → forceContextLoss、canvas 除去）。
- 画面への収まり: canvas は画面（viewport）いっぱいに広げ、演出エリアとの位置のずれは `left/top` とカメラの `setViewOffset` で合わせる（`layout()`。resize・orientationchange・scroll で再計算）。落下・殻・紙吹雪が演出エリアの上端で切れない。画素数は約 250 万までで、超える画面は DPR を下げる。落下の開始位置と光の大きさは、画面の上端・端までの近さから決める。カメラは「メダルが幅 2.8、高さ 3.5 の範囲に収まる」距離（`NEED_W` / `NEED_H`）で、細い画面は幅、横長は高さで決まる。見る点を少し下げて絵を上へ寄せ、下に待機ボタンの場所をあけた。390x844・320x568 で、再生中に body.scrollHeight == clientHeight を確認。1024x768 でも、はみ出す物なしを目で確認。
- 配布ZIP: `scripts/build-stage-zip.mjs` は `css/stage`・`js/stage`・`js/vendor` を丸ごと入れるので、変更不要（テストで確認済み）。embed-builder.html は `pop.js` をテーマ一覧のためだけに読む（3D の部品は読まない。意図どおり）。
- 確認の方法: `python -m http.server` で出して stage.html を開き、テーマ「ポップガチャ」で再生（サーバーを使えないときは、stage.html を複製して仮想時計の差し替えと再生の呼び出しを足した確認用 HTML を作り、iframe に入れて Chrome headless（`--use-angle=swiftshader --enable-unsafe-swiftshader --allow-file-access-from-files --virtual-time-budget`）で撮れる。headless は幅 500 未満の窓を作れないので、iframe で画面サイズを再現する）。THREE を消す（`delete window.THREE`）と CSS 版で最後まで動く。コマ撮り確認には、`performance.now`・`setTimeout`・`requestAnimationFrame` を仮想時計に差し替え、16.67ms ずつ進める方法が使える（再生はすべて performance.now 基準のため）。
- テスト: `tests/stage-pop3d.test.js`（登録・色・字の当てはめ・落下・CSS 版・静的検査）／`tests/stage-pop3d-play.test.js`（偽の THREE で play() を動かし、abort 各所の後始末・安全タイマー・phase 通知・待機・傾き・間引き）／`tests/stage-pop-flow.test.js`（実の controller + pop.js で通し・低速端末・スキップ・低モーション）／`tests/stage-pop3d-robust.test.js`（three.min.js に使う API があるか・layout の再計算経路・画素数の上限・描く前の安全タイマー・準備中や描画中の文脈喪失 → CSS 版 → 待機 → 結果）／`tests/helpers/pop-world.js`（tarot-world.js の偽の THREE・時計を使い回し、足りない部品を足す。作った Geometry/Material/Texture を全部記録して dispose 漏れを調べる）。

- 仕上げ v2（2026-12-10。ネタバレ防止・シェアモーダル・画面5点）:
  - ネタバレ防止: 開封前のメダルは裏（星の面。`rotation.y = π`、`x = 0.18`）で、高さ `INNER_Y = 0.18`（玉の下半分に半分ほど収まる）。表の面（`StagePopMedal.buildMedal` が返す `front`）は開封まで `visible = false`（玉が落下・揺れでどう回っても、文字は殻越しにも見えない。計算でも表の法線は常にカメラの反対側）。開封で裏（π）から `2τ`（4π）へ 1.5 回転して表が正面に止まる。`rotation.x` も 0.18 から続けて、k=0 で姿勢が飛ばない。待機中のポインター追従・ツヤは従来どおり。
  - シェアモーダル: 開いた直後のフォーカスは `.share-panel`（`tabindex="-1"`・outline なし）で、`role="dialog"`・`aria-modal`・`aria-labelledby` もこの panel に付ける（overlay は背景だけ。dialog が二重にならない）。Tab は最初のボタン、Shift+Tab は最後のボタンへ（panel は最初のボタンの手前にあるので、トラップは panel を特別扱い）。Esc・フォーカスの復帰は従来どおり。ポップは `.share-actions` に row-gap 18 / column-gap 12 / margin-bottom 6、保存・シェアは `0 5px 0` の単色影、閉じるは `0 4px 0`。
  - 画面5点（base.css）: 月・日セレクトは `white-space: nowrap; overflow: hidden; text-overflow: ellipsis`（420px 以下は 1.15fr 1fr 1fr・16px・矢印を右へ詰める。359px 以下は従来の 2 列）／音・スキップは入力・結果画面（`body:not([data-screen="play"])`）で `absolute`、演出中だけ `fixed`（`data-screen` は controller の `setScreen` が付ける）／`.rc-message` は左揃え／待機に入る（`holdBegin`）とスキップは `disabled`（`.ctl-skip:disabled` が透明・操作不可）。次の再生は `setScreen('play')` で元に戻る。Escape・abort は待機中も効く／420px 以下のテーマチップは 2×2（奇数なら最後は中央）。
  - テスト: `tests/stage-share-focus.test.js`（初期フォーカス・Tab の循環）／`tests/stage-polish-css.test.js`（画面5点の CSS）／`tests/stage-pop3d-play.test.js` の n)（開封前の姿勢・飛ばない・表で止まる）／`tests/stage-hold.test.js` の h8・h8b（スキップの隠れ方と復帰）。
  - レビュー後の直し: 共有画像のポップは、themes.js より先に読まれても `StageShareThemesPending` 経由で登録される（`get('pop')` が未登録でタロットに戻るときは console.warn を1回）。ポップの `zone.bottom` は 1620（最後のブロックの下端 ≤ zone.bottom+8、フッターの点の上端まで 30px 以上。`StageShareCard.draw` が `{ bottom, zoneBottom, msgLines, fits }` を返す）。タロットのチップは 420px 以下の 2×2 でも下線が文字幅（`justify-self: center`）。`holdBegin` は abort 済みなら何もしない。`tests/helpers/hold-world.js`（偽の DOM・時計・controller の世界。stage-hold と stage-hold-skip が使う）、`tests/stage-sharecard-order.test.js`（読み込み順・警告）、`tests/stage-hold-skip.test.js`（h10）を追加。

## 12. タロット・ポップはレア度を出さない（2026-12-10）
- 鑑定に優劣を付けないため、星灯りタロットとポップガチャは R / SR / SSR / UR を出さない。結果画面は `.rc-rank { display:none }`＋`.rc-top { justify-content:center }`（KIN バッジが中央）。共有画像も KIN バッジだけを中央に描く（`stage-sharecard-themes.js` の tarot、`stage-sharecard-pop.js`）。
- 黒KIN・絶対拡張KIN などのタグ（`.rc-tags` / `paintTag`）はそのまま。タグ欄の aria-label は「特別なKINの印」。
- 和モダン・確変はレア度を出す（変えていない）。（和モダン・確変は削除済み＝第15節。レア度の計算は残している）データ契約の `result.rarity` もそのまま。
- テスト: `tests/stage-sharecard.test.js` の a)（tarot/pop はレア度を描かない、他は描く）と n)、`tests/stage-polish-css.test.js` の p6)。

## 13. 星巡りの刻（chrono）＝5つ目で初期表示の主役テーマ（2026-12-10）
- 仕様の原本: `C:\Users\田代\.gemini\antigravity\brain\2b1613cf-dfd7-49a0-83a2-c3c5f2bcce83\CLAUDE_HANDOFF_chrono_threejs.md`。id `chrono`・表示名「星巡りの刻」・短縮「星巡り」・themeColor #070a18・4500ms・`holdsForTap: true`。レア度は最初から出さない（第12節と同じ）。
- 初期テーマ: `stage-controller.js` の `DEFAULT_THEME = 'chrono'`、`stage-params.js` の `DEFAULT_THEME_IDS` 先頭、`stage-sharecard-themes.js` の IDS 先頭、`stage.html` の `body[data-theme="chrono"]`・meta・`.bg-chrono`。テーマのチップは登録順なので、`chrono.js` を `tarot.js` より先に読む。保存済みのテーマ（localStorage）や URL の theme があればそちらが優先。`stage-embed.js` の不正なテーマの戻り先は一覧の先頭。
- 構成: `js/stage/themes/chrono.js`（登録・年号カウンター・字幕・音・CSS 版）／`chrono-3d.js`（場面・タイムライン・待機・後始末）／`chrono-3d-parts.js`（真鍮リング3本・光の粒・メダリオン・星空・環境マップ）／`chrono-3d-face.js`（メダリオン表面の文字。**stage.html に無いと isSupported が false になり、いつも CSS 版になる**）／`js/stage/assets/chrono-textures.js`（`scripts/build-chrono-textures.py` で自動生成。メダリオン 512px は真鍮の円の外縁で切り抜き、背景 1280x720。CSS 変数 `--chrono-bg-cosmos`）。画面の CSS は `theme-chrono.css`、演出の CSS は `theme-chrono-play.css`。共有画像は `stage-sharecard-chrono.js`（外部画像なし。`StageShareThemesPending` で登録）。
- 流れ: 0–1.8s 3本のリングが別々の角度で逆回転しながら加速、年号カウンター（`.ch3d-clock`）が今日→生年月日へ巻き戻る（controller が `ctx.input = {year, month, day}` を渡す。無いときは年だけ巻き戻して KIN 番号）→ 1.8–3.0s 減速して正面へ揃う → 3.0s 重なり、メダリオンが初めて見える（それまで `visible = false`。CSS 版も 3.0s の合図まで出さない）→ 3.6–4.5s 光沢、年号が消える → 待機「タップして鑑定結果を見る」（`StageTarotHold`、`ch-hold-btn`）。音は既存＋`rewind`・`unison`（stage-sounds.js に追加）。`ctx.now` で今日を差し替えられる（テスト用）。
- チップ: base.css で6列グリッド・1つ2列。5つなら上3つ＋下2つ、4つなら2×2。
- テスト: `tests/stage-chrono3d.test.js`・`stage-chrono-flow.test.js`・`stage-chrono-face.test.js`・`stage-chrono-ui.test.js`、`tests/helpers/chrono-world.js`、`stage-hold.test.js` の h13。
- 未確認: 実機（GPU の WebGL）での重さと光の見え方。確認は Chrome headless のソフトウェア描画だけ。
- **v2（2026-12-12）: 約7秒の3幕に作り直し**（幸太朗さんの「もう少し長く、演出で楽しませたい」へ、プロの演出の考え方＝長くするより山を作る・見せ場の前に溜め・カメラを動かす・字幕は「あなた」が主語・見せ場は1つ、で決めた）。duration 7000。
  - 0–2.0 第1幕 年: 斜め上の引きから、星空が後ろへ流れ年号が巻き戻る。字幕「1990年12月31日。あなたが生まれた夜へ」。2.0 で外輪がカチッと止まる → 2.0–3.4 第2幕 紋章: 中輪の20の目印（赤白青黄のくり返し）をルーレットが走り、あなたの紋章で止まって灯る（色だけ。名前は出さない）→ 3.4–4.6 第3幕 音: 内輪の13の目盛りが1つずつ灯り、あなたの音の数で止まる → 4.6–4.85 正面へ回り込んで寄る → 4.85–5.2 溜め（回転・光・音・カメラすべて静止）→ 5.2 メダリオン出現（ここで初めて名前）→ 6.0–7.0 余韻 → 待機。
  - 紋章 = ((KIN-1) % 20) + 1、音 = ((KIN-1) % 13) + 1 を result.key から求める（契約は変えない）。
  - 新ファイル: `chrono-3d-marks.js`（20の目印・13の目盛り・紋章と音の計算）、`chrono-3d-motion.js`（3幕の姿勢・星空・溜め・カメラ・揺れの純粋関数）。stage.html では parts の直後。音は `rewind`・`click`・`spin`・`count`・`unison`（stage-sounds.js）。CSS 版は外輪→中輪→内輪の順に止まる簡易版（目印・目盛りは省略）。
  - 契約の `MAX_DURATION` は 10000（5000 から。別の所で入っていた変更を、この版で一緒にコミット）。controller の `HOLD_LIMIT_MAX` は 6000→8500（chrono は 7000+1200 まで待機に入れる。タロット・ポップの打ち切り時刻は planned+1200 のままで変わらない）。他の4テーマの演出時間は変えていない（tests/stage.test.js の e で固定。タロット・ポップは第14節で 7000 に）。
  - テスト: `tests/stage-chrono-acts.test.js` を追加。
  - Chrome headless の仮想時計で撮ると、待機ボタンはフェードインの途中で写り見えないことがある（CSS アニメは別の時計のため）。ボタン自体は出ている。

## 14. タロット・ポップも約7秒の3幕に（2026-12-12）
- 幸太朗さんの「タロットとガチャも同じように演出を長くしたい。演出家・プロデューサーの指示をもらって」へ、第13節 v2 と同じ考え方（山を作る・見せ場の前に溜め・カメラを動かす・字幕は「あなた」・見せ場は1つ）で作り直した。duration はどちらも 7000、`holdsForTap: true`。和モダン・フィーバーは変えていない（tests/stage.test.js の e。7秒にしてよいのは待機するテーマだけ＝待機しないテーマは controller が5秒で打ち切る）。
- **星灯りタロット（味＝静かな儀式）**: 0–2.2 切る（裏向き5枚が扇形に浮かびゆっくり入れ替わる。字幕「あなたの一枚を、星が選んでいます」。音 riffle）→ 2.2 選ぶ（真ん中の1枚が前へ・金の縁が灯る・飾りの4枚は闇へ沈んで 3.0 までに消える。ベル。字幕「あなたの一枚が、決まりました」）→ 3.0–4.6 満ちる（金粉が渦を巻いて吸い込まれ、裏の模様が下から灯る。harprise。字幕「あなたの星が、満ちていきます」）→ 4.6–4.95 溜め（全停止・無音・字幕なし）→ 4.95 めくる（ここで初めて表。bellchord）→ 6.0–7.0 余韻 → 待機。
  - 新ファイル: `tarot-3d-motion.js`（時刻表と姿勢・カメラの純粋関数）、`tarot-3d-deck.js`（飾りの4枚・光の板・金の縁。ジオメトリは主役と共用、表面は持たない）、`tarot-3d-dust.js`（金粉・火花・残光）。読み込み順 face → hold → motion → deck → dust → 3d → tarot。
  - CSS 版も3幕（飾りの4枚は裏面だけで aria-hidden、表はめくるまで aria-hidden）。
- **ポップガチャ（味＝おもちゃ屋の楽しさと間の笑い。溜めは無音ではなくフェイント）**: 0–1.0 回す（暗い中ハンドル音 crank ×2 → 0.7 gachan でスポットライト、奥で色とりどりの小さな玉7個が転がる）→ 1.0 落ちる（3回弾む。奥の玉は 2.0 までに沈んで消える）→ 2.0–4.0 揺れ3段（段ごとに強く速く、合わせ目の光が強まり、カメラが寄る）→ 4.0–4.5 フェイント（全停止・無音・字幕「…あれ？」）→ 4.5 コトッ（koto）→ 4.7 ふくらむ（縦 1.14 倍・swell）→ 4.95 開封（ここで初めて表。pon → 5.1 fanfare）→ 5.7–7.0 余韻 → 待機。
  - 新ファイル: `pop-3d-motion.js`（時刻表・玉の姿勢・光・カメラの純粋関数）、`pop-3d-crowd.js`（奥の玉。上下2つの InstancedMesh、結果の文字は持たない）。読み込み順 medal → motion → crowd → 3d → pop。
  - 合わせ目の光の色は玉の色を暖かい白へ 55% 寄せた色（玉と同じ色だと見えないため）。レア度は匂わせない。
  - CSS 版も同じ順の簡易版（奥の玉と暗い膜は省略）。
- 音（stage-sounds.js に追加）: タロット riffle・harprise・bellchord、ポップ crank・gachan・koto・swell（pon に音量の引数）。フレームが飛んでも見せ場の音（タロットの選ぶベル・めくる和音、ポップの gachan・開封の pon・fanfare）は必ず鳴る。ほかは最後の1つだけ。
- テスト: `tests/stage-tarot-acts.test.js`・`tests/stage-pop-acts.test.js` を追加。敵対レビュー（重大なし）の指摘＝細い画面でめくる瞬間にカードの角が切れる計算・ポップの音の長さと停止の場面テスト・タロットの安全タイマー・開封前のメダルの表の隠し・遅れた音が溜めに食い込む件、を直した。
  - 直した値: めくりの outBack 1.8→1.4・rz 最大 0.22→0.14・めくる瞬間から 5.25 にかけてカメラを 0.96→1.0 へ少し引く（細い画面で角の最大が半幅の 1.06 倍→0.94 倍）。gather が予定より 100ms 以上遅れたら harprise を鳴らさない（溜めに食い込むため）。ポップの swell は開封までに終わる長さ（0.25s）。タロットの安全タイマーは1枚も描いていなければ待機に入らない（ポップと同じ `drawn`）。ポップは最初のフレームを描くまで resize で描かない。
- 未確認: 実機（GPU）での重さ・金粉や光の見え方・音の聞こえ方。確認は Chrome headless のソフトウェア描画だけ。

## 15. 和モダン・確変フィーバーを削除（2026-12-12）
幸太朗さんの判断「和モダンと確変は使わない」で、2テーマを完全に取り除いた。残るのは星巡りの刻（chrono・初期表示）・星灯りタロット（tarot）・ポップガチャ（pop）の3つ。
- 消したファイル（`git rm`。git の記録から戻せる）: `js/stage/themes/wamodern.js`・`fever.js`、`css/stage/theme-wamodern.css`・`theme-fever.css`。
- 参照を外した所: `stage.html`（link・script・背景の div）、`embed-builder.html`（script）、`stage-params.js`（`DEFAULT_THEME_IDS` は `['chrono','tarot','pop']`）、`stage-sharecard-themes.js`（IDS と、和モダン・確変のシェア画像の描き分け）、`stage-sounds.js`（和モダン用 suzu・hyoshigi・ton と、フィーバー用 beep・sweep・chord・kira。ほかのテーマからは使われていないことを確認して削除）、`base.css`（背景の切替と、5つ並べ用のチップ規則）、`scripts/build-stage-zip.mjs`（説明文は「3つ」）。
- チップの並び: 6列グリッドで1つが2列ぶんなので、3つなら1段に3つ（PC・スマホとも）。1つ・2つのときの中央寄せと、4つのとき 2×2 の規則は残した。
- 古い指定の扱い: URL の `theme=wamodern`／`theme=fever`、埋め込みの設定、localStorage に残った古いテーマは、エラーにせず一覧の先頭（chrono）へ戻る（`stage-params.js` が登録外の id を無視、`stage-embed.js` が先頭を使う、`stage-controller.js` が保存済みの無効な id を捨てて chrono にし、保存も直す）。シェア画像の `themeId` が古い id でも tarot の絵になる（従来の「未知は tarot」）。テストで固定済み（stage-embed の p3b、stage-chrono-flow の r2b、stage-sharecard の f）。
- 残した仕組み（将来のため）: レア度（`result.rarity`・R/SR/SSR/UR。adapter・契約・結果カードのタグ欄・シェア画像で使用中。`.rc-rank` は3テーマとも非表示）、結果ごとに演出時間を変える `durationFor`（今はどのテーマも使わない。試験は偽のテーマで確認）、待機しないテーマを5秒（`NON_HOLD_MAX`）で打ち切る仕組み（試験は `tests/helpers/hold-world.js` の偽テーマ `plain`）。
- 古い記述: 第9〜14節ほかに残る和モダン・確変・「5テーマ」の言及は当時の記録（削除済み）。`docs/REVIEW_stage1.md` も当時のまま。`docs/LAUNCH_KIT_stage.md`（販売用の文面）は「4テーマ」のまま更新していない（星巡りの刻が入っていない古い版）。


## 16. 結果ページの演出（2026-12-12）
結果ページが「ぱっと静止画で出る」唐突さを減らすための追加。演出の主役が結果ページの上に残り、文字が順に現れ、背景がゆるく動く。結果カードの中身・シェア画像・計算には触れていない。

- 新しいファイル: `js/stage/stage-result-fx.js`（司令: capture / enter / leave）、`stage-result-hero.js`（主役の2D描画）、`stage-result-ambient.js`（背景の軽い2D canvas）、`css/stage/result-fx.css`。`stage.html` で css は embed.css のあと、js は stage-ui.js のあと・controller の前に読む。`embed-builder.html` は演出を再生しないので変更なし。配布ZIPは `css/stage`・`js/stage` を丸ごと入れるので自動で入る。
- controller の接点は `fxCall`（try/catch で包む）だけ。`run()` の終わりで `capture`（演出の終わりの主役の位置・大きさを測る）→ `renderResult` → `setScreen('result')` → `fitTitle` → `enter`。結果画面を離れる（もう一度・テーマ変更・次の再生）と `leave`。`playTheme` は中断されたか（スキップ）を返し、`enter` に `skipped` で渡す。部品が読み込まれていなくても、例外が出ても、結果は今までどおり出る。見出しへのフォーカス・スクロール上端も変えていない。
- つなぎ（主役）: chrono=メダリオン、tarot=カード、pop=メダル。3D演出が表面テクスチャに使う `drawFront`（`StageChronoFace` / `StageTarotFace` / `StagePopMedal`＋`candyColor`）をそのまま2D canvasに描く。演出の終わりの大きさ・位置（画面中央）から、上部の定位置へ FLIP（transform のみ、約0.76秒。待ち時間なし・透明から入らない＝結果ページが出た瞬間から完全に見える）。そのあと6.4秒周期のゆるい浮遊（呼吸）、ポインタ位置で最大7°/6°の傾き。`aria-hidden`。画像・フォントの読み込みを結果表示の前に待たない（フォントは最大250ms）。**先読み**: 待機に入った時（controller の `holdBegin`）に `StageResultFx.prepare` → `StageResultHero.prepare` が画像のデコードとフォントを済ませ、結果ページの `create` が同じテーマ・同じ結果のときだけ使う（違うもの・離れたあと・使われなかったものは捨てる。無い・失敗しても今までどおり結果ページで読む）。描けなければ主役は出さず、結果は通常表示（警告 `[stage] result hero unavailable`）。
- 順に現れる: バッジ→名前→音→一言→本文→キーワード（1つずつ）→タグ。間隔 約0.08秒、全体1.5秒以内、opacity＋translateY 10px のみ。文字は最初から DOM にある。名前に光の帯を1回（chrono/tarot=金、pop=白い艶）。下の詳細表・ボタンは `IntersectionObserver` で画面に入ると現れる（無ければ最初から全部見える。キーボードで届いたものも出る。observer が約3.5秒たっても一度も知らせない要素は、保険として全部出す＝透明のまま押せる状態で残さない）。
- 背景（30粒子以内。WebGLは使わない）: chrono=星がゆっくり流れ＋薄い真鍮の輪が回る、tarot=金の塵が降る、pop=紙吹雪が最初は多く、すぐ数枚まで減る。画面外・タブ非表示で止まる。同じ寸法の resize では canvas を作り直さない。結果ページに見えていた時間で約28秒いたら、2秒かけて淡く消えて描画（rAF）を止める。星巡りの輪（SVG rotate）も約28秒で止める（`body[data-rfx-quiet]`。タロットのカードの backdrop-filter が後ろの動きで再計算され続けないように）。カードの上には重ねない（z-index、文字の可読性優先）。
- 余韻の音（無音設定なら鳴らさない。動きを減らす設定でも鳴る＝音は動きではない。結果ページを離れても、鳴りかけの余韻（最大1.6秒）は止めない）: `rfxChrono` / `rfxTarot` / `rfxPop`（`stage-sounds.js` の末尾）。
- スキップ（Escape・スキップ）: 主役の飛行は省き、短い版（間隔 約0.06秒・全体0.4秒）で出す。`body[data-rfx-mode]` = full / short / still。
- `prefers-reduced-motion`: 主役は定位置に静止して表示、順に現れる・背景・observer・傾きのリスナーは無し。今までと同じく即表示。余韻の音は鳴る（無音設定でなければ。音は動きではない）。
- 後始末: 主役・背景・タイマー・rAF・observer・リスナー・canvas・DOM は `leave` で全部戻す（10回くり返して増えないことを試験）。埋め込みの高さ通知は `enter` の直後と、動きが終わる約1.9秒後にもう一度。
- 試験: `tests/stage-result-fx.test.js`（部品）、`tests/stage-result-flow.test.js`（controller 通し＋静的検査）、`tests/stage-result-fix.test.js`（先読み・保険・背景の負荷・CSS の静的検査など。レビュー指摘への対応）、`tests/helpers/result-world.js`（偽DOM・時計）。後始末・主役の描画・先読み・保険・背景の停止・読み込み途中の離脱・低モーションの傾きなどは、わざと壊して試験が落ちることを確認済み。
- 切れ目（2026-12-12 の見直し）: 待機の画面が消えるフェードを 450ms → 220ms に短縮（`StageTarotHold.LEAVE_MS`。3Dテーマ・CSS版とも共通。CSS 版の `.is-leave` の transition も .22s、待機ボタンのフェードは .2s に合わせた。3D の動きそのものは変えていない）。主役は結果ページが出た瞬間から opacity 1 で、演出の最後の位置・大きさに見えている（`rfxHeroIn`・動き出しの 0.1 秒待ちは廃止）。
- 埋め込み（iframe）: 主役の大きさは画面の高さに頼らない固定値（非タロット 176px・タロット 232px）。高さが親の指定で変わっても、主役の大きさが揺れ戻らない。タッチの `pointercancel`（スクロール開始）でも傾きを戻す。ポップの名前の光は、濃紺の字が白く飛ばないよう半透明の淡い金。
- 既知の点: 実機のGPU負荷・フレームレートは未確認（Chrome headless の swiftshader のみ）。3Dの主役と2Dの主役は見た目が少し違う（3Dは立体・光沢、2Dは正面の絵だけ）ので、切り替わりの一瞬に質感の差は残る。
