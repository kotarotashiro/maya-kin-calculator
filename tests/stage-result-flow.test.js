/**
 * 結果ページの演出と controller のつながり（通しテスト）＋ 静的な検査。
 * 実の stage-controller.js + stage-contract.js + stage-result-*.js を、偽の DOM・時計の上で動かす（外部接続なし）。tests/helpers/result-world.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { makeEnv, read, flush, RESULT } = require('./helpers/result-world');

const ROOT = path.join(__dirname, '..');

/** controller を載せた世界。テーマは3つとも「3 秒で終わる」偽物（演出そのものはここでは関係ない）。opts.hold = true なら、待機（holdBegin → タップ待ち）するテーマ */
function makeApp(opts) {
    const E = makeEnv(opts);
    const { w, sb, mk } = E;
    const log = [], out = {};
    ['kin-form', 'theme-chips', 'theme-desc', 'btn-skip', 'btn-start', 'btn-sound', 'sound-text', 'fx-canvas', 'form-error', 'rc-brand'].forEach((id) => { if (!w.els[id]) mk('div', id); });
    sb.document.querySelector = () => null;
    const $ = (id) => w.els[id] || mk('div', id);
    sb.StageUI = {
        $, initForm() {}, readForm: () => ({ year: '1990', month: '8', day: '20', leapYearAdjust: true }), writeForm() {}, showError() {}, renderChips() {}, markChip() {}, setSoundButton() {},
        fitTitle() { log.push('fitTitle'); }, renderResult(r) { log.push('renderResult'); w.fill(r); }
    };
    const abortErr = () => { const e = new Error('aborted'); e.name = 'AbortError'; return e; };
    const NOOP = { burst() {}, ambient() {}, size: () => ({ w: 0, h: 0 }), destroy() {} };
    sb.StageEffects = {
        createParticleField: () => NOOP, el: () => mk('p'), isAbort: (e) => !!e && e.name === 'AbortError',
        sleep: (ms, signal) => new Promise((res, rej) => {
            const id = sb.setTimeout(res, ms);
            if (signal) signal.addEventListener('abort', () => { sb.clearTimeout(id); rej(abortErr()); }, { once: true });
        })
    };
    sb.StageEmbedUI.init = () => ({ theme: null, lockTheme: false, embed: false, brand: '', cta: null });
    sb.StageEmbedUI.get = () => null;
    Object.assign(sb.StageAudio, { unlock() {}, stopAll() {}, toggleMuted: () => false, isMuted: () => false });
    vm.runInContext(read('js/stage/stage-contract.js'), sb);
    ['chrono', 'tarot', 'pop'].forEach((id) => sb.StageThemes.register({
        id, label: id, shortLabel: id, description: id, duration: 3000, holdsForTap: !!(opts && opts.hold),
        async play(ctx) {
            await ctx.effects.sleep(3000, ctx.signal);
            if (ctx.holdBegin) { ctx.holdBegin(); await new Promise((res) => { out.tap = res; }); } // 待機: タップ（out.tap()）まで進まない
        }
    }));
    sb.StageEngines.register({ id: 'maya', label: 'm', validate: () => ({ ok: true, message: '' }), compute: () => JSON.parse(JSON.stringify(RESULT)) });
    vm.runInContext(read('js/stage/stage-controller.js'), sb);
    const fx = sb.StageResultFx;
    ['capture', 'enter', 'leave'].forEach((m) => { const o = fx[m]; fx[m] = (...a) => { log.push(m + ':' + sb.document.body.dataset.screen); return o(...a); }; });
    const click = (id) => (w.els[id].L.click || []).forEach((f) => f({ preventDefault() {} }));
    const run = async (ms, skipAt) => {
        const o = { done: false };
        sb.StageApp.run({ engine: 'maya' }).then((r) => { o.done = true; o.r = r; });
        if (skipAt !== undefined) { await w.advance(skipAt); sb.StageApp.skip(); }
        await w.advance(ms);
        return o;
    };
    return Object.assign(E, { log, click, run, out, app: sb.StageApp });
}

