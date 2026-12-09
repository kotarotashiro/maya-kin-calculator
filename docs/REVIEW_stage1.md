# Stage Edition 1段階目 敵対レビューの結果（2026-12-10）

- 対象: コミット 8b68950（Stage Edition v1）
- やり方: 別のエージェントが読むだけで点検。実際の Chrome で幅 320 / 360 / 390px を確認。
- 結果: Critical 0件、High 1件、Medium 7件。
## 対応状況（2026-12-10 更新）

2段階目・3段階目の完了（58853da）を待ってから直した。

| 指摘 | 状態 |
|---|---|
| High: 依存ファイルが未コミット | 済（58853da でコミット済み） |
| Medium: 演出画面のまま固まる | 済。準備も try に入れ、粒子が使えなければ何もしない代役で続行。run() も失敗時に必ず結果を出す。canvas を無効にして結果まで進むことを確認 |
| Medium: 和モダン 320px で題字が折れる | 済。紙の高さから文字の大きさも決める。320px で KIN 6 が1列に収まることを確認 |
| Medium: 確変「SSR」が切れる | 済（58853da で `clamp(72px, 24vw, 140px)`）。320px で左右とも画面内を確認 |
| Medium: iPhone で音が戻らない | 済。running・closed 以外なら resume |
| Medium: 1.8MB の同期読み込み | 未。軽量データ化は別作業 |
| Medium: 画面側の自動テスト | 一部。演出時間の上限・全角入力はテスト追加。スキップ・二重実行の偽DOMテストは未 |
| Low: 全角数字・16進 | 済（テストあり） |
| Low: 演出時間の検証 | 済。登録時に3〜5秒を確認、NaN や範囲外は丸める（テストあり） |
| Low: ci.yml の権限 | 済 |
| そのほかの Low | 未 |

## 直す必要があったもの（元の指摘）

| 重さ | 内容 | 場所 | 直し方 |
|---|---|---|---|
| High | きれいな checkout だと CI が落ちる。本番に置くと結果が出ない | `data/kin-quotes-260.js`・`scripts/test-*.js` などが未コミット。`js/maya-calculator.js`・`data/kin-descriptions.js` の未コミット変更にも依存 | 依存ファイルを先にコミットする（既存ファイルの未コミット変更が意図どおりかを持ち主が確認してから） |
| Medium | 描画の初期化で例外が出ると、演出画面のまま固まる | `js/stage/stage-controller.js` の run（`setScreen('play')` と粒子の生成が try の外） | try の中に入れ、失敗したら必ず結果か入力画面に戻す |
| Medium | 和モダン: 8文字の紋章名（「白い世界の橋渡し」13 KIN分）が幅320pxで2列に折れ、音の名前に重なる | `js/stage/themes/wamodern.js:28`、`css/stage/theme-wamodern.css:96` | 文字の大きさを紙の高さから決める（例: `paper.clientHeight*0.8/文字数`） |
| Medium | 確変: 「SSR」が幅335px以下で右に切れる | `css/stage/theme-fever.css:78` | `font-size: min(140px, 28vw)` |
| Medium | iPhone でアプリを切り替えて戻ると、音が出なくなる可能性（推測） | `js/stage/stage-audio.js:49, 129` | `state !== 'running' && state !== 'closed'` で resume。`resume()` に catch |
| Medium | 1.8MB の `kin-descriptions.js` を同期で読むため、遅い回線で約14秒操作できない | `stage.html` | stage 用の軽いデータを作る、または defer |
| Medium | 画面側（スキップ・二重実行・5秒上限）の自動テストがない | `tests/` | 最小の偽DOMテストを足す |

## 持ち主が決めること

- **うるう年調整（既定ON）**: ONだと、うるう年の3月生まれ（全体の約2.1%）の KIN が標準の数え方と1つずれる。既存の index.html・kantei.html と同じ仕様のまま出すか、Stage だけ OFF にするか。

## 小さいもの（Low）

- 年に全角数字を入れると「すべて入力してください」と出る → `normalize('NFKC')`。
- `color-mix`・`aspect-ratio`・`replaceChildren` は古い Safari で効かない。
- 保存したテーマが tarot 以外だと、読み込み時に一瞬 tarot が出る。
- テーマ登録で演出時間（3000〜5000ms）を確かめていない。
- 「もう一度」で入力画面に戻ると、フォーカスが外れる。
- 埋め込み時、`min-height:100dvh` があると iframe の高さが縮まない。
- `ci.yml` に `permissions: contents: read` を足す。

## 問題なしと確かめたこと

- 4テーマとも演出は 3.2〜4.6 秒。スキップ・連打・Escape で二重再生しない。スキップ後に音・アニメーションが残らない。
- 音は実際のクリックの中で作られる。ミュート中は鳴らない。localStorage が使えなくても最後まで動く。
- 1910〜2065年の全日付で結果が作れる。
- 幅 320〜390px で横スクロールなし。タップ領域は 44px 以上。
- データは textContent で入れている。外部送信は Google Fonts の読み込みだけ。
- 既存ファイルの変更なし。グローバル名の衝突なし。全ファイル500行以内。
- 確変の全画面フラッシュは 1秒に約1.8回（3回以下）。
