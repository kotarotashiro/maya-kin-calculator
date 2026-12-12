/**
 * ポップガチャ 3D のテスト（外部接続なし）。登録・色の整え方・メダルの文字の当てはめ・落下の動き・CSS 版（3D が使えない／途中で失敗）・静的な検査。
 * 3D の play() は tests/stage-pop3d-play.test.js、通しは tests/stage-pop-flow.test.js。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { makeCssWorld, flush } = require('./helpers/pop-world');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// DOM も THREE も無い状態で読み込めること（登録時に触らない）
const bare = { console };
bare.globalThis = bare;
vm.createContext(bare);
['js/stage/stage-contract.js', 'js/stage/stage-effects.js', 'js/stage/themes/pop-3d-medal.js', 'js/stage/themes/pop-3d-motion.js', 'js/stage/themes/pop-3d-crowd.js', 'js/stage/themes/pop-3d.js', 'js/stage/themes/pop.js']
    .forEach((f) => vm.runInContext(read(f), bare, { filename: f }));
const P = bare.StagePopMedal;

test('a) pop は DOM・THREE なしで登録でき、id・duration 7000・待機あり・名前は今のまま', () => {
    const t = bare.StageThemes.get('pop');
    assert.ok(t);
    assert.equal(t.id, 'pop');
    assert.equal(t.duration, 7000);
    assert.equal(t.holdsForTap, true);
    assert.equal(t.label, 'ポップガチャ');
    assert.equal(t.shortLabel, 'ガチャ');
    assert.equal(typeof t.play, 'function');
    assert.equal(typeof bare.StagePop3D.isSupported, 'function');
    assert.equal(bare.StagePop3D.DURATION, 7000);
    assert.equal(bare.StagePop3DMotion.DURATION, 7000, '3D の時刻表と同じ');
    assert.equal(bare.StagePopFallback.DURATION, 7000);
});

test('b) THREE や素材が無ければ isSupported は false（例外も出さない）', () => {
    assert.equal(bare.StagePop3D.isSupported(), false);
    const w = { document: {}, THREE: {}, StagePopMedal: P };
    w.globalThis = w; vm.createContext(w);
    vm.runInContext(read('js/stage/themes/pop-3d.js'), w);
    assert.equal(w.StagePop3D.isSupported(), false, 'StagePopTextures が無い');
});

test('c) 色の整え方: 赤→コーラルレッド、青→スカイブルー、黄→サンフラワーイエロー、白・灰・不正な値→パールホワイト（ごく淡いラベンダー）＋金の縁', () => {
    const red = P.candyColor('#e74c3c'), blue = P.candyColor('#2980b9'), yel = P.candyColor('#d4ac0d');
    assert.equal(red.hex, '#ff4558'); assert.equal(blue.hex, '#1ea7f2'); assert.equal(yel.hex, '#ffbb1c');
    [red, blue, yel].forEach((c) => assert.equal(c.pearl, false));
    assert.equal(yel.ink, '#2b2e4a', '明るい黄色のラベルの字は濃いインディゴ');
    assert.equal(red.ink, '#ffffff');
    ['#7f8c8d', '#ffffff', 'nope', undefined].forEach((v) => {
        const c = P.candyColor(v);
        assert.equal(c.pearl, true, String(v));
        assert.equal(c.hex, '#ebe5f5');
        assert.equal(c.pill, '#e5b94c', '金の縁');
    });
    const green = P.candyColor('#2ecc71');
    assert.match(green.hex, /^#[0-9a-f]{6}$/);
    assert.equal(green.pearl, false);
});

test('d) 字の当てはめ: 長い名前ほど字が小さくなる。収まらなければ2行。noWrap なら縮めるだけ', () => {
    const g = { font: '', measureText(s) { const m = /(\d+)px/.exec(this.font); return { width: Array.from(s).length * Number(m[1]) }; } };
    const short = P.fitLines(g, '赤い月', 'x', 600, 150, 56);
    const long = P.fitLines(g, '白い世界の橋渡し', 'x', 600, 150, 56);
    const longer = P.fitLines(g, '宇宙の同時にすべてを見渡す者', 'x', 600, 150, 56);
    assert.equal(short.size, 150 - ((150 - 150) % 2));
    assert.ok(long.size < short.size && long.lines.length === 1);
    assert.equal(longer.lines.length, 2, '2行に分かれる');
    assert.ok(longer.size >= 56 * 0.8);
    const nw = P.fitLines(g, '宇宙の同時にすべてを見渡す者', 'x', 600, 150, 56, true);
    assert.equal(nw.lines.length, 1);
    assert.equal(nw.size, 56, 'noWrap は最小サイズまで縮めるだけ');
});

/** 文字を描く記録だけする偽の Canvas で drawFront を動かす */
function drawWith(result) {
    const rec = { text: [], fonts: [] };
    const g = new Proxy({ font: '' }, {
        get: (t, k) => {
            if (k in t) return t[k];
            if (k === 'measureText') return (s) => ({ width: Array.from(String(s)).length * Number(/(\d+)px/.exec(t.font)[1]) * 0.95 });
            if (k === 'fillText') return (s, x, y, mw) => { rec.text.push([s, mw]); rec.fonts.push(t.font); };
            return () => ({ addColorStop() {} });
        },
        set: (t, k, v) => { t[k] = v; return true; }
    });
    const w = { document: { createElement: () => ({ width: 0, height: 0, getContext: () => g }) } };
    w.globalThis = w; vm.createContext(w);
    vm.runInContext(read('js/stage/themes/pop-3d-medal.js'), w);
    const cv = w.StagePopMedal.drawFront(null, result, w.StagePopMedal.candyColor('#e74c3c'), []);
    return { rec, cv };
}
const sizeOf = (rec, text) => Number(/(\d+)px/.exec(rec.fonts[rec.text.findIndex((x) => x[0] === text)])[1]);

