/**
 * Stage Edition: シェア用結果カード画像のテスト（node:test。外部パッケージ・外部接続なし）
 * 実行: node --test "tests/*.test.js"
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;

const FILES = [
    'data/kin-table-1910-1929.js', 'data/kin-table-1930-1949.js', 'data/kin-table-1950-1969.js',
    'data/kin-table-1970-1989.js', 'data/kin-table-1990-2009.js', 'data/kin-table-2010-2029.js',
    'data/kin-table-2030-2065.js', 'data/kin-quotes-260.js', 'data/kin-descriptions.js', 'js/maya-calculator.js',
    'js/stage/stage-contract.js', 'js/stage/stage-maya-copy.js', 'js/stage/adapter-maya.js',
    'js/stage/stage-sharecard-themes.js', 'js/stage/stage-sharecard-pop.js', 'js/stage/stage-sharecard-chrono.js', 'js/stage/stage-sharecard.js', 'js/stage/stage-share-ui.js'
];
// 読み込み時に DOM を触らないこと（document が無い Node で読み込める）
FILES.forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }));

const W = 1080, H = 1920;
const maya = StageEngines.get('maya');
const THEMES = ['chrono', 'tarot', 'wamodern', 'pop', 'fever'];
const RANK_RE = /(^|[^A-Za-z])(SSR|SR|UR)([^A-Za-z]|$)/; // 他の文字と一緒に描かれたレア度も見つける
const NO_RANK = new Set(['chrono', 'tarot', 'pop']); // レア度（R/SR/SSR/UR）を描かないテーマ（黒KIN などのタグは描く）

// 2001年の365日で全260KINの結果を集める（どの日付から作ったかも覚える）
const ALL = new Map();
for (let m = 1; m <= 12; m++) {
    for (let d = 1; d <= new Date(2001, m, 0).getDate(); d++) {
        const r = maya.compute({ year: 2001, month: m, day: d, leapYearAdjust: true });
        if (!ALL.has(r.key)) ALL.set(r.key, { r, y: 2001, m, d });
    }
}
const kin114 = ALL.get('114').r;
const sample = (y, m, d) => maya.compute({ year: y, month: m, day: d, leapYearAdjust: true });

/** 呼び出しを記録する偽の ctx2d。measureText は「文字数 x フォントサイズ」。translate/save/restore だけ追う。 */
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
function drawFake(result, opts) { const f = fakeCtx(); StageShareCard.draw(f.ctx, result, opts); return f; }
function assertInside(f, label) {
    assert.ok(f.fills().length > 0, label + ': fillText が呼ばれない');
    f.texts.forEach((t) => {
        assert.ok(Number.isFinite(t.maxW) && t.maxW > 0 && t.maxW <= W, `${label}: maxWidth が不正 (${t.maxW}) "${t.text}"`);
        const w = Math.min(t.measure, t.maxW);
        assert.ok(t.x - w / 2 >= -0.5 && t.x + w / 2 <= W + 0.5 && t.y >= 0 && t.y <= H, `${label}: はみ出し "${t.text}" x=${t.x} y=${t.y}`);
    });
}
const joined = (f) => f.fills().map((t) => t.text).join('\n');

