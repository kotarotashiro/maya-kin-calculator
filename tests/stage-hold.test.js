/**
 * 星灯りタロットの「タップして鑑定結果を見る」待機のテスト（外部接続なし。偽の DOM・偽の時計）。
 * 1) 待機の部品 StageTarotHold（タップ・Enter/Space・音ボタンでは進まない・後始末）
 * 2) CSS 版（3D が使えないとき）の待機
 * 3) controller（待機中に5秒の打ち切りタイマーが効かない／スキップ・Escape／低モーション／他テーマには待機が無い）
 * 3D 版の待機は tests/stage-tarot3d-play.test.js。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

/** 偽の時計・偽の DOM・読み込み済みのモジュールを持つ、独立した世界 */
function makeWorld(files, extra) {
    const w = { t: 0, seq: 0, timers: [], docL: {}, winL: {}, els: {} };
    const classList = (el) => ({ add: (...k) => k.forEach((x) => el.classes.add(x)), remove: (...k) => k.forEach((x) => el.classes.delete(x)), toggle() {}, contains: (k) => el.classes.has(k) });
    const mkEl = (tag) => {
        const el = {
            tagName: String(tag).toUpperCase(), className: '', textContent: '', value: '', checked: true, disabled: false, hidden: false, type: '',
            dataset: {}, style: { props: {}, setProperty(k, v) { this.props[k] = v; } }, children: [], parentNode: null, clientWidth: 300, listeners: 0, classes: new Set(),
            get firstChild() { return el.children[0] || null; },
            append(...k) { k.forEach((x) => el.appendChild(x)); },
            appendChild(k) { el.children.push(k); k.parentNode = el; return k; },
            removeChild(k) { el.children = el.children.filter((x) => x !== k); k.parentNode = null; return k; },
            replaceChildren() { el.children.forEach((k) => { k.parentNode = null; }); el.children = []; },
            addEventListener(t, f) { el.listeners++; (el.on = el.on || {})[t] = ((el.on || {})[t] || []).concat(f); }, removeEventListener() { el.listeners--; },
            setAttribute() {}, getAttribute() { return null; }, focus(o) { w.focus = (w.focus || []).concat([o]); }, closest() { return null; },
            set innerHTML(v) { el._html = v; }
        };
        el.classList = classList(el);
        return el;
    };
    const getEl = (id) => (w.els[id] = w.els[id] || mkEl('div'));
    const sb = {
        console, performance: { now: () => w.t }, DOMException, AbortController,
        setTimeout: (fn, ms) => { const id = ++w.seq; w.timers.push({ id, at: w.t + Math.max(0, ms || 0), fn }); return id; },
        clearTimeout: (id) => { w.timers = w.timers.filter((x) => x.id !== id); },
        requestAnimationFrame: () => 0, cancelAnimationFrame() {},
        document: {
            body: { dataset: {} }, documentElement: { clientWidth: 390, clientHeight: 844 },
            getElementById: getEl, querySelector: () => null, createElement: mkEl,
            addEventListener(t, f) { w.docL[t] = (w.docL[t] || []).concat(f); },
            removeEventListener(t, f) { w.docL[t] = (w.docL[t] || []).filter((x) => x !== f); }
        },
        addEventListener(t, f) { w.winL[t] = (w.winL[t] || []).concat(f); },
        removeEventListener() {}, scrollTo() {}, innerWidth: 390, innerHeight: 844
    };
    sb.globalThis = sb;
    Object.assign(sb, extra || {});
    vm.createContext(sb);
    files.forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    return { w, sb, mkEl };
}
/** 偽の時計を進める（期限の来たタイマーを順に実行） */
async function advance(W, ms) {
    const end = W.w.t + ms;
    for (;;) {
        const due = W.w.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!due) break;
        W.w.timers = W.w.timers.filter((x) => x !== due);
        W.w.t = Math.max(W.w.t, due.at);
        due.fn(); await flush();
    }
    W.w.t = end; await flush();
}
const fire = async (W, type, ev) => { (W.w.docL[type] || []).slice().forEach((f) => f(ev)); await flush(); };
const tap = (W, target) => fire(W, 'click', { target: target || { closest: () => null } });

