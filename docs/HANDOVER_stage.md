# Stage Edition 引き継ぎ（演出つきマヤ暦KIN診断）

最終更新: 2026-12-10 / ブランチ: `claude/stage-edition`（commit・push は未実施）

## 1. 今の状態（1段階目まで完了）
- `stage.html` を開くと、生年月日を入れて「診断スタート」→ 3〜5秒の演出 → 結果カード、までが動く。
- 演出は4テーマ（星灯りタロット / 和モダン金箔 / ポップガチャ / 激アツ確変）。ボタンのチップで即切替。
- 外部JS・画像・音声ファイルは使っていない（音は Web Audio で合成、フォントだけ Google Fonts）。
- 既存ファイル（index.html, kantei.html, js/*.js, data/*.js, css/*.css, scripts/*）は一切変更していない。
- テスト: `npm test`（= `tests/stage.test.js` 12件 + 既存 `scripts/test-system.js` + `scripts/test-ui.js`）。全パス。
- 未実施: URLパラメータ制御、SNSシェア画像、埋め込み（2段階目）。実機（iPhone/Android）での音と演出の確認。

## 2. ファイル構成と役割
| ファイル | 役割 |
|---|---|
| `stage.html` | 骨組みだけ。読み込み順: data → js/maya-calculator.js → stage 用 js |
| `js/stage/stage-contract.js` | **受け渡し形式**。`StageEngines`（アダプター登録）、`StageThemes`（テーマ登録）、`validateStageResult` |
| `js/stage/adapter-maya.js` | マヤ暦アダプター。既存の `calculateKin` / `KIN_DESCRIPTIONS` / `KIN_QUOTES_260` / `isGapKin` を呼ぶだけ。**ここだけが計算側に触る** |
| `js/stage/stage-audio.js` | AudioContext の生成・ミュート・`play(name)`・`stopAll()`（スキップ時に80msでフェード） |
| `js/stage/stage-sounds.js` | 効果音のレシピ（harp, bell, suzu, hyoshigi, ton, pon, fanfare, beep, sweep, chord, kira など） |
| `js/stage/stage-effects.js` | 共通部品: `sleep` / `timeline`（AbortSignal対応）、粒子 `createParticleField`、`flash`、`fitSize` |
| `js/stage/themes/*.js` | テーマ4つ（tarot / wamodern / pop / fever）。各テーマは `play(ctx)` のみ担当 |
| `js/stage/stage-ui.js` | DOM 部品（フォーム、チップ、結果カードの描画）。結果は textContent だけで入れる |
| `js/stage/stage-controller.js` | 画面の流れ、スキップ、時間の上限、低モーション、`window.StageApp` |
| `css/stage/base.css` | 共通レイアウト（変数で色・フォントを受ける） |
| `css/stage/theme-*.css` | テーマ別の色・背景・結果カード・演出中の見た目 |
| `tests/stage.test.js` | `node --test "tests/*.test.js"` |
| `.github/workflows/ci.yml`, `package.json` | CI（Node 22 で `npm test`）。依存パッケージなし |

## 3. StageResult とアダプターの形（演出側はこれ以外を見ない）
```js
StageResult = {
  engine: 'maya', key: '114', badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音',
  lead: '惑星の白い魔法使い', message: '（一言メッセージ）', keywords: ['…'], accent: '#7f8c8d',
  rarity: { score: 0-3, rank: 'R'|'SR'|'SSR'|'UR', tags: [{ id: 'gap', label: '黒KIN' }] },
  details: [{ label: 'ウェイブスペル', value: '赤い蛇' }]
}
adapter = { id, label, validate(input) -> {ok, message}, compute(input) -> StageResult }
```
- `StageEngines.register(adapter)` / `.get(id)` / `.list()`。`validateStageResult(r)` は `{ ok, errors[] }` を返す。
- マヤのレア度: 黒KIN +1 / 絶対拡張KIN +1 / 音1 +1。実データの最高は SSR（5件: KIN 1, 114, 152, 209, 222）。UR は出ない（将来の別エンジン用）。
- マヤの入力: `{ year, month, day, leapYearAdjust }`（既定ON）。範囲 1910〜2065。不正日付は日本語メッセージを返す。
- **算命学を足すには**: `adapter-sanmei.js` を作って `StageEngines.register({...})` するだけ。`stage.html` に script を足し、`StageApp.run({ engine: 'sanmei', ... })` で呼ぶ。テーマ・コントローラーは変更不要（フォームの入力欄が違う場合は `stage-ui.js` の `readForm` を拡張）。

## 4. テーマの追加方法
1. `js/stage/themes/xxx.js` を作る。登録時に DOM を触らない。
```js
StageThemes.register({ id, label, shortLabel, description, themeColor, duration /* 最長ms(3000〜5000) */,
  durationFor(result) { /* 任意: 結果で時間が変わる場合 */ },
  async play(ctx) { /* ctx = { stageEl, result, audio, effects, fx, canvas, signal, reduced } */ } });