test('f1) 通し: 演出が終わると capture → renderResult → fitTitle → enter の順。結果画面になってから enter が来る。フォーカスとスクロールは今のまま', async () => {
    const A = makeApp();
    const o = await A.run(3600);
    assert.ok(o.done && o.r.ok);
    assert.deepEqual(A.log.filter((x) => /^(leave|capture|renderResult|fitTitle|enter)/.test(x)), ['leave:input', 'capture:play', 'renderResult', 'fitTitle', 'enter:result'] /* leave は画面を切り替える前（直前の画面）に呼ばれる */);
    assert.equal(A.sb.document.body.dataset.screen, 'result');
    assert.ok(A.w.focused.includes('rc-title'), '見出しにフォーカス（今まどおり）');
    assert.deepEqual(A.w.scrolls[A.w.scrolls.length - 1], [0, 0], 'スクロールは上端（今まどおり）');
    assert.equal(A.fx().isActive(), true);
    assert.equal(A.fx().state().mode, 'full');
    assert.equal(A.w.heroEls().length, 1);
    assert.equal(A.sb.document.body.dataset.rfx, 'on');
    assert.equal(A.w.els['rc-title'].textContent, RESULT.title, '名前の文字はそのまま（fitTitle の対象）');
    assert.ok(A.w.notify >= 1, '埋め込みの高さ通知');
});

test('f2) スキップ（演出の途中）で結果に来たときは短い版', async () => {
    const A = makeApp();
    const o = await A.run(400, 1000);
    assert.ok(o.done && o.r.ok);
    assert.equal(A.fx().state().mode, 'short');
    assert.ok(A.w.heroEls()[0].classList.contains('is-settle'));
});

test('f3) 「もう一度」で入力へ戻ると、演出が全部片付く。「テーマを変えて」で次が始まる時も、再生中は動いていない', async () => {
    const A = makeApp();
    await A.run(3600);
    assert.equal(A.fx().isActive(), true);
    A.click('btn-again');
    assert.equal(A.sb.document.body.dataset.screen, 'input');
    assert.equal(A.fx().isActive(), false);
    assert.deepEqual([A.w.heroEls().length, A.w.ambientEls().length], [0, 0]);
    assert.equal(A.sb.document.body.dataset.rfx, undefined);
    assert.equal(A.w.pending().rafs + A.w.pending().ios, 0);
    // テーマを変えて
    await A.run(3600);
    A.click('btn-nexttheme');
    await A.w.advance(1000);
    assert.equal(A.sb.document.body.dataset.screen, 'play');
    assert.equal(A.fx().isActive(), false, '再生中は結果ページの演出を動かさない');
    assert.equal(A.w.heroEls().length, 0);
    await A.w.advance(3000);
    assert.equal(A.fx().isActive(), true);
    assert.equal(A.w.heroEls().length, 1);
    assert.equal(A.w.draws[A.w.draws.length - 1].id, A.app.getState().themeId, '新しいテーマの主役を描く');
});

test('f4) くり返し（再生 → 結果 → もう一度 を 10 回、テーマも変えながら）: rAF・タイマー・observer・リスナー・canvas・DOM が増えない', async () => {
    const A = makeApp();
    await A.run(3600);
    A.click('btn-again');
    const base = A.w.pending(), canvases = A.w.canvases.filter((c) => c.width > 0).length;
    for (let i = 0; i < 10; i++) {
        A.app.setTheme(['chrono', 'tarot', 'pop'][i % 3]);
        await A.run(3600, i % 4 === 3 ? 500 : undefined);
        A.w.frames(8);
        assert.equal(A.w.heroEls().length, 1);
        assert.equal(A.w.ambientEls().length, 1);
        A.click('btn-again');
    }
    assert.deepEqual(A.w.pending(), base);
    assert.equal(A.w.canvases.filter((c) => c.width > 0).length, canvases, '残る canvas が増えない');
    assert.equal(A.w.draws.length, 11);
});

test('f5) 演出の部品が読み込まれていなくても・enter が例外を出しても、結果は今までどおり表示される', async () => {
    const A = makeApp();
    A.sb.StageResultFx = undefined; // vm の中では delete が効かないことがあるので、明示的に外す
    assert.equal(A.sb.StageResultFx, undefined, '部品が本当に外れている');
    const o = await A.run(3600);
    assert.ok(o.done && o.r.ok);
    assert.equal(A.sb.document.body.dataset.screen, 'result');
    assert.equal(A.log.includes('renderResult'), true);
    const B = makeApp();
    B.sb.StageResultFx.enter = () => { throw new Error('enter boom'); };
    const ob = await B.run(3600);
    assert.ok(ob.done && ob.r.ok, 'run は成功のまま');
    assert.equal(B.sb.document.body.dataset.screen, 'result');
    assert.ok(B.w.warns.some((x) => /result fx enter failed/.test(x)));
    B.click('btn-again');
    assert.equal(B.sb.document.body.dataset.screen, 'input');
});