// ---------- 1) 待機の部品 ----------
function holdWorld() {
    const W = makeWorld(['js/stage/themes/tarot-3d-hold.js']);
    const container = W.sb.document.createElement('div');
    const ac = new AbortController();
    const tilts = [];
    const h = W.sb.StageTarotHold.create({ container, signal: ac.signal, onTilt: (x, y) => tilts.push([x, y]) });
    return { W, container, ac, h, tilts };
}
const settle = (p) => { const o = { v: undefined }; p.then((v) => { o.v = v; }); return o; };

test('h1) 部品: 本物の button を出してフォーカスを移し、300ms の猶予のあとタップで進む。進んだら is-leave が付く', async () => {
    const { W, container, h } = holdWorld();
    assert.equal(h.button.tagName, 'BUTTON');
    assert.equal(h.button.type, 'button');
    assert.equal(h.button.textContent, 'タップして鑑定結果を見る');
    assert.equal(container.children[0], h.button);
    assert.ok(W.w.focus[0].preventScroll === true);
    const r = settle(h.promise);
    await tap(W); // 猶予のうち
    assert.equal(r.v, undefined);
    await advance(W, 350);
    await tap(W);
    assert.equal(r.v, 'click');
    assert.ok(h.button.classes.has('is-leave'));
    h.dispose();
    assert.equal(container.children.length, 0);
    ['click', 'keydown', 'pointermove', 'pointerdown'].forEach((k) => assert.equal(W.w.docL[k].length, 0, k));
    assert.equal(h.button.listeners, 0);
    assert.equal(container.on.pointerup.length, 1);
    assert.equal(container.classes.has('tr-holding'), false, 'cursor 用のクラスは外れる');
});

test('h1a) 部品: label と btnClass を渡すと、ボタンの文言とクラスを変えられる（ポップガチャ）。省略・空文字・文字列でない値は、タロットのまま', () => {
    const mk = (extra) => {
        const W = makeWorld(['js/stage/themes/tarot-3d-hold.js']);
        const h = W.sb.StageTarotHold.create(Object.assign({ container: W.sb.document.createElement('div'), signal: new AbortController().signal }, extra));
        const r = { text: h.button.textContent, cls: h.button.className };
        h.dispose();
        return r;
    };
    assert.deepEqual(mk({ label: 'タップして結果をみる', btnClass: 'pp-hold-btn' }), { text: 'タップして結果をみる', cls: 'pp-hold-btn is-abs' });
    assert.deepEqual(mk({ label: 'x', btnClass: 'y', flow: true }), { text: 'x', cls: 'y' });
    [{}, { label: '', btnClass: '' }, { label: 5, btnClass: {} }].forEach((o) => assert.deepEqual(mk(o), { text: 'タップして鑑定結果を見る', cls: 'tr-hold-btn is-abs' }));
});

test('h1b) 部品: iOS 向け。待機中は container に tr-holding（cursor:pointer）が付き、click が出なくても container の pointerup で進む。二重に来ても1回', async () => {
    const { W, container, h } = holdWorld();
    assert.ok(container.classes.has('tr-holding'));
    const up = (ev) => (container.on.pointerup || []).slice().forEach((f) => f(ev));
    const r = settle(h.promise);
    up({ clientX: 10, clientY: 10, target: {} }); await flush(); // 猶予のうち
    assert.equal(r.v, undefined);
    await advance(W, 350);
    let n = 0; h.promise.then(() => { n++; });
    await fire(W, 'pointerdown', { clientX: 100, clientY: 100 });
    up({ clientX: 103, clientY: 104, target: {} }); await flush(); // 10px 未満の動きはタップ
    await tap(W); // 続けて来る click
    assert.equal(r.v, 'click');
    assert.equal(n, 1);
    h.dispose();
    assert.equal(container.on.pointerup.length, 1);
});

