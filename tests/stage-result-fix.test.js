/**
 * 結果ページの演出のレビュー指摘への対応の試験（先読み・保険・背景の負荷・テストの穴）。
 * 偽の DOM・時計・rAF の上で本物の stage-result-*.js を動かす（外部接続なし）。tests/helpers/result-world.js
 * 静的な検査（CSS・LEAVE_MS）もここ。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeEnv, read, flush, RESULT } = require('./helpers/result-world');

const THEMES = ['chrono', 'tarot', 'pop'];
async function go(E, o) {
    E.fx().capture();
    const r = E.fx().enter(Object.assign({ result: RESULT, themeId: 'chrono' }, o));
    await flush();
    return r;
}
const stripCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const heroTilt = (hero) => hero.children[hero.children.length - 1].children[0].children[0]; // hero > fly > bob > tilt

// ---- A. つなぎ: 先読み・待ちなし ----
test('u1) 先読み: 待機に入った時の prepare で画像とフォントを読み始め、結果ページでは読み直さずに、入った瞬間（時計を進めずに）ヒーローが描かれる', async () => {
    for (const id of THEMES) {
        const E = makeEnv();
        assert.equal(E.fx().prepare({ result: RESULT, themeId: id }), true, id);
        await flush();
        assert.deepEqual(E.w.loads.map((x) => x.what).sort(), ['fonts', 'image'], id + ': 待機のうちに読む');
        assert.equal(E.w.heroEls().length, 0, '先読みでは DOM を触らない');
        assert.equal(E.w.draws.length, 0, '先読みでは描かない（大きさは結果ページで測ってから）');
        await go(E, { themeId: id });
        assert.equal(E.w.loads.length, 2, id + ': 結果ページでは読み直さない');
        const h = E.w.heroEls()[0];
        assert.ok(h.classList.contains('is-ready') && h.classList.contains('is-fly'), id + ': 時計を進めなくても、入った瞬間に描けている');
        assert.equal(E.w.draws.length, 1);
        assert.equal(E.sb.StageResultHero.create({ kind: id, result: RESULT }).kind, id, '2回目の create は先読みが無くても動く');
    }
});

test('u2) 先読みは、違う結果・違うテーマ・離れたあとには使わず、捨てる（読み込み中なら止める）。prepare が無い・失敗しても今までどおり', async () => {
    // 違う結果
    let E = makeEnv();
    E.fx().prepare({ result: RESULT, themeId: 'chrono' });
    const sig = E.w.loads.find((x) => x.what === 'image').signal;
    const other = JSON.parse(JSON.stringify(RESULT));
    await go(E, { result: other });
    assert.equal(E.w.loads.filter((x) => x.what === 'image').length, 2, '違う結果の先読みは使わず、読み直す');
    assert.equal(sig.aborted, true, '使わなかった先読みは止める');
    assert.equal(E.w.heroEls().length, 1);
    // 違うテーマ
    E = makeEnv();
    E.fx().prepare({ result: RESULT, themeId: 'chrono' });
    await go(E, { themeId: 'pop' });
    assert.equal(E.w.loads.filter((x) => x.id === 'pop').length, 2, '違うテーマの先読みは使わず、読み直す');
    assert.equal(E.w.draws.length, 1);
    // 離れたら捨てる
    E = makeEnv();
    E.fx().prepare({ result: RESULT, themeId: 'tarot' });
    const sig2 = E.w.loads.find((x) => x.what === 'image').signal;
    E.fx().leave();
    assert.equal(sig2.aborted, true, 'leave で先読みを捨てる');
    await go(E, { themeId: 'tarot' });
    assert.equal(E.w.loads.filter((x) => x.what === 'image').length, 2, '捨てたものは使わない');
    // 次の prepare が前を捨てる
    E = makeEnv();
    E.fx().prepare({ result: RESULT, themeId: 'chrono' });
    const sig3 = E.w.loads.find((x) => x.what === 'image').signal;
    E.fx().prepare({ result: other, themeId: 'chrono' });
    assert.equal(sig3.aborted, true);
    // 使ったあとの先読みは残らない（結果ページを離れても、止める対象が残らない）
    E = makeEnv();
    E.fx().prepare({ result: RESULT, themeId: 'pop' });
    await go(E, { themeId: 'pop' });
    E.fx().leave();
    assert.equal(E.sb.StageResultHero.discard(), undefined);
    // 部品が無い・壊れている・結果が無い
    const N = makeEnv();
    N.sb.StageResultHero = undefined;
    assert.equal(N.fx().prepare({ result: RESULT, themeId: 'chrono' }), false);
    const F = makeEnv();
    F.sb.StageChronoFace.loadImage = () => { throw new Error('boom'); };
    F.sb.StageChronoFace.loadFonts = () => { throw new Error('boom'); };
    assert.doesNotThrow(() => F.fx().prepare({ result: RESULT, themeId: 'chrono' }));
    await go(F);
    assert.equal(F.w.heroEls().length, 1, '読み込みが同期的に壊れても、代わりの絵で出る');
    assert.equal(F.fx().prepare(null), false);
    assert.equal(F.fx().prepare({ themeId: 'chrono' }), false);
    assert.equal(F.fx().prepare({ result: RESULT, themeId: 'nope' }), false);
});

test('u3) 待ちなし: 結果ページの CSS は、主役が出た瞬間から完全に見える（opacity を動かす入りも、動き出しの待ちも無い）。主役が消える LEAVE_MS は短い', () => {
    const css = stripCss(read('css/stage/result-fx.css'));
    assert.equal(/rfxHeroIn/.test(css), false, '主役を薄い状態から入れない');
    const fly = css.match(/\.rfx-hero\.is-fly \.rfx-hero-fly\s*\{([^}]*)\}/);
    assert.ok(fly, 'is-fly の規則');
    const times = [...fly[1].matchAll(/(?:^|\s)(\d*\.?\d+)(m?s)\b/g)];
    assert.equal(times.length, 1, '時間は動きの長さだけ（待ち時間なし）: ' + fly[1]);
    const kf = css.match(/@keyframes rfxFly\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/);
    assert.ok(kf && !/opacity/.test(kf[1]), '飛ぶ動きは transform だけ（透明から始めない）');
    assert.equal(/\.rfx-hero-tilt\s*\{[^}]*animation/.test(css) || /is-fly[^{]*rfx-hero-tilt\s*\{/.test(css), false);
    const hold = read('js/stage/themes/tarot-3d-hold.js');
    const ms = Number(hold.match(/const LEAVE_MS = (\d+)/)[1]);
    assert.ok(ms <= 250 && ms >= 120, '待機の画が消える時間: ' + ms);
    // CSS 版の待機の「抜ける」フェードも同じ長さ（長いと、結果ページが出てもフェードが残る・短く切られてぶつっと消える）
    ['css/stage/theme-chrono-play.css', 'css/stage/theme-pop-play.css', 'css/stage/theme-tarot.css'].forEach((f) => {
        const m = stripCss(read(f)).match(/\.(?:ch|pp|tr)-wrap\.is-leave\s*\{([^}]*)\}/);
        assert.ok(m, f);
        const sec = Number((m[1].match(/(\d*\.\d+|\d+)s\b/) || [])[1]);
        assert.ok(Math.abs(sec * 1000 - ms) <= 30, f + ': ' + sec + 's と LEAVE_MS ' + ms);
    });
});

// ---- B. IntersectionObserver が知らせないときの保険 ----
test('u4) 下のほう: observer が一度も知らせないときは約3.5秒後に全部出る（透明のまま残らない）。知らせた要素（画面の外）はそのまま。離れるとタイマーも消える', async () => {
    const E = makeEnv();
    E.w.els['rc-brand'].hidden = false;
    await go(E);
    const late = ['rc-details', 'rc-brand'].map((id) => E.w.els[id]).concat([E.w.els['btn-share'].parentNode]);
    await E.w.advance(3300);
    late.forEach((el) => assert.ok(!el.classList.contains('rfx-in'), '3.3 秒ではまだ'));
    await E.w.advance(300);
    late.forEach((el) => assert.ok(el.classList.contains('rfx-in'), (el.id || el.className) + ': 3.6 秒で出ている'));
    // observer が動いていて、画面の外と知らせた要素は、勝手に出さない
    const F = makeEnv();
    F.w.els['rc-brand'].hidden = false;
    await go(F);
    const io = F.w.ios[0], t = [...io.targets];
    io.cb([{ target: t[0], isIntersecting: false }, { target: t[1], isIntersecting: true }, { target: t[2], isIntersecting: false }], io);
    await F.w.advance(5000);
    assert.ok(!t[0].classList.contains('rfx-in') && !t[2].classList.contains('rfx-in'), '画面の外と分かっているものは、スクロールで出る');
    assert.ok(t[1].classList.contains('rfx-in'));
    // 離れたらタイマーが残らない・クラスも残らない
    const G = makeEnv();
    await go(G);
    G.fx().leave();
    assert.equal(G.w.pending().timers, 0);
    await G.w.advance(5000);
    assert.equal(G.w.els['rc-details'].classList.contains('rfx-in'), false);
    // 静的: 印刷・動きを減らす設定では最初から見える
    const css = stripCss(read('css/stage/result-fx.css'));
    const blocks = (re) => (css.match(re) || []).join('\n');
    const rm = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/);
    const pr = css.match(/@media print\s*\{([\s\S]*?)\n\}/);
    assert.ok(rm && /\.rfx-late\s*\{[^}]*opacity:\s*1/.test(rm[1]), 'reduced-motion で .rfx-late が見える');
    assert.ok(pr && /\.rfx-late\s*\{[^}]*opacity:\s*1/.test(pr[1]), '印刷で .rfx-late が見える');
    assert.ok(blocks(/\.rfx-late\.rfx-in\s*\{[^}]*\}/g).includes('opacity: 1'));
});

// ---- C. 背景の負荷 ----
test('u5) 背景: 同じ寸法の resize では canvas を作り直さない（寸法が変わったときだけ）', async () => {
    const E = makeEnv();
    await go(E);
    const cv = E.w.ambientEls()[0];
    let sets = 0, w = cv.width, h = cv.height;
    Object.defineProperty(cv, 'width', { get: () => w, set: (v) => { sets++; w = v; } });
    Object.defineProperty(cv, 'height', { get: () => h, set: (v) => { sets++; h = v; } });
    const fire = () => (E.w.winL.resize || []).slice().forEach((f) => f());
    fire(); fire(); fire();
    assert.equal(sets, 0, '同じ寸法なら何もしない');
    E.sb.innerWidth = 430; fire();
    assert.ok(sets >= 1 && w === Math.round(430 * 1.5), '寸法が変わったら作り直す: ' + w);
    sets = 0; fire();
    assert.equal(sets, 0);
    E.sb.devicePixelRatio = 1; fire();
    assert.equal(w, 430, 'dpr が変わっても作り直す');
});

test('u6) 背景: 結果ページに長くいる（見えていた時間で約28秒）と、2秒かけて消えて止まる。rAF も止まり、戻っても再開しない。回る輪は約28秒で止まる', async () => {
    for (const id of THEMES) {
        const E = makeEnv();
        await go(E, { themeId: id });
        const cv = E.w.ambientEls()[0], g = cv.ctx;
        E.w.frames(800); // 約 26 秒
        const A = E.w.rafs.size;
        assert.equal(A, 1, id + ': まだ動いている');
        const c1 = g.calls;
        E.w.frames(20);
        assert.ok(g.calls > c1, id + ': 27 秒ごろまでは描く');
        E.w.frames(130); // 約 31 秒
        assert.equal(E.w.rafs.size, 0, id + ': 止まって rAF も無い');
        const c2 = g.calls;
        E.w.frames(30);
        assert.equal(g.calls, c2, id + ': もう描かない');
        E.w.hidden = true; E.w.fire('visibilitychange'); E.w.hidden = false; E.w.fire('visibilitychange');
        const io = E.w.ios.find((i) => i.targets.has(cv));
        io.cb([{ target: cv, isIntersecting: false }]); io.cb([{ target: cv, isIntersecting: true }]);
        assert.equal(E.w.rafs.size, 0, id + ': 戻っても再開しない');
        assert.equal(g.fillStyle !== undefined, true);
        E.fx().leave();
        assert.equal(E.w.rafs.size, 0);
    }
    // 輪（CSS の animation-play-state）は fx が約 28 秒で body に印を付ける。離れたら外れる
    const E = makeEnv();
    await go(E);
    await E.w.advance(27000);
    assert.equal(E.sb.document.body.dataset.rfxQuiet, undefined);
    await E.w.advance(1500);
    assert.equal(E.sb.document.body.dataset.rfxQuiet, '1');
    E.fx().leave();
    assert.equal(E.sb.document.body.dataset.rfxQuiet, undefined);
    assert.equal(E.w.pending().timers, 0);
    const css = stripCss(read('css/stage/result-fx.css'));
    assert.match(css, /body\[data-rfx-quiet\][^{]*\.rfx-orbit-a[^{]*\{[^}]*animation-play-state:\s*paused/);
    assert.match(css, /body\[data-rfx-quiet\][^{]*\.rfx-orbit-b/);
    const R = makeEnv({ reduced: true });
    await go(R);
    await R.w.advance(30000);
    assert.equal(R.sb.document.body.dataset.rfxQuiet, undefined, 'reduced-motion では付けない');
});

// ---- E. Low ----
test('u7) タッチの pointercancel（スクロール開始）でも傾きを戻す。離れるとリスナーも外れる', async () => {
    const E = makeEnv();
    await go(E);
    const tilt = heroTilt(E.w.heroEls()[0]);
    E.w.fire('pointermove', { clientX: 390, clientY: 0 });
    E.w.frames(2);
    assert.equal(parseFloat(tilt.style.props['--rfx-ry']), 7);
    E.w.fire('pointercancel', { pointerType: 'touch' });
    E.w.frames(2);
    assert.equal(parseFloat(tilt.style.props['--rfx-ry']), 0, 'スクロールが始まったら戻る');
    assert.equal(parseFloat(tilt.style.props['--rfx-rx']), 0);
    E.w.fire('pointermove', { clientX: 0, clientY: 844 });
    E.w.frames(2);
    E.w.fire('pointercancel', { pointerType: 'mouse' }); // マウスの cancel では戻さない（マウスは位置に追従し続ける）
    E.w.frames(2);
    assert.equal(parseFloat(tilt.style.props['--rfx-ry']), -7);
    E.fx().leave();
    assert.equal((E.w.docL.pointercancel || []).length, 0);
});

test('u8) ヒーローが描けなかったとき、途中で作った大きい下絵の canvas も 0x0 にして手放す', async () => {
    const E = makeEnv({ face: { chrono: 'throwlate' } });
    await go(E);
    assert.equal(E.w.heroEls().length, 0);
    const big = E.w.bigs;
    assert.equal(big.length, 1, '下絵の canvas は作られていた');
    big.forEach((c) => assert.equal(c.width * c.height, 0, '0x0 にした'));
    assert.ok(E.w.warns.some((x) => /result hero unavailable/.test(x)));
});

test('u9) 埋め込み（iframe）の主役の大きさは、画面の高さ（vh・max-height の media）に頼らない固定値。ポップの名前の光は白で字を飛ばさない', () => {
    const css = stripCss(read('css/stage/result-fx.css'));
    const rule = (sel) => { const m = css.match(new RegExp(sel.replace(/[.[\]"()]/g, '\\$&') + '\\s*\\{([^}]*)\\}')); assert.ok(m, sel); return m[1]; };
    const a = rule('body[data-embed="1"] .rfx-hero'), b = rule('body[data-embed="1"][data-theme="tarot"] .rfx-hero');
    [a, b].forEach((r) => { assert.match(r, /--rfx-fh:\s*\d+px/); assert.equal(/v[hw]|clamp|%/.test(r.match(/--rfx-fh:[^;]*/)[0]), false, '固定の px だけ'); });
    // 高さの media の中の規則より強い（詳しさ）: tarot は属性3つ
    assert.ok(/max-height/.test(css), '通常の画面向けの max-height の規則はそのまま');
    const pop = rule('body[data-theme="pop"] .rc-title');
    const m = pop.match(/--rfx-shine:\s*rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/);
    assert.ok(m, 'ポップの光の色');
    assert.ok(Number(m[4]) <= 0.6, '半透明（字が白く飛ばない）: ' + m[4]);
    assert.ok(!(Number(m[1]) > 250 && Number(m[2]) > 250 && Number(m[3]) > 250 && Number(m[4]) > 0.6), '白の濃い帯ではない');
});

