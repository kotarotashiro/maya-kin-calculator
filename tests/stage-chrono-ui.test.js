/**
 * Stage Edition: 星巡りの刻（chrono）の画面・シェアカード・初期テーマのテスト（node:test。外部パッケージ・外部接続なし）
 * 実行: node --test "tests/*.test.js"
 * 3D 演出そのもの（chrono.js・chrono-3d*.js）は別のテスト。ここは CSS・HTML・シェア画像・配布の設定だけを見る。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
global.window = global;

// ---------- シェアカード（Node の中で、偽の ctx2d に描く） ----------
const FILES = [
    'data/kin-table-1910-1929.js', 'data/kin-table-1930-1949.js', 'data/kin-table-1950-1969.js',
    'data/kin-table-1970-1989.js', 'data/kin-table-1990-2009.js', 'data/kin-table-2010-2029.js',
    'data/kin-table-2030-2065.js', 'data/kin-quotes-260.js', 'data/kin-descriptions.js', 'js/maya-calculator.js',
    'js/stage/stage-contract.js', 'js/stage/stage-maya-copy.js', 'js/stage/adapter-maya.js',
    'js/stage/stage-sharecard-themes.js', 'js/stage/stage-sharecard-chrono.js', 'js/stage/stage-sharecard.js'
];
FILES.forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f })); // 読み込み時に DOM を触らない

const W = 1080, H = 1920;
const maya = StageEngines.get('maya');
const RANK_RE = /(^|[^A-Za-z])(SSR|SR|UR)([^A-Za-z]|$)/;
const ALL = new Map();
for (let m = 1; m <= 12; m++) {
    for (let d = 1; d <= new Date(2001, m, 0).getDate(); d++) {
        const r = maya.compute({ year: 2001, month: m, day: d, leapYearAdjust: true });
        if (!ALL.has(r.key)) ALL.set(r.key, r);
    }
}
const kin114 = ALL.get('114'); // 絶対拡張KIN（タグあり）

function fakeCtx() {
    const store = {}, calls = [], texts = [], stack = [];
    let tx = 0, ty = 0;
    const measure = (s) => { const m = /(\d+(?:\.\d+)?)px/.exec(String(store.font || '')); return Array.from(String(s)).length * (m ? Number(m[1]) : 10); };
    const ctx = new Proxy(store, {
        get(t, k) {
            if (k === 'measureText') return (s) => ({ width: measure(s) });
            if (k === 'fillText' || k === 'strokeText') return (s, x, y, maxW) => { texts.push({ kind: k, text: String(s), x: tx + x, y: ty + y, maxW, measure: measure(s), font: t.font }); };
            if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
            if (k === 'save') return () => { stack.push([tx, ty]); };
            if (k === 'restore') return () => { const s = stack.pop(); if (s) { tx = s[0]; ty = s[1]; } };
            if (k === 'translate') return (x, y) => { tx += x; ty += y; };
            if (k in t) return t[k];
            return (...a) => { calls.push(String(k) + ':' + a.map((v) => (typeof v === 'number' ? v.toFixed(2) : typeof v)).join(',')); };
        },
        set(t, k, v) { t[k] = v; return true; }
    });
    return { ctx, calls, texts, fills: () => texts.filter((t) => t.kind === 'fillText') };
}
function draw(result, opts) { const f = fakeCtx(); const info = StageShareCard.draw(f.ctx, result, Object.assign({ themeId: 'chrono' }, opts)); return Object.assign(f, { info }); }
function assertInside(f, label) {
    assert.ok(f.fills().length > 0, label + ': fillText が呼ばれない');
    f.texts.forEach((t) => {
        assert.ok(Number.isFinite(t.maxW) && t.maxW > 0 && t.maxW <= W, `${label}: maxWidth が不正 (${t.maxW}) "${t.text}"`);
        const w = Math.min(t.measure, t.maxW);
        assert.ok(t.x - w / 2 >= -0.5 && t.x + w / 2 <= W + 0.5 && t.y >= 0 && t.y <= H, `${label}: はみ出し "${t.text}" x=${t.x} y=${t.y}`);
    });
}

test('c1) 星巡りのシェアカード: 全260KINで描け、レア度は描かず、KIN・紋章名・タグは描く。戻り値の形・縦に収まる', () => {
    const T = StageShareThemes.get('chrono');
    assert.equal(T.id, 'chrono');
    assert.deepEqual(StageShareThemes.ids(), ['chrono', 'tarot', 'wamodern', 'pop', 'fever']);
    assert.equal(ALL.size, 260);
    let short = 0;
    for (const r of ALL.values()) {
        const f = draw(r, { brand: '山田サロン' });
        assertInside(f, 'KIN ' + r.key);
        const all = f.fills().map((t) => t.text).join('\n');
        assert.ok(all.includes(r.badge) && all.includes(r.title), `KIN ${r.key}: 見出しが無い`);
        assert.ok(!f.fills().some((t) => t.text === r.rarity.rank || RANK_RE.test(t.text)), `KIN ${r.key}: レア度を描いている`);
        r.rarity.tags.forEach((t) => assert.ok(all.includes(t.label), `KIN ${r.key}: タグ ${t.label}`));
        assert.ok(all.includes('提供 山田サロン') && all.includes('マヤ暦KIN診断'));
        const i = f.info;
        assert.deepEqual(Object.keys(i).sort(), ['bottom', 'fits', 'msgLines', 'zoneBottom']);
        assert.equal(i.fits, true, `KIN ${r.key}: 縦に収まらない`);
        assert.equal(i.zoneBottom, T.zone.bottom);
        assert.ok(i.bottom <= T.zone.bottom + 8, `KIN ${r.key}: 下端 ${i.bottom}`);
        assert.ok(i.msgLines >= 2 && i.msgLines <= T.size.msgLines);
        if (i.msgLines <= 2) short++;
    }
    assert.ok(short < 40, '本文が2行まで削られたカードが多い: ' + short);
});

test('c2) 長い紋章名・長い鑑定文・長い屋号・キーワード4つ・タグ2つでも、はみ出さず fits。長い文は「。」までの文だけを出す', () => {
    const r = JSON.parse(JSON.stringify(kin114));
    r.title = '青い水晶の宇宙の嵐の手'.repeat(2);            // 24字
    r.subtitle = 'ひとつ・ふたつ・みっつ・よっつ・いつつ・むっつ';
    r.lead = 'あなたは静かに世界を照らす人です。誰かの夜明けをそっと支えます。';
    r.message = '星はいつも、生まれたときのままの位置であなたを見守っています。' + '遠くを見つめる時間が、あなたの答えを静かに育ててくれます。'.repeat(3);
    r.keywords = ['長いキーワードの名前です', '空を見上げる人', '静かな探究心', '光を集める'];
    r.rarity.tags = [{ id: 'a', label: '絶対拡張KIN' }, { id: 'b', label: '黒KINの巡り' }];
    r.accent = '#000000';                                    // 濃い紋章色でも描ける
    [{ brand: '' }, { brand: '屋'.repeat(30) }, { brand: 'W'.repeat(30) }].forEach((o) => {
        const f = draw(r, o);
        assertInside(f, 'long ' + o.brand.slice(0, 3));
        assert.equal(f.info.fits, true);
        assert.ok(f.info.bottom <= f.info.zoneBottom + 8);
        const texts = f.fills().map((t) => t.text);
        assert.ok(!texts.some((t) => t.endsWith('…')), '「…」で切れている');
        r.rarity.tags.forEach((t) => assert.ok(texts.includes(t.label), t.label));
        assert.ok(texts.some((t) => t.endsWith('。')), '文の終わりまで描く');
    });
    // 壊れた入力でも例外にならない
    [null, undefined, {}, { title: 5, keywords: 'x', rarity: null, accent: 'red' }].forEach((bad) => assert.doesNotThrow(() => draw(bad, { brand: 5 })));
});

test('c3) 星巡りのシェアカード: 外部画像なし・3重の天球儀リング・毎回同じ絵・他テーマと別物。登録の仕組み（順序・上書きしない）', () => {
    const a = draw(kin114), b = draw(kin114);
    assert.deepEqual(a.calls, b.calls, '乱数は固定シード');
    assert.ok(!a.calls.some((c) => /^drawImage:/.test(c)), '外部画像を使わない');
    assert.ok(a.calls.filter((c) => c.startsWith('ellipse:')).length >= 3, '3重のリング（楕円）');
    const fonts = new Set(a.fills().map((t) => (/"([^"]+)"/.exec(t.font) || [])[1]));
    assert.ok(fonts.has('Cinzel') && fonts.has('Shippori Mincho'));
    ['tarot', 'wamodern', 'pop', 'fever'].forEach((id) => assert.notEqual(a.calls.join('|'), draw(kin114, { themeId: id }).calls.join('|'), id));
    // 白KINなど明るい・暗い紋章色でも文字は描ける。暗い色は背景に沈まないよう明るくなる
    const T = StageShareThemes.get('chrono');
    assert.notEqual(T.pal({ accent: '#000000' }).accent, '#000000');
    assert.equal(T.pal({ accent: '#e74c3c' }).accent, '#e74c3c');
    assert.equal(StageShareThemes.get('nope'), StageShareThemes.get('tarot'), '未知の id は今までどおり tarot');
    const first = StageShareThemes.get('chrono');
    StageShareThemes.register('chrono', { id: 'hijack' });
    assert.equal(StageShareThemes.get('chrono'), first, '登録済みは上書きしない');
});

function world(files) {
    const warns = [];
    const sb = { console: { warn: (...a) => warns.push(a.join(' ')), log() {}, error() {} } };
    sb.globalThis = sb;
    vm.createContext(sb);
    files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/stage/' + f), 'utf8'), sb, { filename: f }));
    return { sb, warns };
}

test('c4) 読み込み順が逆（chrono → themes）でも登録される。ファイルが無いときはタロットに戻り、警告は1回だけ', () => {
    const rev = world(['stage-sharecard-chrono.js', 'stage-sharecard-themes.js']);
    assert.equal(rev.sb.StageShareThemes.get('chrono').id, 'chrono');
    assert.equal(rev.warns.length, 0);
    assert.equal(rev.sb.StageShareThemesPending.length, 0);
    const norm = world(['stage-sharecard-themes.js', 'stage-sharecard-chrono.js']);
    assert.equal(norm.sb.StageShareThemes.get('chrono').id, 'chrono');
    const none = world(['stage-sharecard-themes.js']);
    const T = none.sb.StageShareThemes;
    assert.equal(T.get('chrono'), T.get('tarot'));
    assert.equal(T.get('chrono'), T.get('tarot'));
    assert.equal(none.warns.length, 1);
    assert.match(none.warns[0], /chrono/);
});

// ---------- CSS ----------
const css = read('css/stage/theme-chrono.css');
const base = read('css/stage/base.css');

test('c5) theme-chrono.css: レア度を隠し KIN 札を中央に・鑑定文は左揃え。規則はすべて chrono に閉じる', () => {
    assert.match(css, /body\[data-theme="chrono"\] \.rc-rank \{ display: none; \}/);
    assert.match(css, /body\[data-theme="chrono"\] \.rc-top \{ justify-content: center; \}/);
    assert.match(css, /body\[data-theme="chrono"\] \.rc-message \{[^}]*text-align: left;/);
    // 規則の先頭（セレクタ）は、すべて body[data-theme="chrono"] / .bg-chrono / body[data-has-cta="1"][data-theme="chrono"]
    const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const flat = noComments.replace(/@media[^{]*\{/g, '').replace(/\}\s*\}/g, '}');
    const selectors = flat.split('}').map((b) => b.split('{')[0].trim()).filter(Boolean);
    assert.ok(selectors.length > 40);
    selectors.forEach((sel) => sel.split(',').map((s) => s.trim()).forEach((s) => {
        assert.ok(/^(body\[data-theme="chrono"\]|\.bg-chrono|body\[data-has-cta="1"\]\[data-theme="chrono"\])/.test(s), '他テーマに漏れる規則: ' + s);
    }));
    // 他テーマの CSS に chrono は出てこない（チップの並びは base.css の共通規則）
    ['tarot', 'wamodern', 'pop', 'pop-play', 'fever'].forEach((id) => assert.ok(!/chrono/.test(read('css/stage/theme-' + id + '.css')), id));
});

test('c6) 配色と背景: 漆黒ネイビー・真鍮・白銀・シャンパンゴールド、背景は --chrono-bg-cosmos（無ければ濃紺のグラデーション）。base.css に .bg-chrono の表示', () => {
    ['#070a18', '#d6b26b', '#edf1fa', '#f2dfa8', 'rgba(9, 14, 34, .78)'].forEach((c) => assert.ok(css.includes(c), c));
    assert.match(css, /\.bg-chrono \{[^}]*var\(--chrono-bg-cosmos,[^}]*linear-gradient/);
    assert.match(css, /--font-display: "Cinzel", "Shippori Mincho"/);
    assert.match(css, /max-aspect-ratio: 1\/1\) \{ \.bg-chrono \{ background-position: center, 12% 50%; \}/);
    assert.match(base, /body\[data-theme="chrono"\] \.bg-chrono,\nbody\[data-theme="tarot"\] \.bg-tarot,/);
    assert.ok(!/@import|url\(["']?https?:/.test(css), '外部の読み込みなし');
    assert.match(css, /prefers-reduced-motion|transition/); // 動きは短い transition だけ（低モーションは base.css の共通規則で止まる）
    assert.match(base, /@media \(prefers-reduced-motion: reduce\) \{[^}]*transition-duration: \.01ms !important/);
});

function lum(hex) {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('c7) 文字のコントラストは 4.5 以上（本文・見出し・真鍮の文字は漆黒ネイビー上、ボタンの黒い文字は真鍮の板上）', () => {
    const navy = '#070a18', panel = '#0d1226'; // パネルは navy に近い半透明。少し明るい側でも測る
    [['#edf1fa', navy], ['#edf1fa', panel], ['#f2dfa8', navy], ['#f2dfa8', panel], ['#d6b26b', navy], ['#d6b26b', panel], ['#f6e8bd', panel]].forEach(([fg, bg]) => assert.ok(ratio(fg, bg) >= 4.5, `${fg} on ${bg}: ${ratio(fg, bg).toFixed(2)}`));
    ['#e4c887', '#cba75a', '#aa8444'].forEach((bg) => assert.ok(ratio('#15110a', bg) >= 4.5, `ボタン ${bg}: ${ratio('#15110a', bg).toFixed(2)}`));
    assert.match(css, /--btn-ink: #15110a;/);
    assert.match(css, /--btn-bg: linear-gradient\(180deg, #e4c887 0%, #cba75a 52%, #aa8444 100%\);/);
    assert.match(read('css/stage/base.css'), /:focus-visible \{ outline: 3px solid var\(--focus/);
    assert.match(css, /--focus: #f6e8bd;/);
});

// ---------- HTML・設定 ----------
test('c8) stage.html: 初期テーマは chrono（body・theme-color・背景・CSS・素材・スクリプトの順序）', () => {
    const h = read('stage.html');
    assert.match(h, /<body data-theme="chrono" data-screen="input" data-embed="0">/);
    assert.match(h, /<meta name="theme-color" content="#070a18">/);
    assert.match(h, /<div class="bg bg-chrono"><\/div>\s*<div class="bg bg-tarot"><\/div>/);
    const at = (s) => { const i = h.indexOf(s); assert.ok(i >= 0, s + ' が無い'); return i; };
    assert.ok(at('css/stage/theme-chrono.css') < at('css/stage/theme-chrono-play.css') && at('css/stage/theme-chrono-play.css') < at('css/stage/theme-tarot.css'));
    assert.ok(at('js/vendor/three.min.js') < at('js/stage/assets/chrono-textures.js') && at('js/stage/assets/chrono-textures.js') < at('js/stage/assets/tarot-textures.js'));
    assert.match(h, /<script src="js\/stage\/assets\/chrono-textures\.js" defer><\/script>/);
    const order = ['themes/tarot-3d-hold.js', 'themes/chrono-3d-parts.js', 'themes/chrono-3d-marks.js', 'themes/chrono-3d-motion.js', 'themes/chrono-3d-face.js', 'themes/chrono-3d.js', 'themes/chrono.js', 'themes/tarot.js'].map((n) => at('js/stage/' + n));
    assert.deepEqual(order, order.slice().sort((x, y) => x - y), 'chrono.js は tarot.js より先（チップは登録順＝先頭になる）');
    assert.ok(at('js/stage/stage-sharecard-themes.js') < at('js/stage/stage-sharecard-pop.js') && at('js/stage/stage-sharecard-pop.js') < at('js/stage/stage-sharecard-chrono.js') && at('js/stage/stage-sharecard-chrono.js') < at('js/stage/stage-sharecard.js'));
    // 読み込むファイルはすべて実在する（chrono-3d-face.js・-marks.js・-motion.js が抜けると 3D がいつも CSS 版に落ちるので、上の順序と合わせて守る）
    (h.match(/(?:href|src)="((?:css|js)\/[^"]+)"/g) || []).map((m) => /"([^"]+)"/.exec(m)[1])
        .forEach((f) => assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' が無い'));
});

test('c9) 初期テーマと選択肢: DEFAULT_THEME_IDS の先頭は chrono。ビルダーも chrono.js を tarot.js より先に読む（先頭・初期）', () => {
    const ctx = vm.createContext({});
    vm.runInContext(read('js/stage/stage-params.js'), ctx);
    assert.deepEqual(Array.from(ctx.StageParams.DEFAULT_THEME_IDS), ['chrono', 'tarot', 'wamodern', 'pop', 'fever']);
    const b = read('embed-builder.html');
    assert.ok(b.indexOf('js/stage/themes/chrono.js') > 0 && b.indexOf('js/stage/themes/chrono.js') < b.indexOf('js/stage/themes/tarot.js'));
    assert.match(read('js/builder/embed-builder.js'), /input\.checked = i === 0;/, '先頭のテーマが初期選択');
});

// ---------- 配布 ZIP ----------
function walk(dir, out = []) { fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); }); return out; }

test('c10) 配布ZIP: css/stage・js/stage ごと同梱（新しいファイルも入る）。.py・.jpg・.md は入らない。説明文は5テーマ', () => {
    const z = read('scripts/build-stage-zip.mjs');
    ['"css/stage"', '"js/stage"', '"stage.html"', '"embed-builder.html"'].forEach((s) => assert.ok(z.includes(s), s));
    ['css/stage', 'js/stage'].forEach((d) => walk(path.join(ROOT, d)).forEach((f) => assert.ok(!/\.(py|jpe?g|md|png)$/i.test(f), '同梱される所に不要なファイル: ' + f)));
    assert.ok(fs.existsSync(path.join(ROOT, 'css/stage/theme-chrono.css')) && fs.existsSync(path.join(ROOT, 'js/stage/stage-sharecard-chrono.js')) && fs.existsSync(path.join(ROOT, 'js/stage/assets/chrono-textures.js')));
    assert.match(z, /5つの演出テーマつきマヤ暦KIN診断/);
    assert.match(z, /5つのテーマを切り替えられます/);
    assert.match(z, /星巡りの刻/);
    assert.ok(!/4つの/.test(z), '「4つ」の記述が残っている');
});

test('c11) 新しいファイルは500行以内で、シェア画像は HTML 文字列・外部接続・乱数・時刻を使わない', () => {
    ['css/stage/theme-chrono.css', 'js/stage/stage-sharecard-chrono.js', 'tests/stage-chrono-ui.test.js'].forEach((f) => {
        const lines = read(f).split('\n').length;
        assert.ok(lines <= 500, `${f} が ${lines} 行`);
    });
    const src = read('js/stage/stage-sharecard-chrono.js');
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(src));
    assert.ok(!/Math\.random|Date\.now|new Date/.test(src));
    assert.ok(!/fetch\(|XMLHttpRequest|https?:\/\/|new Image|drawImage/.test(src));
    assert.ok(!/\.fillText\(|\.strokeText\(/.test(src), '文字は共通の U.text（maxWidth つき）で描く');
});