test('h1c) 部品: マウスで 10px 以上ドラッグして離したときは進まない（そのあとの click も無視）。次のタップは進む', async () => {
    const { W, container, h } = holdWorld();
    await advance(W, 350);
    const r = settle(h.promise);
    const up = (ev) => (container.on.pointerup || []).slice().forEach((f) => f(ev));
    await fire(W, 'pointerdown', { clientX: 100, clientY: 100 });
    up({ clientX: 160, clientY: 100, target: {} }); await flush();
    await tap(W);
    assert.equal(r.v, undefined, 'ドラッグでは進まない');
    await fire(W, 'pointerdown', { clientX: 100, clientY: 100 });
    up({ clientX: 100, clientY: 100, target: {} }); await flush();
    assert.equal(r.v, 'click');
    h.dispose();
});

test('h2b) 部品: 修飾キー（Ctrl/Cmd/Alt）付き・長押しのリピート・変換中の Enter / Space では進まない', async () => {
    const { W, h } = holdWorld();
    await advance(W, 350);
    const r = settle(h.promise);
    for (const m of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }]) {
        await fire(W, 'keydown', Object.assign({ key: 'Enter', target: { tagName: 'BODY' } }, m));
        await fire(W, 'keydown', Object.assign({ key: ' ', target: { tagName: 'BODY' } }, m));
    }
    assert.equal(r.v, undefined);
    await fire(W, 'keydown', { key: 'Enter', target: { tagName: 'BODY' } });
    assert.equal(r.v, 'key');
    h.dispose();
});

test('h2) 部品: Enter・Space で進む。音・スキップ（.stage-controls の中）のクリックと、他のボタンでの Enter では進まない', async () => {
    for (const k of ['Enter', ' ']) {
        const { W, h } = holdWorld();
        await advance(W, 350);
        const r = settle(h.promise);
        await tap(W, { closest: (q) => (q === '.stage-controls' ? {} : null) });
        await fire(W, 'keydown', { key: k, target: { tagName: 'BUTTON' } });
        await fire(W, 'keydown', { key: 'a', target: { tagName: 'BODY' } });
        await fire(W, 'keydown', { key: 'Escape', target: { tagName: 'BODY' } });
        assert.equal(r.v, undefined, k + ': 進まない');
        let prevented = 0;
        await fire(W, 'keydown', { key: k, target: { tagName: 'BODY' }, preventDefault() { prevented++; } });
        assert.equal(r.v, 'key', k);
        assert.equal(prevented, 1);
        h.dispose();
    }
});

test('h3) 部品: 待機ボタン自身での keydown は進めない（ブラウザが click にする）。二重に進まない。abort で abort と解決し、後始末される。dispose は何度でも', async () => {
    const { W, h, ac, container } = holdWorld();
    await advance(W, 350);
    const r = settle(h.promise);
    await fire(W, 'keydown', { key: 'Enter', target: h.button });
    assert.equal(r.v, undefined);
    await tap(W, h.button); await tap(W);
    assert.equal(r.v, 'click');
    assert.equal(h.advance('key'), false, '2回目は無効');
    ac.abort(); await flush();
    h.dispose(); h.dispose();
    assert.equal(container.children.length, 0);

    const X = holdWorld();
    const rx = settle(X.h.promise);
    X.ac.abort(); await flush();
    assert.equal(rx.v, 'abort');
    assert.equal(X.container.children.length, 0);
    assert.equal(X.W.w.docL.click.length, 0);
});

test('h4) 部品: ポインターの位置を -1〜1 の傾きに直して渡す（範囲外は丸める）', async () => {
    const { W, h, tilts } = holdWorld();
    await fire(W, 'pointermove', { clientX: 390, clientY: 0 });
    await fire(W, 'pointermove', { clientX: 195, clientY: 422 });
    await fire(W, 'pointerdown', { clientX: -50, clientY: 5000 });
    assert.deepEqual(tilts[0], [1, -1]);
    assert.deepEqual(tilts[1], [0, 0]);
    assert.deepEqual(tilts[2], [-1, 1]);
    assert.deepEqual([h.tilt.x, h.tilt.y], [-1, 1]);
    h.dispose();
});