test('a) 5テーマ x KIN 全260件で draw が動き、文字はすべて maxWidth 付きで画面内、生年月日は載らない', () => {
    assert.equal(ALL.size, 260);
    assert.equal(kin114.rarity.rank, 'SSR');
    assert.deepEqual(StageShareThemes.ids(), THEMES);
    assert.equal(StageShareCard.WIDTH, W);
    assert.equal(StageShareCard.HEIGHT, H);
    for (const themeId of THEMES) {
        for (const { r, y, m, d } of ALL.values()) {
            const f = drawFake(r, { themeId });
            assertInside(f, `${themeId} KIN ${r.key}`);
            const all = joined(f);
            assert.ok(all.includes(r.badge) && all.includes(r.title), `${themeId} ${r.key}: 見出しが無い`);
            if (NO_RANK.has(themeId)) assert.ok(!f.fills().some((x) => x.text === r.rarity.rank || RANK_RE.test(x.text)), `${themeId} ${r.key}: レア度を描いている`);
            else assert.ok(all.includes(r.rarity.rank), `${themeId} ${r.key}: ランクが無い`);
            r.rarity.tags.forEach((t) => assert.ok(all.includes(t.label), `${themeId} ${r.key}: タグ ${t.label}`));
            assert.ok(!all.includes(String(y)) && !all.includes(m + '月' + d + '日'), `${themeId} ${r.key}: 生年月日が混ざった`);
            // details の「値」がカードに出ていないこと（ラベルは「城」のように1文字もあり、本文と偶然一致するので値で見る）
            const shown = [r.title, r.subtitle, r.lead, r.message, ...r.keywords].join('|');
            r.details.filter((x) => !shown.includes(x.value))
                .forEach((x) => assert.ok(!all.includes(x.value), `${themeId}: details を描いている (${x.label}: ${x.value})`));
        }
    }
});

test('b) 実際の日付（1990-05-15 など）でも生年月日の文字が出ない', () => {
    for (const [y, m, d] of [[1990, 5, 15], [1985, 3, 10], [2012, 12, 21], [2000, 2, 29], [1975, 11, 2]]) {
        for (const themeId of THEMES) {
            const all = joined(drawFake(sample(y, m, d), { themeId, brand: 'テストサロン' }));
            [String(y), m + '月' + d + '日', m + '/' + d, `${y}-${m}`].forEach((s) => assert.ok(!all.includes(s), `${themeId} ${y}-${m}-${d}: "${s}"`));
        }
    }
});

test('c) 屋号を渡すと文字に含まれ、渡さないと含まれない', () => {
    for (const themeId of THEMES) {
        const withBrand = joined(drawFake(kin114, { themeId, brand: '山田サロン' }));
        assert.ok(withBrand.includes('提供 山田サロン'), themeId);
        assert.ok(withBrand.includes('マヤ暦KIN診断'), themeId);
        const without = joined(drawFake(kin114, { themeId }));
        assert.ok(!without.includes('提供') && !without.includes('山田'), themeId);
        assert.ok(without.includes('マヤ暦KIN診断'), themeId);
        assert.ok(!joined(drawFake(kin114, { themeId, brand: '' })).includes('提供'), themeId);
    }
});

test('d) 長すぎる屋号・message・script・絵文字・制御文字でも、すべて maxWidth 付きで枠内に収まる', () => {
    const evil = JSON.parse(JSON.stringify(kin114));
    evil.title = '<script>alert(1)</script>'.repeat(3);
    evil.subtitle = '😀'.repeat(60);
    evil.lead = '<img src=x onerror=alert(1)>'.repeat(5);
    evil.message = 'あ'.repeat(400) + '😀👨‍👩‍👧'.repeat(30) + '<script>alert(1)</script>';
    evil.keywords = ['<b>x</b>'.repeat(10), '😀'.repeat(40), 'キーワード'.repeat(20), 'k', '5つ目は出ない'];
    evil.rarity.tags = [{ id: 'a', label: 'とても長いタグの名前'.repeat(5) }, { id: 'b', label: '<script>' }, { id: 'c', label: 'x' }, { id: 'd', label: '4つ目' }];
    evil.badge = 'KIN ' + '9'.repeat(100);
    const brands = ['屋'.repeat(200), '〇'.repeat(30), 'W'.repeat(30), 'a\u0000b\u202ec\u200bd😀'.repeat(8), '<script>alert(1)</script>'];
    for (const themeId of THEMES) {
        brands.forEach((brand) => assertInside(drawFake(evil, { themeId, brand }), `${themeId} brand=${brand.slice(0, 8)}`));
        const f = drawFake(evil, { themeId, brand: 'a\u0000b\u202ec' });
        assert.ok(joined(f).includes('提供 abc'), '制御文字は除かれる');
        assert.ok(!/[\u0000-\u0008\u202e\u200b]/.test(joined(f)));
        assert.ok(f.fills().some((t) => t.text.endsWith('…')), themeId + ': 溢れた行は … で終わる');
    }
    // 壊れた入力でも例外にならない
    for (const bad of [null, undefined, {}, { title: 5, keywords: 'x', rarity: null, accent: 'red' }]) {
        THEMES.forEach((themeId) => assert.doesNotThrow(() => drawFake(bad, { themeId, brand: 5 })));
    }
    assert.doesNotThrow(() => drawFake(kin114));
});