test('e) メダルの文字: バッジ・名前・音を fillText だけで 1024x1024 に描く。長い名前は小さくなり、最大幅（円の中）を渡す', () => {
    const a = drawWith({ badge: 'KIN 260', title: '赤い月', subtitle: '磁気の音' });
    assert.equal(a.cv.width, 1024); assert.equal(a.cv.height, 1024);
    const texts = a.rec.text.map((x) => x[0]);
    assert.ok(texts.includes('KIN 260') && texts.includes('赤い月') && texts.includes('磁気の音'));
    const b = drawWith({ badge: 'KIN 260', title: '白い世界の橋渡しをする者', subtitle: '磁気の音' });
    const longLines = b.rec.text.map((x) => x[0]).filter((x) => /橋|者|白い/.test(x));
    assert.ok(longLines.length >= 1);
    const sa = sizeOf(a.rec, '赤い月'), sb = sizeOf(b.rec, longLines[0]);
    assert.ok(sb < sa, `長い名前のほうが小さい: ${sb} < ${sa}`);
    b.rec.text.filter((x) => x[1] !== undefined).forEach((x) => assert.ok(x[1] <= 600, '描画の最大幅は円の中: ' + x[1]));
    assert.ok(b.rec.text.every((x) => typeof x[0] === 'string'));
});

test('f) 落下の動き: 1.0 秒に落ち始め、1.38 秒に着地。3回弾んで（大・中・小）2.0 秒に止まる。落とし始めは高い所', () => {
    const f = bare.StagePop3D.fallHeight, T = bare.StagePop3DMotion.T;
    assert.ok(f(0, 6) === 6 && f(T.drop, 6) === 6, '落ち始める前は高い所');
    assert.ok(f(1.2, 6) < 6 && f(1.2, 6) > 0);
    assert.ok(Math.abs(f(T.land, 6)) < 1e-9);
    const hops = [[T.land, T.bounce2], [T.bounce2, T.bounce3], [T.bounce3, T.shake]].map(([a, b]) => { let m = 0; for (let t = a; t < b; t += 0.005) m = Math.max(m, f(t, 6)); return m; });
    assert.ok(hops[0] > 0.55 && hops[0] > hops[1] * 2 && hops[1] > hops[2] * 2 && hops[2] > 0.05, '大 → 中 → 小: ' + hops.join(' '));
    [T.bounce2, T.bounce3].forEach((x) => assert.ok(Math.abs(f(x, 6)) < 1e-9, '着地で 0'));
    assert.equal(f(T.shake, 6), 0);
    assert.equal(f(3, 6), 0);
});

// ---------- CSS 版 ----------
const settle = (p) => { const o = { v: undefined, done: false }; p.then((v) => { o.done = true; o.v = v; }, (e) => { o.done = true; o.err = e; }); return o; };
const waitFor = async (cond) => { for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 2)); await flush(); };
const BTN_TEXT = 'タップして結果をみる';