// ---------- 2) CSS 版の待機 ----------
function cssWorld() {
    const W = makeWorld(['js/stage/stage-contract.js', 'js/stage/stage-effects.js', 'js/stage/themes/tarot-3d-hold.js', 'js/stage/themes/tarot.js']);
    const base = W.sb.StageEffects;
    const slept = [];
    const E = Object.assign({}, base, {
        el: (tag, cls, text) => { const e = W.sb.document.createElement(tag); e.className = cls || ''; if (text !== undefined) e.textContent = text; return e; },
        timeline: (sig) => ({ at: () => base.sleep(1, sig), elapsed: () => 0 }),
        sleep: (ms, sig) => { slept.push(ms); return base.sleep(1, sig); }
    });
    return { W, E, slept };
}
function cssCtx(C, signal, holdBegin) {
    const calls = [];
    const stageEl = C.W.sb.document.createElement('div');
    const ctx = {
        stageEl, signal, effects: C.E, calls, audio: { play() { return true; } },
        result: { badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音' },
        fx: { burst() {}, ambient(o) { calls.push(['ambient', o.rate, o.colors]); }, size: () => ({ w: 0, h: 0 }), destroy() {} }
    };
    if (holdBegin) ctx.holdBegin = holdBegin;
    return ctx;
}
// base.sleep は実際の setTimeout を使う（偽の時計ではない）ので、CSS 版のテストは実時間で 1ms ずつ進む
test('h5) CSS 版: 最後まで流れたあと結果へ進まず待機する。ボタン・浮遊・傾き。タップで 450ms フェードしてから終わる', async () => {
    const C = cssWorld();
    const ac = new AbortController();
    let begun = 0;
    const ctx = cssCtx(C, ac.signal, () => { begun++; });
    C.W.sb.setTimeout = setTimeout; // E.sleep(1) は実時間
    const done = settle(C.W.sb.StageTarotFallback.playCss(ctx, 0));
    for (let i = 0; i < 200 && !begun; i++) await new Promise((r) => setTimeout(r, 2));
    await flush();
    assert.equal(begun, 1, '待機に入ると holdBegin を1回呼ぶ');
    const wrap = ctx.stageEl.children[0];
    const btn = wrap.children.find((k) => k.tagName === 'BUTTON');
    assert.ok(btn && btn.textContent === 'タップして鑑定結果を見る', 'カードの下にボタン');
    assert.ok(wrap.classes.has('is-hold') && wrap.children[0].classes.has('is-hold') && wrap.children[0].classes.has('is-flip'));
    assert.equal(done.v, undefined, '待機中は終わらない');
    assert.ok(ctx.calls.some((c) => c[0] === 'ambient' && c[1] <= 14 && !c[2].some((x) => /^#(c9b2ff|a9c4ff)$/i.test(x))), '粒は控えめ・金系だけ');
    await fire(C.W, 'pointermove', { clientX: 390, clientY: 0 });
    const card = wrap.children[0];
    assert.equal(card.style.props['--tr-ry'], '5.40deg');
    assert.equal(card.style.props['--tr-rx'], '5.40deg');
    C.W.w.t += 400;
    await tap(C.W);
    await new Promise((r) => setTimeout(r, 20)); await flush();
    assert.ok(wrap.classes.has('is-leave'));
    assert.deepEqual(C.slept.filter((x) => x === 450), [450], '450ms のフェードを待つ');
    assert.equal(wrap.children.includes(btn), false, '終わったらボタンは除かれる');
    assert.equal(done.v, undefined);
    await new Promise((r) => setTimeout(r, 20)); await flush();
    assert.equal(C.W.w.docL.click.length, 0, 'リスナーが外れる');
});

test('h6) CSS 版: holdBegin が渡されなければ（低モーション・他の呼び出し）待機せず従来どおり終わる。待機中のスキップはすぐ抜け、後始末される', async () => {
    const C = cssWorld();
    C.W.sb.setTimeout = setTimeout;
    const ctx = cssCtx(C, new AbortController().signal, null);
    await C.W.sb.StageTarotFallback.playCss(ctx, 0);
    assert.equal(ctx.stageEl.children[0].children.some((k) => k.tagName === 'BUTTON'), false);
    assert.equal((C.W.w.docL.click || []).length, 0);

    const ac = new AbortController();
    let begun = 0;
    const c2 = cssCtx(C, ac.signal, () => { begun++; });
    const p = C.W.sb.StageTarotFallback.playCss(c2, 0);
    const o = settle(p.then(() => 'ok', (e) => e.name));
    for (let i = 0; i < 200 && !begun; i++) await new Promise((r) => setTimeout(r, 2));
    await flush();
    ac.abort(); await flush();
    assert.ok(['ok', 'AbortError'].includes(o.v), String(o.v));
    assert.equal(C.W.w.docL.click.length, 0);
    assert.equal(c2.stageEl.children[0].children.some((k) => k.tagName === 'BUTTON'), false);
});

// ---------- 3) controller ----------
function appWorld(reduced) {
    const W = makeWorld(['js/stage/stage-contract.js', 'js/stage/stage-effects.js'], {
        matchMedia: () => ({ matches: !!reduced })
    });
    const sb = W.sb;
    const logs = { errors: [] };
    sb.console = { log() {}, warn() {}, error: (...a) => logs.errors.push(a.join(' ')) };
    const NOOP = { burst() {}, ambient() {}, size: () => ({ w: 0, h: 0 }), destroy() {} };
    sb.StageEffects = Object.assign({}, sb.StageEffects, { createParticleField: () => NOOP });
    const $ = (id) => sb.document.getElementById(id);
    sb.StageUI = {
        $, initForm() {}, readForm: () => ({ year: '1990', month: '8', day: '20', leapYearAdjust: true }), writeForm() {}, showError(m) { logs.error = m; },
        renderChips() {}, markChip() {}, setSoundButton() {}, fitTitle() {}, renderResult(r) { logs.rendered = r.key; }
    };
    logs.audio = { stopAll: 0 };
    sb.StageAudio = { unlock() {}, play: () => true, stopAll() { logs.audio.stopAll++; }, toggleMuted: () => false, isMuted: () => false };
    vm.runInContext(read('js/stage/themes/wamodern.js'), sb);
    vm.runInContext(read('js/stage/themes/pop.js'), sb);
    vm.runInContext(read('js/stage/themes/fever.js'), sb);
    vm.runInContext(read('js/stage/themes/tarot.js'), sb);
    // 試験用: 待機するテーマと、待機しないテーマ（自動演出 4600ms）
    const seen = {};
    sb.StageThemes.register({
        id: 'holdy', label: 'h', shortLabel: 'h', description: 'h', duration: 4600, holdsForTap: true,
        async play(ctx) {
            seen.holdy = typeof ctx.holdBegin;
            await ctx.effects.sleep(4600, ctx.signal);
            ctx.holdBegin();
            seen.held = true;
            await new Promise((res) => { seen.release = res; ctx.signal.addEventListener('abort', res, { once: true }); });
        }
    });
    sb.StageThemes.register({
        id: 'plain', label: 'p', shortLabel: 'p', description: 'p', duration: 4600,
        async play(ctx) { seen.plain = typeof ctx.holdBegin; await ctx.effects.sleep(4600, ctx.signal); seen.plainEnded = true; }
    });
    sb.StageThemes.register({
        id: 'plain2', label: 'q', shortLabel: 'q', description: 'q', duration: 4600,
        async play(ctx) { await ctx.effects.sleep(60000, ctx.signal); } // 待機なしで止まったままのテーマ
    });
    sb.StageThemes.register({
        id: 'stuck', label: 's', shortLabel: 's', description: 's', duration: 4600, holdsForTap: true,
        async play(ctx) { await ctx.effects.sleep(60000, ctx.signal); } // 待機に入らない（holdBegin を呼ばない）まま止まるテーマ
    });
    sb.StageEngines.register({
        id: 'dummy', label: 'd', validate: () => ({ ok: true, message: '' }),
        compute: () => ({ engine: 'dummy', key: '114', badge: 'KIN 114', title: 't', subtitle: 's', lead: 'l', message: 'm', keywords: ['a'], accent: '#c0a050', rarity: { score: 0, rank: 'R', tags: [] }, details: [{ label: 'L', value: 'V' }] })
    });
    vm.runInContext(read('js/stage/stage-controller.js'), sb);
    return { W, sb, seen, logs };
}
const runApp = (A, theme) => {
    A.sb.StageApp.setTheme(theme);
    const o = { done: false };
    A.sb.StageApp.run({ engine: 'dummy' }).then((r) => { o.done = true; o.r = r; });
    return o;
};

test('h7) controller: 待機するテーマには holdBegin を渡す。他のテーマ（和モダン・フィーバー・待機なし）には渡さず、待機フラグも無い', async () => {
    const A = appWorld(false);
    assert.equal(A.sb.StageThemes.get('tarot').holdsForTap, true);
    ['wamodern', 'fever'].forEach((id) => assert.equal(A.sb.StageThemes.get(id).holdsForTap, undefined, id));
    assert.equal(A.sb.StageThemes.get('pop').holdsForTap, true, 'ポップも待機する（tests/stage-pop3d.test.js・stage-pop-flow.test.js）');
    const o1 = runApp(A, 'plain');
    await advance(A.W, 100);
    assert.equal(A.seen.plain, 'undefined', '待機なしのテーマには holdBegin が無い');
    await advance(A.W, 5000);
    assert.ok(o1.done && A.seen.plainEnded, '従来どおり 4.6 秒で結果へ');
    const o2 = runApp(A, 'holdy');
    await advance(A.W, 100);
    assert.equal(A.seen.holdy, 'function');
    await advance(A.W, 4700); // 4600ms の自動演出のあと待機に入ってから解放
    A.seen.release();
    await advance(A.W, 100);
    assert.ok(o2.done);
});

test('h8) controller: 待機に入ると5秒の打ち切りタイマーが外れ、60秒たっても結果へ進まない（running のまま。二重再生もしない）。解放で結果へ', async () => {
    const A = appWorld(false);
    const o = runApp(A, 'holdy');
    await advance(A.W, 4700);
    assert.ok(A.seen.held, '自動演出が終わって待機に入った');
    await advance(A.W, 60000);
    assert.equal(o.done, false, '60秒たっても進まない');
    assert.equal(A.sb.StageApp.getState().running, true);
    assert.equal(A.sb.StageApp.getState().screen, 'play');
    assert.equal(A.sb.document.getElementById('btn-skip').disabled, false, 'スキップは押せる');
    const again = await A.sb.StageApp.run({ engine: 'dummy' });
    assert.equal(again.ok, false, '待機中の run は二重再生にならない');
    A.seen.release(); await advance(A.W, 50);
    assert.ok(o.done && o.r.ok);
    assert.equal(A.logs.rendered, '114');
    assert.equal(A.sb.StageApp.getState().running, false);
    assert.equal(A.sb.StageApp.getState().screen, 'result');
    assert.equal(A.logs.audio.stopAll, 0, '自然に進んだときは音を止めない');
});

test('h9) controller: 待機に入らないテーマの打ち切りは、待機なしのテーマは従来どおり 4.9 秒、待機するテーマは 5.8 秒（時計のずれの余裕 +1.2 秒。全体で 6 秒以内）', async () => {
    const A = appWorld(false);
    const o = runApp(A, 'plain2');
    await advance(A.W, 4800);
    assert.equal(o.done, false);
    await advance(A.W, 200);
    assert.ok(o.done && o.r.ok, '待機なしは 4900ms で打ち切られて結果へ');
    assert.equal(A.logs.audio.stopAll, 1);
    const B = appWorld(false);
    const o2 = runApp(B, 'stuck');
    await advance(B.W, 5700);
    assert.equal(o2.done, false, '待機するテーマは 4.9 秒では切られない（準備が遅れても待機に入れる）');
    await advance(B.W, 200);
    assert.ok(o2.done && o2.r.ok, '5800ms で打ち切られて結果へ（固まらない）');
    assert.equal(B.logs.audio.stopAll, 1);
});

test('h9b) controller: 時計のずれ。自動演出が 5.4 秒（準備が遅れた分）で終わって holdBegin を呼んでも、待機に入れる', async () => {
    const A = appWorld(false);
    A.sb.StageThemes.register({
        id: 'late', label: 'l', shortLabel: 'l', description: 'l', duration: 4600, holdsForTap: true,
        async play(ctx) { await ctx.effects.sleep(5400, ctx.signal); ctx.holdBegin(); A.seen.late = true; await new Promise((res) => { A.seen.release = res; ctx.signal.addEventListener('abort', res, { once: true }); }); }
    });
    const o = runApp(A, 'late');
    await advance(A.W, 5500);
    assert.ok(A.seen.late);
    await advance(A.W, 20000);
    assert.equal(o.done, false, '待機に入ったあとは時間制限なし');
    A.seen.release(); await advance(A.W, 50);
    assert.ok(o.done);
});

test('h10) controller: 待機中のスキップ（StageApp.skip）と Escape は、すぐ結果へ進む', async () => {
    for (const how of ['skip', 'escape']) {
        const A = appWorld(false);
        const o = runApp(A, 'holdy');
        await advance(A.W, 4700);
        await advance(A.W, 30000);
        assert.equal(o.done, false);
        if (how === 'skip') A.sb.StageApp.skip();
        else (A.W.w.docL.keydown || []).forEach((f) => f({ key: 'Escape', target: { tagName: 'BODY' } }));
        await advance(A.W, 10);
        assert.ok(o.done && o.r.ok, how);
        assert.equal(A.sb.StageApp.getState().screen, 'result');
        assert.equal(A.sb.StageApp.getState().running, false);
    }
});

test('h11) controller: 低モーション設定のときは待機しない（900ms の「診断中…」→結果。今まで通り）', async () => {
    const A = appWorld(true);
    const o = runApp(A, 'holdy');
    await advance(A.W, 800);
    assert.equal(o.done, false);
    await advance(A.W, 200);
    assert.ok(o.done && o.r.ok);
    assert.equal(A.seen.holdy, undefined, 'テーマの play は呼ばれない');
});

test('h12) 静的: tarot の CSS 変更は tarot にだけ効く。SR 非表示・二重罫線・夜空の背景がある。stage.html は hold を tarot-3d より前に読む', () => {
    const css = read('css/stage/theme-tarot.css');
    assert.match(css, /body\[data-theme="tarot"\] \.rc-rank \{ display: none; \}/);
    assert.match(css, /inset: 7px;[^}]*rgba\(232, 200, 114, \.22\)/);
    assert.match(css, /var\(--tarot-bg-night/);
    assert.match(css, /\.tr-hold-btn:focus-visible \{ outline: 2px solid #fff0c4/);
    assert.match(css, /\.tr-holding \{ cursor: pointer/);
    assert.equal(/\.bg-tarot::before|trTwinkle/.test(css), false, '水玉ドットは無い');
    // セレクタはすべて tarot 向け（.bg-tarot / .tr- / .tr3d- / body[data-theme="tarot"] / @keyframes / @media の中身）
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const sels = [...stripped.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)].map((m) => m[1].trim()).filter(Boolean);
    sels.forEach((sel) => sel.split(',').map((x) => x.trim()).forEach((one) => {
        assert.ok(/^(body\[data-theme="tarot"\]|\.bg-tarot|\.tr-|\.tr3d-|\.tr-hold-btn|from|to|\d+%)/.test(one) || /^\d+%/.test(one), 'tarot 以外に効くセレクタ: ' + one);
    }));
    const html = read('stage.html');
    assert.ok(html.indexOf('themes/tarot-3d-hold.js') > html.indexOf('themes/tarot-3d-face.js') && html.indexOf('themes/tarot-3d-hold.js') < html.indexOf('themes/tarot-3d.js'));
});