// ---- F. テストの穴 ----
test('u10) 画像の読み込み待ちの途中で結果ページを離れたら、遅れて届いても描かない（ヒーローも canvas も作らない）', async () => {
    for (const how of ['leave', 'enter-again']) {
        const E = makeEnv();
        let release = null;
        E.sb.StageChronoFace.loadImage = () => new Promise((res) => { release = () => res({ uri: 'x' }); });
        await go(E);
        assert.equal(E.w.heroEls().length, 1, '待っている間も場所は空けてある');
        if (how === 'leave') E.fx().leave(); else { E.sb.StageChronoFace.loadImage = () => Promise.resolve({}); await go(E); }
        const draws = E.w.draws.length;
        release();
        await flush();
        await E.w.advance(1000);
        assert.equal(E.w.draws.length - draws, 0, how + ': 遅れて届いても古いほうは描かない');
        assert.equal(E.w.canvases.filter((c) => c.className === 'rfx-hero-face' && c.width > 0).length, how === 'leave' ? 0 : 1);
        assert.equal(E.w.heroEls().length, how === 'leave' ? 0 : 1);
        assert.equal(E.w.notify >= 1, true);
    }
});

test('u11) 動きを減らす設定では、ポインターの傾きのリスナーを付けない（ポインターを動かしても傾かない）', async () => {
    const E = makeEnv({ reduced: true });
    await go(E);
    ['pointermove', 'pointerup', 'pointercancel'].forEach((t) => assert.equal((E.w.docL[t] || []).length, 0, t));
    E.w.fire('pointermove', { clientX: 390, clientY: 0 });
    E.w.frames(3);
    const tilt = heroTilt(E.w.heroEls()[0]);
    assert.equal(tilt.style.props['--rfx-ry'], undefined);
    // 動く版では付く（上のテストが空振りでないことの裏付け）
    const M = makeEnv();
    await go(M);
    assert.equal((M.w.docL.pointermove || []).length, 1);
});