test('f6) 先読み: 待機に入った時（holdBegin）に1回だけ prepare を呼ぶ（結果とテーマ付き）。結果ページでは読み直さず、主役がすぐ出る。待機しないテーマ・低モーションでは呼ばない', async () => {
    const A = makeApp({ hold: true });
    const calls = [];
    const fx = A.sb.StageResultFx, orig = fx.prepare;
    fx.prepare = (o) => { calls.push({ screen: A.sb.document.body.dataset.screen, result: o.result, themeId: o.themeId, loads: A.w.loads.length }); return orig(o); };
    const o = { done: false };
    A.app.run({ engine: 'maya' }).then((r) => { o.done = true; o.r = r; });
    await A.w.advance(2900);
    assert.equal(calls.length, 0, '待機に入る前は呼ばない');
    await A.w.advance(300);
    assert.equal(calls.length, 1, '待機に入った時に1回');
    assert.equal(calls[0].screen, 'play', 'まだ演出画面');
    assert.equal(calls[0].themeId, 'chrono');
    assert.equal(calls[0].result.title, RESULT.title);
    assert.equal(A.w.loads.length, 2, '待機のうちに画像とフォントを読み始めている');
    await A.w.advance(20000);
    assert.equal(o.done, false, '待機中は結果へ進まない');
    A.out.tap();
    await A.w.advance(10);
    assert.ok(o.done && o.r.ok);
    assert.equal(A.w.loads.length, 2, '結果ページで読み直さない');
    assert.ok(A.w.heroEls()[0].classList.contains('is-ready'), '入った瞬間に描けている');
    assert.equal(A.w.draws.length, 1);
    A.click('btn-again');
    // 低モーションでは待機しない（holdBegin を渡さない）ので、先読みも無い。待機しないテーマも同じ
    for (const [label, a] of [['低モーション', makeApp({ hold: true, reduced: true })], ['待機しない', makeApp()]]) {
        const n = []; const f = a.sb.StageResultFx, op = f.prepare;
        f.prepare = (x) => { n.push(x); return op(x); };
        await a.run(4000);
        assert.equal(n.length, 0, label);
        assert.equal(a.w.heroEls().length, 1, label + ': 主役は今までどおり出る');
    }
});

test('f7) 先読み: 待機中にスキップ（abort）して結果へ来ても使われる。prepare が例外を出す・無い場合も、結果は今までどおり。もう一度で先読みは残らない', async () => {
    const A = makeApp({ hold: true });
    const o = { done: false };
    A.app.run({ engine: 'maya' }).then((r) => { o.done = true; o.r = r; });
    await A.w.advance(3300);
    const sig = A.w.loads.find((x) => x.what === 'image').signal;
    A.app.skip();
    await A.w.advance(50);
    assert.ok(o.done && o.r.ok);
    assert.equal(A.fx().state().mode, 'short');
    assert.equal(sig.aborted, false, '使った先読みは止めない');
    assert.equal(A.w.loads.length, 2);
    A.click('btn-again');
    const B = makeApp({ hold: true });
    B.sb.StageResultFx.prepare = () => { throw new Error('prepare boom'); };
    B.app.run({ engine: 'maya' });
    await B.w.advance(3300);
    B.out.tap();
    await B.w.advance(50);
    assert.equal(B.sb.document.body.dataset.screen, 'result');
    assert.equal(B.w.heroEls().length, 1, '先読みが壊れていても、結果ページで読んで出る');
    assert.ok(B.w.warns.some((x) => /result fx prepare failed/.test(x)));
    const C = makeApp({ hold: true });
    C.sb.StageResultFx.prepare = undefined;
    C.app.run({ engine: 'maya' });
    await C.w.advance(3300);
    C.out.tap();
    await C.w.advance(50);
    assert.equal(C.sb.document.body.dataset.screen, 'result');
    assert.equal(C.w.heroEls().length, 1);
});

// ---- 静的な検査 ----
const NEW_JS = ['js/stage/stage-result-fx.js', 'js/stage/stage-result-hero.js', 'js/stage/stage-result-ambient.js'];