```
2. `play` は `effects.timeline(signal)` の `await tl.at(ms)` で進める（abort されると例外で抜ける。後始末はコントローラーが `stageEl` を空にして行う）。音は `ctx.audio.play('名前')`、粒子は `ctx.fx.burst / ambient`。
3. `css/stage/theme-xxx.css` に `body[data-theme="xxx"]` の変数（`--ink`, `--panel-bg`, `--card-bg` など。`theme-tarot.css` を見本に）と `.bg-xxx` を書く。`stage.html` に `<div class="bg bg-xxx">`、css、js を追加。
4. `tests/stage.test.js` の STAGE 配列と、テーマ一覧のテスト（4件固定の期待値）を更新する。
- 黄金ルール（コントローラーが保証）: 演出は `min(5000, 想定時間+300)` ms で強制終了 / スキップは AbortController / 実行中の再スタートは無視 / 低モーション時は演出を使わず約0.9秒。

## 5. 画面制御の入口 `window.StageApp`
`setTheme(id)` / `run(input)`（Promise。`{ok, message|result}`）/ `skip()` / `getThemes()` / `getState()`。テーマは localStorage（`stage.theme`）、ミュートは `stage.muted` に保存。生年月日は保存しない。

## 6. 2段階目への引き継ぎ（SNSシェア画像 + HP/LINE埋め込み）
- **URLパラメータ**: `?theme=tarot&kin=114` または `?y=1990&m=5&d=15`、`?autoplay=1`（読み込み後に自動で `StageApp.run`）、`?embed=1`（ヘッダー余白・フッターを消す）、`?engine=maya`。入口は `StageApp` を使えばよい（URL解析は新規 `js/stage/stage-params.js` に分けるのがおすすめ）。`?kin=` だけで開く場合は、アダプターに「KIN番号から StageResult を作る」関数を足す必要がある（今は日付入力のみ）。
- **iframe 埋め込み**: 高さ通知は `parent.postMessage({ type: 'stage:height', height: document.documentElement.scrollHeight }, '*')` を、画面切替（`setScreen`）と `resize` の後に送る。受け側の HP に貼る数行のスクリプトもドキュメント化する。`'*'` は避け、`?origin=` で許可ドメインを指定する形が安全。
- **LINE 内ブラウザ**: 自動再生は不可（`?autoplay=1` でもユーザーのタップが必要。診断スタートのタップで `StageAudio.unlock()` を呼ぶ現在の作りは維持）。LINE の iOS 版は Web Audio が止まる場合があるので、実機確認が必要。`viewport-fit=cover` と safe-area は対応済み。
- **シェア画像**: 既存 `js/share-card.js`（canvas でカード画像を作る）を再利用する案。`StageResult` を受け取って描くラッパーを作り、テーマごとの背景色・accent を渡す。画像には `StageResult` の文字だけを使う（生年月日は載せない）。fever の「レア度 + タグ」はシェア映えするので優先して画像化する。
- CSP や外部フォントの制限がある HP では Google Fonts が読めない。フォールバック指定（明朝・丸ゴシック・ゴシック）で崩れないことは確認済み。

## 7. 既知の制約・注意
- iPhone のマナーモード（消音スイッチ）では Web Audio が鳴らない。画面に「音あり」でも無音になる。
- Safari / LINE 内ブラウザの実機での音・演出は未確認（Chrome 系のブラウザと headless のスクリーンショットで確認）。
- `AudioContext` は「診断スタート」等のタップの中でしか作らない（ブラウザの自動再生制限）。タップ無しで外部から `StageApp.run` を呼ぶと、音は鳴らない。
- 結果の「白」の KIN は accent が灰色（`#7f8c8d`、既存データの色）。ポップテーマだけ彩度が低い色をラベンダーに置き換えている。
- CI（`.github/workflows/ci.yml`）は `scripts/` と `data/kin-quotes-260.js` などに依存するが、これらは今 git に未追跡。コミットしないと CI の既存テストは失敗する。
- `calculateKin` の `leapYearAdjust=true`（既定）は、うるう年の3月だけ +1 になる（例: 2000-03-01 → 213、OFF なら 212）。Stage 側は既存仕様のまま呼んでいる。仕様どおりかの確認が必要。
- 点滅への配慮: 全画面フラッシュは fever の昇格（560ms 間隔）だけで、1秒に3回を超えない。
- ファイルは1つ500行以内（テストで検査）。

## 8. 確認の手順
```
npm test                                   # 全部
node --test "tests/*.test.js"              # Stage だけ
```
画面は `python -m http.server` で配信して `http://127.0.0.1:8000/stage.html`、または `file://` で開く（どちらも動く）。