test('e) wrapText: maxLines を超えず、溢れたら最終行が … で終わる。禁則と改行も扱う', () => {
    const { ctx } = fakeCtx();
    ctx.font = '700 20px serif';
    const wrap = StageShareCard.wrapText;
    const long = wrap(ctx, 'あ'.repeat(100), 100, 3);
    assert.equal(long.length, 3);
    assert.ok(long[2].endsWith('…'));
    long.forEach((l) => assert.ok(ctx.measureText(l).width <= 100, l));
    assert.deepEqual(wrap(ctx, 'こんにちは世界', 60, 5), ['こんに', 'ちは世', '界']);
    assert.deepEqual(wrap(ctx, 'あ'.repeat(10), 60, 5).join(''), 'あ'.repeat(10), '収まるときは … を付けない');
    const kinsoku = wrap(ctx, 'あいう、えお', 60, 5);
    assert.ok(kinsoku.every((l) => !l.startsWith('、')), JSON.stringify(kinsoku));
    assert.equal(kinsoku.join(''), 'あいう、えお');
    assert.deepEqual(wrap(ctx, 'ab\ncd', 200, 5), ['ab', 'cd']);
    assert.deepEqual(wrap(ctx, '', 100, 3), []);
    assert.deepEqual(wrap(ctx, null, 100, 3), []);
    assert.equal(wrap(ctx, 'あ'.repeat(30) + '\n' + 'い'.repeat(30), 100, 1).length, 1);
    assert.ok(wrap(ctx, '😀'.repeat(50), 100, 2)[1].endsWith('…'));
    assert.equal(wrap(ctx, 'x'.repeat(5000), 100, 4).length, 4, '極端に長い文字列も打ち切る');
});

test('f) 未知の themeId・不正な値は tarot にフォールバックし、同じ入力なら毎回同じ絵になる', () => {
    const tarot = StageShareThemes.get('tarot');
    ['nope', '', undefined, null, 5, '__proto__', 'constructor', 'toString'].forEach((id) => assert.equal(StageShareThemes.get(id), tarot, String(id)));
    THEMES.forEach((id) => assert.equal(StageShareThemes.get(id).id, id));
    const a = drawFake(kin114, { themeId: 'nope', brand: 'x' }), b = drawFake(kin114, { themeId: 'tarot', brand: 'x' });
    assert.deepEqual(a.calls, b.calls);
    THEMES.forEach((themeId) => assert.deepEqual(drawFake(kin114, { themeId }).calls, drawFake(kin114, { themeId }).calls, themeId + ': 乱数は固定シード'));
    assert.notDeepEqual(drawFake(kin114, { themeId: 'pop' }).calls, drawFake(kin114, { themeId: 'fever' }).calls);
});

