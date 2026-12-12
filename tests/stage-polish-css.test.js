/**
 * Stage Edition: 画面まわりの仕上げ（CSS の静的な確認。node:test。外部接続なし）
 * 月・日セレクトが1行／音ボタンの位置／鑑定文の左揃え／テーマチップの 2×2。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const base = read('css/stage/base.css');
const media = (css, q) => { const i = css.indexOf('@media (' + q + ') {'); assert.ok(i >= 0, q); return css.slice(i, css.indexOf('\n}', i)); };

test('p1) 月・日のセレクト: 折り返さず・はみ出しは省略。標準の矢印（picker-icon）は消す', () => {
    assert.match(base, /\.field select \{[^}]*white-space: nowrap; overflow: hidden; text-overflow: ellipsis;/);
    assert.match(base, /\.field select::picker-icon \{ display: none; \}/);
});

test('p2) 420px 以下: 西暦・月・日は 1.15fr 1fr 1fr・16px・矢印を詰める。359px 以下の 2 列指定が後ろにあって勝つ', () => {
    const m = media(base, 'max-width: 420px');
    assert.match(m, /\.birth-row \{ grid-template-columns: 1\.15fr 1fr 1fr; gap: 8px; \}/);
    assert.match(m, /\.field input\[type="text"\], \.field select \{ font-size: 16px; padding-left: 10px; \}/);
    assert.match(m, /\.field select \{ padding-right: 24px; background-position: calc\(100% - 14px\) 50%, calc\(100% - 9px\) 50%; \}/);
    assert.ok(base.indexOf('max-width: 359px') > base.indexOf('max-width: 420px'));
});

test('p3) テーマチップ: 6 列のグリッドで1つが2列ぶん（PCもスマホも）。3つなら1段に3つ、4つなら 2×2、1つ・2つなら中央（1つだけ孤立しない）', () => {
    const m = base;
    assert.match(m, /\.chips \{ display: grid; grid-template-columns: repeat\(6, minmax\(0, 1fr\)\);/);
    assert.match(m, /\.chip \{\n\s+grid-column: span 2;/);
    assert.ok(!/nth-child\(5\)/.test(m), '5つ用の規則は削除済み（テーマは3つ）');
    assert.match(m, /\.chip:only-child \{ grid-column: 3 \/ span 2; \}/, '1つなら中央');
    assert.match(m, /\.chip:first-child:nth-last-child\(2\) \{ grid-column: 2 \/ span 2; \}/, '2つなら中央寄せ（2〜3列と4〜5列）');
    assert.match(m, /\.chip:first-child:nth-last-child\(4\) ~ \.chip \{ grid-column: span 3; \}/, '4つなら 2×2');
    assert.match(read('css/stage/theme-tarot.css'), /body\[data-theme="tarot"\] \.chip \{ justify-self: center; \}/, 'タロットの下線は文字幅');
});

test('p4) 音・スキップのボタン: 演出中だけ fixed。入力・結果画面は absolute（スクロールした結果カードに重ならない）', () => {
    assert.match(base, /\.stage-controls \{\n\s+position: fixed;/);
    assert.match(base, /body:not\(\[data-screen="play"\]\) \.stage-controls \{ position: absolute; \}/);
    assert.ok(base.indexOf('body:not([data-screen="play"]) .stage-controls') > base.indexOf('.stage-controls {'), '上書きは後ろ');
    // data-screen は controller の setScreen が本当に付ける
    const ctl = read('js/stage/stage-controller.js');
    assert.match(ctl, /doc\.body\.dataset\.screen = name/);
    assert.match(read('stage.html'), /<body[^>]*data-screen="input"/);
});

test('p5) 鑑定文（.rc-message）は左揃え（base・ポップ）。スキップは待機に入ると隠れる（disabled → 透明）', () => {
    assert.match(base, /\.rc-message \{[^}]*text-align: left;/);
    assert.match(read('css/stage/theme-pop.css'), /\.rc-message \{ text-align: left;/);
    assert.match(base, /\.ctl-skip:disabled \{ opacity: 0; visibility: hidden; pointer-events: none; \}/);
    assert.match(read('js/stage/stage-controller.js'), /const holdBegin = \(\) => \{[^}]*UI\.\$\('btn-skip'\)\.disabled = true;/);
});

test('p6) 星巡り・タロット・ポップはレア度（.rc-rank）を出さず、KIN バッジを中央に。削除した和モダン・確変のCSSは無い。タグ欄の名前は「特別なKINの印」', () => {
    ['chrono', 'tarot', 'pop'].forEach((id) => {
        const css = read('css/stage/theme-' + id + '.css');
        assert.match(css, new RegExp('body\\[data-theme="' + id + '"\\] \\.rc-rank \\{ display: none; \\}'), id);
        assert.match(css, new RegExp('body\\[data-theme="' + id + '"\\] \\.rc-top \\{ justify-content: center; \\}'), id);
    });
    assert.ok(!/popRank/.test(read('css/stage/theme-pop.css')), 'ポップのシール用アニメが残っている');
    ['wamodern', 'fever'].forEach((id) => assert.ok(!fs.existsSync(path.join(__dirname, '..', 'css/stage/theme-' + id + '.css')) && !fs.existsSync(path.join(__dirname, '..', 'js/stage/themes/' + id + '.js')), id + ' のファイルは削除済み'));
    assert.match(read('stage.html'), /id="rc-tags" class="rc-tags" aria-label="特別なKINの印"/);
});