test('g) CSS 版（3D が使えない）: 段取りどおり落下→揺れ→開封→景品。holdBegin があれば待機（ボタン・pp-hold-btn）。タップで 450ms フェードして終わる', async () => {
    const C = makeCssWorld();
    let begun = 0;
    const ctx = C.mkCtx(new AbortController().signal, () => { begun++; });
    const done = settle(C.sb.StageThemes.get('pop').play(ctx));
    await waitFor(() => begun);
    assert.equal(begun, 1);
    assert.equal(C.w.warns.length, 0, 'THREE が無いだけなら警告は出さない');
    assert.deepEqual(ctx.calls.filter((x) => !/^burst/.test(x)), ['crank', 'crank', 'gachan', 'pon', 'pon', 'pon', 'shake', 'picopico', 'shake', 'picopico', 'shake', 'picopico', 'koto', 'swell', 'pon', 'fanfare'], 'フェイント（止まる）の間は音なし');
    const wrap = ctx.stageEl.children[0];
    ['is-drop', 'is-open', 'is-prize', 'is-hold'].forEach((k) => assert.ok(wrap.classes.has(k), k));
    ['is-shake1', 'is-shake2', 'is-shake3', 'is-feint', 'is-tilt', 'is-swell'].forEach((k) => assert.equal(wrap.classes.has(k), false, k + ' は開いたら外れる'));
    const btn = wrap.children.find((k) => k.tagName === 'BUTTON');
    assert.ok(btn && btn.textContent === BTN_TEXT && /pp-hold-btn/.test(btn.className));
    assert.equal(wrap.children.find((k) => /pp-caption/.test(k.className)).classes.has('is-hide'), true, '待機に入ったら字幕は消す');
    assert.equal(done.done, false, '待機中は終わらない');
    C.sb.performance.now = () => 1e9; // 猶予（300ms）を過ぎたことにする
    await C.fire('click', { target: { closest: () => null } });
    await waitFor(() => done.done);
    assert.equal(done.done, true);
    assert.ok(wrap.classes.has('is-leave'));
    assert.equal(wrap.children.includes(btn), false, '終わったらボタンは除かれる');
    assert.equal((C.w.docL.click || []).length, 0, 'リスナーが外れる');
});

test('h) CSS 版: holdBegin が無ければ（低モーション相当）待機せず従来どおり終わる。待機中のスキップはすぐ抜ける', async () => {
    const C = makeCssWorld();
    const ctx = C.mkCtx(new AbortController().signal, null);
    await C.sb.StageThemes.get('pop').play(ctx);
    assert.equal(ctx.stageEl.children[0].children.some((k) => k.tagName === 'BUTTON'), false);
    assert.equal((C.w.docL.click || []).length, 0);
    const ac = new AbortController();
    let begun = 0;
    const c2 = C.mkCtx(ac.signal, () => { begun++; });
    const o = settle(C.sb.StageThemes.get('pop').play(c2));
    await waitFor(() => begun);
    ac.abort(); await waitFor(() => o.done);
    assert.equal(o.done, true);
    assert.equal(c2.stageEl.children[0].children.some((k) => k.tagName === 'BUTTON'), false);
    assert.equal((C.w.docL.click || []).length, 0);
});

test('i) 3D が途中で失敗（renderer が作れない）したら、警告を出して CSS 版へ。最後は景品が出る', async () => {
    const THREE = { WebGLRenderer: class { constructor() { throw new Error('no webgl'); } } };
    const C = makeCssWorld({ THREE, StagePopTextures: Object.freeze({ medal: 'x', bgStudio: 'y' }) });
    const orig = C.mkEl;
    C.sb.document.createElement = (t) => {
        const e = orig(t);
        if (t === 'canvas') e.getContext = () => ({ getExtension: () => ({ loseContext() {} }) });
        return e;
    };
    const ctx = C.mkCtx(new AbortController().signal, null);
    await C.sb.StageThemes.get('pop').play(ctx);
    assert.equal(C.w.warns.length, 1);
    assert.match(C.w.warns[0], /pop 3D failed/);
    assert.ok(ctx.calls.includes('fanfare'), 'CSS 版が最後まで動く');
    assert.equal(ctx.stageEl.children.length, 1);
    assert.ok(ctx.stageEl.children[0].classes.has('is-prize'));
});