test('g) 5テーマは「別物」: 使うフォント・飾りの呼び出しが互いに違う', () => {
    const fonts = {}, shapes = {};
    THEMES.forEach((id) => {
        const f = drawFake(kin114, { themeId: id });
        fonts[id] = new Set(f.fills().map((t) => (/"([^"]+)"/.exec(t.font) || [])[1]));
        shapes[id] = new Set(f.calls.map((c) => c.split(':')[0]));
    });
    assert.ok(fonts.tarot.has('Cinzel') || fonts.tarot.has('Shippori Mincho'));
    assert.ok(fonts.pop.has('Zen Maru Gothic') && !fonts.pop.has('Shippori Mincho'));
    assert.ok(fonts.fever.has('Noto Sans JP') && !fonts.fever.has('Zen Maru Gothic'));
    assert.ok(fonts.wamodern.has('Shippori Mincho') && !fonts.wamodern.has('Cinzel'));
    assert.ok(shapes.fever.has('clip') && shapes.fever.has('lineTo'));
    for (let i = 0; i < THEMES.length; i++) for (let j = i + 1; j < THEMES.length; j++) {
        const a = drawFake(kin114, { themeId: THEMES[i] }).calls.join('|'), b = drawFake(kin114, { themeId: THEMES[j] }).calls.join('|');
        assert.notEqual(a, b);
    }
    // 白KIN（灰色）のポップは補正される
    assert.notEqual(StageShareThemes.get('pop').pal({ accent: '#7f8c8d' }).accent, '#7f8c8d');
    assert.equal(StageShareThemes.get('pop').pal({ accent: '#e74c3c' }).accent, '#e74c3c');
});

test('h) toBlob: toBlob があれば PNG の Blob、無い・null なら dataURL から変換する', async () => {
    const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
    const viaBlob = await StageShareCard.toBlob({ toBlob: (cb, type) => cb(type === 'image/png' ? png : null) });
    assert.equal(viaBlob.type, 'image/png');
    const url = 'data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 13, 10]).toString('base64');
    for (const canvas of [{ toDataURL: () => url }, { toBlob: (cb) => cb(null), toDataURL: () => url }]) {
        const b = await StageShareCard.toBlob(canvas);
        assert.equal(b.type, 'image/png');
        assert.equal(b.size, 6);
    }
    await assert.rejects(StageShareCard.toBlob({ toDataURL: () => 'oops' }));
});

test('i) render: canvas を作って描く。フォント読込は最大1.5秒だけ待つ（失敗・無応答でも続行）', async () => {
    await assert.rejects(StageShareCard.render(kin114, {}), /document/);
    const f = fakeCtx();
    const loads = [];
    const mkDoc = (load) => ({ createElement: () => ({ width: 0, height: 0, getContext: () => f.ctx }), fonts: load && { load } });
    global.document = mkDoc((spec, text) => { loads.push([spec, text]); return Promise.resolve([]); });
    try {
        const canvas = await StageShareCard.render(kin114, { themeId: 'pop', brand: '山田サロン' });
        assert.equal(canvas.width, W);
        assert.equal(canvas.height, H);
        assert.ok(f.fills().length > 0);
        assert.ok(loads.length >= 1 && loads.every(([spec]) => /^\d+ \d+px "[^"]+"$/.test(spec)), JSON.stringify(loads));
        assert.ok(loads.some(([, text]) => text.includes('山') && text.includes(kin114.title[0])), '実際に描く文字で読み込む');
        global.document = mkDoc(() => Promise.reject(new Error('font')));
        await StageShareCard.render(kin114, { themeId: 'fever' });
        global.document = mkDoc(() => new Promise(() => {}));
        const t0 = Date.now();
        await StageShareCard.render(kin114, { themeId: 'tarot' });
        const ms = Date.now() - t0;
        assert.ok(ms >= 1400 && ms < 3500, 'フォント待ちは約1.5秒: ' + ms);
        global.document = mkDoc(null);
        await StageShareCard.render(kin114, { themeId: 'wamodern' });
        global.document = { createElement: () => ({ getContext: () => null }) };
        await assert.rejects(StageShareCard.render(kin114, {}));
    } finally { delete global.document; }
});

// ---- モーダル（偽の DOM で動きを確かめる） ----
class El {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.ls = {}; this.parent = null; this.hidden = false; this.className = ''; this.textContent = ''; this.cls = new Set(); this.classList = { add: (c) => this.cls.add(c), remove: (c) => this.cls.delete(c), contains: (c) => this.cls.has(c) }; }
    appendChild(c) { c.parent = this; this.children.push(c); return c; }
    append(...cs) { cs.forEach((c) => this.appendChild(c)); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(t, f) { (this.ls[t] = this.ls[t] || []).push(f); }
    fire(t, ev) { (this.ls[t] || []).slice().forEach((f) => f(Object.assign({ type: t, target: this, preventDefault() {}, stopPropagation() {} }, ev))); }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; }
    closest() { for (let x = this; x; x = x.parent) if (x.hidden) return x; return null; }
    all(out = []) { this.children.forEach((c) => { out.push(c); c.all(out); }); return out; }
    querySelectorAll() { return this.all().filter((n) => (n.tag === 'a' && n.href) || n.tag === 'button'); }
    focus() { fdoc.activeElement = this; }
    find(cls) { return this.all().find((n) => n.className.split(' ').includes(cls)); }
}
const fdoc = {
    body: new El('body'), activeElement: null, keys: [],
    createElement(tag) { const e = new El(tag); if (tag === 'canvas') { e.getContext = () => fakeCtx().ctx; e.toBlob = (cb) => cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })); } return e; },
    addEventListener(t, fn) { if (t === 'keydown') this.keys.push(fn); },
    removeEventListener(t, fn) { this.keys = this.keys.filter((f) => f !== fn); },
    contains(n) { return this.body.contains(n); },
    press(key, extra) { this.keys.slice().forEach((f) => f(Object.assign({ key, preventDefault() {}, stopPropagation() {} }, extra))); }
};