test('s1) stage.html: result-fx.css が embed.css のあとに、3つの js が stage-ui.js のあと・stage-controller.js の前に読み込まれる', () => {
    const html = read('stage.html');
    const at = (s) => { const i = html.indexOf(s); assert.ok(i >= 0, s + ' が無い'); return i; };
    assert.ok(at('css/stage/result-fx.css') > at('css/stage/embed.css'));
    const order = ['stage-ui.js', 'stage-result-hero.js', 'stage-result-ambient.js', 'stage-result-fx.js', 'stage-controller.js'].map((n) => at('js/stage/' + n));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    NEW_JS.concat(['css/stage/result-fx.css']).forEach((f) => assert.ok(fs.existsSync(path.join(ROOT, f)), f));
    // 埋め込みコード作成ページ（embed-builder.html）は演出を再生しない（テーマ一覧だけ）。プレビューは stage.html を iframe で開くので、ここには要らない
    const b = read('embed-builder.html');
    assert.equal(/stage-controller\.js|stage-ui\.js/.test(b), false);
    assert.match(b, /<iframe/);
});

test('s2) 新しいファイルは innerHTML・外部通信・eval を使わない（結果の文字は fillText・textContent・属性だけ）。1ファイル500行以内', () => {
    NEW_JS.concat(['css/stage/result-fx.css', 'tests/stage-result-fx.test.js', 'tests/stage-result-flow.test.js', 'tests/helpers/result-world.js']).forEach((f) => {
        const src = read(f);
        assert.ok(src.split('\n').length <= 500, f);
        if (!/\.js$/.test(f) || /tests\//.test(f)) return;
        assert.equal(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|importScripts/.test(src), false, f);
        assert.equal(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(src), false, f + ': 外部の URL を書かない');
    });
});

test('s3) result-fx.css: 動きは opacity / transform（と光の帯の background-position）だけ。レイアウトに効く値を、結果カード・ボタンに付けない', () => {
    const css = read('css/stage/result-fx.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const kf = [...css.matchAll(/@keyframes\s+(\w+)\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)];
    assert.equal(kf.length, (css.match(/@keyframes/g) || []).length, 'すべての keyframes を検査できている');
    assert.ok(kf.length >= 8, 'keyframes の数: ' + kf.length);
    kf.forEach((m) => {
        const props = new Set([...m[2].matchAll(/([a-z-]+)\s*:/g)].map((x) => x[1]));
        props.forEach((p) => assert.ok(['opacity', 'transform', 'background-position'].includes(p), `${m[1]} が ${p} を動かしている`));
    });
    const rest = css.replace(/@keyframes\s+\w+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    const LAYOUT = /^(display|width|height|min-|max-|margin|padding|font|line-height|letter-spacing|flex|grid|top|left|right|bottom|float|border-width|gap)/;
    [...rest.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].forEach((m) => {
        if (!/(\.rc-|\.result-card|\.result-actions|\.btn-|#btn-|\.cta-|#cta|\.rfx-late|\.rfx-rise)/.test(m[1])) return;
        if (/::after/.test(m[1])) { assert.match(m[2], /position:\s*absolute|display:\s*none/, '重ねる飾り（::after）は、流れから外して置く: ' + m[1].trim()); return; }
        [...m[2].matchAll(/([a-z-]+)\s*:/g)].map((x) => x[1]).forEach((p) => assert.equal(LAYOUT.test(p), false, `${m[1].trim()} の ${p}`));
    });
    assert.equal(/pointer-events\s*:\s*none/.test(rest.replace(/\.rfx-(hero|ambient)[^{]*\{[^}]*\}/g, '').replace(/[^{}]*::after\s*\{[^}]*\}/g, '')), false, 'ボタンなどを押せなくしない');
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
    ['chrono', 'tarot', 'pop'].forEach((t) => assert.match(css, new RegExp('data-theme="' + t + '"')));
});

test('s4) 余韻の音: 3テーマ分のレシピが stage-sounds.js に定義され、fx が使う名前と一致する', () => {
    const snd = read('js/stage/stage-sounds.js'), fxSrc = read('js/stage/stage-result-fx.js');
    const used = [...fxSrc.match(/SOUNDS = \{([^}]*)\}/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
    assert.deepEqual(used.sort(), ['rfxChrono', 'rfxPop', 'rfxTarot'].sort());
    used.forEach((n) => assert.match(snd, new RegExp("def\\('" + n + "'")));
});

test('s5) 配布ZIP: css/stage と js/stage を丸ごと入れるので、新しいファイルも入る', () => {
    const z = read('scripts/build-stage-zip.mjs');
    assert.match(z, /"css\/stage"/);
    assert.match(z, /"js\/stage"/);
});