test('u12) 背景は FRAME_MS（約30fps）より短い間隔では描かない', async () => {
    const E = makeEnv();
    await go(E);
    const g = E.w.ambientEls()[0].ctx;
    E.w.frames(1, 33);
    const c0 = g.clears;
    E.w.frames(60, 10); // 10ms ごとに 0.6 秒
    const n = g.clears - c0;
    assert.ok(n >= 15 && n <= 22, '0.6 秒で ' + n + ' 回（30fps なら約20）');
    const c1 = g.clears;
    E.w.frames(30, 33);
    assert.equal(g.clears - c1, 30, '33ms 間隔なら毎回描く');
});

test('u13) 静的: 背景(.rfx-ambient)は .stage-bg より上・.stage より下。名前の光の ::after は content に代替テキスト（/ ""）を持つ。ヒーローの輪は動きを減らす設定で止まる', () => {
    const css = stripCss(read('css/stage/result-fx.css')), base = stripCss(read('css/stage/base.css'));
    const z = (src, re) => { const m = src.match(re); assert.ok(m, String(re)); return Number(m[1]); };
    const amb = z(css, /\.rfx-ambient\s*\{[^}]*z-index:\s*(-?\d+)/);
    const bg = z(base, /\.stage-bg\s*\{[^}]*z-index:\s*(-?\d+)/);
    const stage = z(base, /\n\.stage\s*\{[^}]*z-index:\s*(-?\d+)/);
    assert.ok(bg < amb && amb < stage, `z-index: .stage-bg ${bg} < .rfx-ambient ${amb} < .stage ${stage}`);
    assert.match(css, /content:\s*attr\(data-rfx-text\)\s*\/\s*"";/, '代替テキスト付きの content');
    assert.match(css, /content:\s*attr\(data-rfx-text\);\s*\n?\s*content:\s*attr\(data-rfx-text\)\s*\/\s*""/, '未対応のブラウザ向けの1つ目が先にある');
    const rm = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(rm && /\.rfx-hero \*[^{]*\{[^}]*animation:\s*none/.test(rm[1]) && /\.rfx-ambient\s*\{[^}]*display:\s*none/.test(rm[1]));
    const pr = css.match(/@media print\s*\{([\s\S]*?)\n\}/);
    assert.ok(pr && /\.rfx-ambient[^{]*\{[^}]*display:\s*none/.test(pr[1]) && /\.rc-title::after\s*\{[^}]*display:\s*none/.test(pr[1]));
});