async function withDom(nav, fn) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const revoked = [], realRevoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (u) => { revoked.push(u); };
    global.document = fdoc;
    Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
    fdoc.body.children = []; fdoc.body.cls.clear(); fdoc.keys = [];
    try { await fn(revoked); } finally {
        delete global.document; URL.revokeObjectURL = realRevoke;
        if (saved) Object.defineProperty(globalThis, 'navigator', saved); else delete globalThis.navigator;
    }
}

test('j) モーダル: dialog 属性・プレビュー・保存・二重に開かない・Esc/背景/閉じるで閉じて後始末', async () => {
    await withDom({}, async (revoked) => {
        const opener = new El('button'); fdoc.body.appendChild(opener); opener.focus();
        const p = StageShareUI.open({ result: { ...kin114, key: '../a b1' }, themeId: 'pop', brand: '山田' });
        const overlay = fdoc.body.children[fdoc.body.children.length - 1];
        const panel = overlay.find('share-panel');
        assert.equal(panel.attrs.role, 'dialog', 'dialog は初期フォーカス先の panel に付ける');
        assert.equal(panel.attrs['aria-modal'], 'true');
        assert.equal(overlay.attrs.role, undefined, 'overlay は背景だけ（dialog が二重にならない）');
        const title = overlay.find('share-title');
        assert.equal(panel.attrs['aria-labelledby'], title.id);
        assert.equal(title.textContent, '結果カード画像');
        assert.equal(overlay.find('share-status').textContent, '画像を作っています…');
        assert.ok(fdoc.body.classList.contains('share-lock'));
        await StageShareUI.open({ result: kin114 });            // 二重に開かない
        assert.equal(fdoc.body.children.filter((c) => c.className === 'share-overlay').length, 1);
        await p;
        const img = overlay.find('share-img'), save = overlay.find('share-btn-primary');
        assert.ok(img.src.startsWith('blob:') && !img.hidden);
        assert.equal(img.alt, kin114.badge + ' ' + kin114.title + ' の結果カード');
        assert.equal(save.attrs.download, 'maya-kin-ab1.png', '英数字だけのファイル名');
        assert.equal(save.href, img.src);
        assert.equal(overlay.find('share-status').hidden, true);
        assert.match(overlay.find('share-hint').textContent, /長押し/);
        assert.equal(overlay.all().filter((n) => n.textContent === 'シェアする')[0].hidden, true, 'canShare が無ければ出さない');
        const btns = overlay.querySelectorAll();
        fdoc.activeElement = btns[btns.length - 1]; fdoc.press('Tab');   // 最後 → 最初へ戻る
        assert.equal(fdoc.activeElement, btns[0]);
        fdoc.press('Escape');
        assert.ok(!fdoc.body.contains(overlay));
        assert.deepEqual(revoked, [img.src]);
        assert.ok(!fdoc.body.classList.contains('share-lock'));
        assert.equal(fdoc.activeElement, opener, '開く前の要素にフォーカスを戻す');
        assert.equal(fdoc.keys.length, 0);
        StageShareUI.close();                                    // 閉じ済みでも安全
        // 背景タップで閉じる / 閉じるボタンで閉じる
        await StageShareUI.open({ result: kin114 });
        const o2 = fdoc.body.children[fdoc.body.children.length - 1];
        o2.find('share-panel').fire('click');                    // パネル内のタップでは閉じない
        assert.ok(fdoc.body.contains(o2));
        o2.fire('click');
        assert.ok(!fdoc.body.contains(o2));
        await StageShareUI.open({ result: kin114 });
        const o3 = fdoc.body.children[fdoc.body.children.length - 1];
        o3.find('share-btn-ghost').fire('click');
        assert.ok(!fdoc.body.contains(o3));
    });
});