test('j) CSS 版: 残り時間が少なければ景品をすぐ見せ、待機へ進む', async () => {
    const C = makeCssWorld();
    let begun = 0;
    const ac = new AbortController();
    const ctx = C.mkCtx(ac.signal, () => { begun++; });
    const o = settle(C.sb.StagePopFallback.playCss(ctx, 6500));
    await waitFor(() => begun);
    assert.equal(begun, 1);
    const wrap = ctx.stageEl.children[0];
    assert.ok(wrap.classes.has('is-open') && wrap.classes.has('is-prize') && wrap.classes.has('is-fast'));
    assert.equal(o.done, false);
    ac.abort(); await waitFor(() => o.done);
    assert.equal((C.w.docL.click || []).length, 0);
});

// ---------- 静的な検査 ----------
test('k) 静的: 新しいファイルは 500 行以内・innerHTML や外部通信を使わない。タロットの待機は文言とクラスを変えられる', () => {
    ['js/stage/themes/pop-3d.js', 'js/stage/themes/pop-3d-medal.js', 'js/stage/themes/pop-3d-motion.js', 'js/stage/themes/pop-3d-crowd.js', 'js/stage/themes/pop.js', 'tests/stage-pop-acts.test.js', 'css/stage/theme-pop-play.css', 'tests/stage-pop3d.test.js',
        'tests/stage-pop3d-play.test.js', 'tests/stage-pop-flow.test.js', 'tests/helpers/pop-world.js'].forEach((f) => {
        const s = read(f);
        assert.ok(s.split('\n').length <= 500, f + ' は 500 行以内');
        if (/^js\//.test(f)) {
            assert.equal(/innerHTML|fetch\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\//.test(s), false, f + ' に innerHTML や外部通信がある');
        }
    });
    const hold = read('js/stage/themes/tarot-3d-hold.js');
    assert.match(hold, /opts\.label/);
    assert.match(hold, /opts\.btnClass/);
    assert.match(hold, /'tr-hold-btn'/, '省略時はタロットのクラスのまま');
});

test('l) 静的: stage.html は素材・3D 部品を pop.js の前に、CSS を theme-pop.css の次に読む。配布ZIP は css/stage と js/stage を丸ごと入れる', () => {
    const html = read('stage.html');
    const at = (s) => html.indexOf(s);
    assert.ok(at('assets/pop-textures.js" defer') > at('assets/tarot-textures.js'));
    assert.ok(at('themes/pop-3d-medal.js') > at('themes/tarot.js') && at('themes/pop-3d-medal.js') < at('themes/pop-3d-motion.js') && at('themes/pop-3d-motion.js') < at('themes/pop-3d.js') && at('themes/pop-3d-crowd.js') < at('themes/pop-3d.js') && at('themes/pop-3d.js') < at('themes/pop.js'));
    assert.ok(at('themes/tarot-3d-hold.js') < at('themes/pop-3d.js'), '待機の部品は 3D より前');
    assert.ok(at('css/stage/theme-pop-play.css') > at('css/stage/theme-pop.css') && at('css/stage/theme-pop-play.css') < at('css/stage/theme-fever.css'));
    const zip = read('scripts/build-stage-zip.mjs');
    ['"css/stage"', '"js/stage"', '"js/vendor"'].forEach((k) => assert.ok(zip.includes(k), k));
});

test('m) 静的: theme-pop-play.css は演出まわり。待機ボタン（focus-visible・押し込み・reduced-motion）・字幕・CSS 版の規則がある', () => {
    const css = read('css/stage/theme-pop-play.css');
    assert.match(css, /\.pp-hold-btn \{[^}]*2px solid #2b2e4a/);
    assert.match(css, /\.pp-hold-btn:focus-visible/);
    assert.match(css, /\.pp-hold-btn\.is-abs \{ position: absolute; left: 50%; bottom: 1%/);
    assert.match(css, /body\[data-theme="pop"\] \.tr-holding \{ cursor: pointer; touch-action: manipulation; \}/);
    assert.match(css, /\.pp3d-caption/);
    assert.match(css, /\.pp3d-canvas/);
    assert.match(css, /prefers-reduced-motion: reduce/);
    ['pp-wrap', 'pp-capsule', 'pp-half', 'pp-top', 'pp-bot', 'pp-prize', 'pp-p-badge', 'pp-p-name', 'pp-p-sub', 'pp-caption'].forEach((k) => assert.ok(css.includes('.' + k), k));
    ['ppDrop', 'ppShake', 'ppPrize'].forEach((k) => assert.ok(css.includes('@keyframes ' + k), k));
});