test('k) モーダル: シェアは canShare が true のときだけ。キャンセルは無視、失敗は案内、生成失敗は文言を出す', async () => {
    const shared = [];
    let reject = null;
    const nav = { canShare: (d) => d.files.length === 1, share: async (d) => { shared.push(d); if (reject) throw reject; } };
    await withDom(nav, async () => {
        await StageShareUI.open({ result: kin114, themeId: 'tarot' });
        const overlay = fdoc.body.children[0];
        const share = overlay.all().find((n) => n.textContent === 'シェアする');
        assert.equal(share.hidden, false);
        share.fire('click'); await new Promise((r) => setImmediate(r));
        assert.equal(shared.length, 1);
        assert.equal(shared[0].files[0].type, 'image/png');
        assert.match(shared[0].files[0].name, /^maya-kin-114\.png$/);
        reject = Object.assign(new Error('x'), { name: 'AbortError' });
        share.fire('click'); await new Promise((r) => setImmediate(r));
        assert.equal(overlay.find('share-status').hidden, true, 'キャンセルは無視');
        reject = new Error('boom');
        share.fire('click'); await new Promise((r) => setImmediate(r));
        assert.equal(overlay.find('share-status').hidden, false);
        StageShareUI.close();
        // 生成に失敗
        const makeCanvas = fdoc.createElement;
        fdoc.createElement = (tag) => { const e = makeCanvas.call(fdoc, tag); if (tag === 'canvas') e.getContext = () => null; return e; };
        try {
            await StageShareUI.open({ result: kin114 });
            const o = fdoc.body.children[0];
            assert.equal(o.find('share-status').textContent, '画像を作れませんでした。もう一度お試しください。');
            assert.equal(o.find('share-status').hidden, false);
            assert.equal(o.find('share-img').hidden, true);
        } finally { fdoc.createElement = makeCanvas; StageShareUI.close(); }
    });
});

test('l) 新規ファイルの検査: 500行以内・DOM/外部接続/乱数/禁止名を使わない', () => {
    const js = ['stage-sharecard-themes.js', 'stage-sharecard-pop.js', 'stage-sharecard.js', 'stage-share-ui.js', 'stage-sharecard-chrono.js'].map((n) => 'js/stage/' + n);
    [...js, 'css/stage/share.css', 'tests/stage-sharecard.test.js'].forEach((f) => {
        const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').length;
        assert.ok(lines <= 500, `${f} が ${lines} 行`);
    });
    js.forEach((f) => {
        const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
        assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(src), f + ': HTML文字列を使わない');
        assert.ok(!/calculateKin|KIN_DESCRIPTIONS|KIN_QUOTES_260|isGapKin/.test(src), f + ': 計算側の名前を書かない');
        assert.ok(!/Math\.random|Date\.now|new Date/.test(src), f + ': 乱数・時刻を使わない（固定シード）');
        assert.ok(!/fetch\(|XMLHttpRequest|https?:\/\/|new Image|\.src\s*=\s*['"]/.test(src.replace(/\.src = st\.url/g, '')), f + ': 外部ファイル・接続を使わない');
        assert.ok(!/\.details\b|birth/i.test(src.replace(/details は(見ない|使わない)/g, '')), f + ': details・生年月日を扱わない');
    });
    const themes = fs.readFileSync(path.join(ROOT, js[0]), 'utf8') + fs.readFileSync(path.join(ROOT, js[1]), 'utf8');
    assert.equal((themes.match(/\.fillText\(/g) || []).length, 1, 'fillText は共通の U.text 経由の1か所だけ（maxWidth を必ず渡す）');
    assert.equal((themes.match(/\.strokeText\(/g) || []).length, 1, 'strokeText も U.stext 経由の1か所だけ');
});

test('m) 本文と見出し直下の一言が途中で切れない: 溢れるときは「。」までの文だけを出す（5テーマ x 全260KIN）', () => {
    // fitMessage: 1行8字・最大3行のとき、収まる文までで止める
    const f = fakeCtx();
    f.ctx.font = '10px x';
    const fit = (text, w, n) => StageShareCard.fitMessage(f.ctx, text, w, n);
    assert.deepEqual(fit('あいうえお。かきくけこ。', 80, 3), ['あいうえお。かき', 'くけこ。']);   // 全部収まる
    assert.deepEqual(fit('あいうえお。かきくけこさしすせそ。', 80, 2), ['あいうえお。']);      // 2文目は入らない → 1文目だけ
    const lone = fit('あいうえおかきくけこさしすせそたちつてと。', 80, 2);                    // 1文目すら入らない → 従来どおり「…」
    assert.equal(lone.length, 2);
    assert.ok(lone[1].endsWith('…'));
    // 文の区切り: 「」の中の「。」では切らず、「！」「？」で終わる文も区切りにする
    const split = (t) => StageShareCard.splitSentences(t);
    assert.deepEqual(split('彼は「行く。」と言いました。次です。'), ['彼は「行く。」と言いました。', '次です。']);
    assert.deepEqual(split('すごい！本当ですか？はい。'), ['すごい！', '本当ですか？', 'はい。']);
    assert.deepEqual(split('「なぜ？」と考えます。続き'), ['「なぜ？」と考えます。', '続き']);
    assert.deepEqual(fit('あいうえお！かきくけこ！', 80, 1), ['あいうえお！']);                   // ！で終わる文も区切り
    const inBracket = fit('あ「いう。えお」かきくけこ。', 80, 1);                                   // 「」の中の。では区切らない → 1文目すら入らず「…」
    assert.equal(inBracket.length, 1);
    assert.ok(inBracket[0].endsWith('…') && !inBracket[0].includes('あ「いう。」'));
    assert.deepEqual(fit('あ「いう。えお」か。きくけこ。', 120, 1), ['あ「いう。えお」か。']);   // 「」を閉じた「。」で切る
    // 4テーマ x 全260KIN: 「…」で切れた行が無く、本文は「。」で終わる
    for (const themeId of THEMES) {
        for (const { r } of ALL.values()) {
            const texts = drawFake(r, { themeId }).fills().map((t) => t.text);
            assert.ok(!texts.some((t) => t.endsWith('…')), `${themeId} KIN ${r.key}: 「…」で切れている`);
            let acc = '';
            for (const t of texts.slice(texts.findIndex((x) => x.length > 5 && r.message.startsWith(x)))) {
                if (r.message.startsWith(acc + t)) acc += t; else break;
            }
            assert.ok(acc.endsWith('。'), `${themeId} KIN ${r.key}: 本文が文の途中で終わっている "${acc}"`);
            assert.ok(texts.join('').includes(r.lead), `${themeId} KIN ${r.key}: 見出し直下の一言が欠けている`);
        }
    }
});

test('n) ポップ: 本体とお揃いの新デザイン（旧パステルの色を使わない）、レア度4種・色違いの紋章でも枠内、register は上書きしない', () => {
    const src = fs.readFileSync(path.join(ROOT, 'js/stage/stage-sharecard-pop.js'), 'utf8');
    ['#2b2e4a', '#d92b4b', '#f4be37', '#fffdf9', '#fbf1df', '#f0d8b8', '#fff6e6', '#fff6dc'].forEach((c) => assert.ok(src.includes(c), 'ポップの色が無い ' + c));
    ['#4a3a66', '#e8458f', '#ffd6ea', '#ffe3f1', '#fff3fa', '#ffc4de'].forEach((c) => assert.ok(!src.includes(c), '旧デザインの色が残っている ' + c));
    assert.equal(StageShareThemes.get('pop').id, 'pop');
    const pop = StageShareThemes.get('pop');
    StageShareThemes.register('pop', { id: 'hijack' });       // すでにあるテーマは上書きしない
    StageShareThemes.register('nope', { id: 'nope' });        // 知らない id は足さない
    assert.equal(StageShareThemes.get('pop'), pop);
    assert.equal(StageShareThemes.get('nope').id, 'tarot');
    assert.deepEqual(StageShareThemes.ids(), THEMES);
    for (const rank of ['R', 'SR', 'SSR', 'UR', 'X', 'LONGRANK']) {
        for (const key of ['114', '6', '89', '167', '180']) {
            const r = JSON.parse(JSON.stringify(ALL.get(key).r));
            r.rarity.rank = rank;
            const f = drawFake(r, { themeId: 'pop', brand: '山田サロン' });
            assertInside(f, `pop ${rank} KIN ${key}`);
            assert.ok(!f.fills().some((x) => x.text === rank || RANK_RE.test(x.text) || x.text.includes('LONG')), `pop ${rank}: レア度を描いている`);
        }
    }
    // 下のタグ（黒KIN など）とフッターは重ならない: 最後の本文・チップ・タグの文字よりフッターが下にある
    const f = drawFake(kin114, { themeId: 'pop', brand: '山田サロン' }), fills = f.fills();
    const foot = fills.find((t) => t.text === '提供 山田サロン'), tag = fills.find((t) => t.text === '絶対拡張KIN');
    assert.ok(foot && tag && foot.y - tag.y >= 110, `タグとフッターの間が狭い (${foot && tag ? foot.y - tag.y : '?'})`);
});

test('o) ポップ: 260KIN x 4ランク（屋号つき）で、最後のブロックの下端は zone.bottom+8 以内、フッターの点まで 30px 以上あく。本文が2行まで削られるカードを増やさない', () => {
    const T = StageShareThemes.get('pop'), DOT_TOP = 1662 - 9;   // paintFooter の点（中心 y=1662・半径 9）の上端
    assert.ok(fs.readFileSync(path.join(ROOT, 'js/stage/stage-sharecard-pop.js'), 'utf8').includes('1662, 9'), 'フッターの点の位置が変わったらこの検査も直す');
    assert.ok(T.zone.bottom >= 1610 && T.zone.bottom <= DOT_TOP - 30, 'zone.bottom=' + T.zone.bottom);
    let worstGap = Infinity, short = 0;
    for (const { r } of ALL.values()) {
        for (const rank of ['R', 'SR', 'SSR', 'UR']) {
            const rr = JSON.parse(JSON.stringify(r)); rr.rarity.rank = rank;
            const info = StageShareCard.draw(fakeCtx().ctx, rr, { themeId: 'pop', brand: '山田サロン' });
            assert.ok(info.bottom <= T.zone.bottom + 8, `pop ${rank} KIN ${r.key}: 最後のブロックの下端 ${info.bottom} が zone.bottom+8 を超える`);
            assert.ok(DOT_TOP - info.bottom >= 30, `pop ${rank} KIN ${r.key}: フッターの点との間隔が狭い (${DOT_TOP - info.bottom})`);
            worstGap = Math.min(worstGap, DOT_TOP - info.bottom);
            if (info.msgLines <= 2) short++;
        }
    }
    assert.ok(worstGap >= 30);
    assert.ok(short < 40, '本文が2行まで削られたカードが多い: ' + short);
});
