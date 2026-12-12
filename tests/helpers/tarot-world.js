/**
 * 星灯りタロット 3D のテスト用の「偽の世界」（偽の THREE・DOM・時計）。外部接続なし。
 * stage-tarot3d-play.test.js と stage-hold.test.js が使う。
 */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
/** 3D 版を動かすのに読むファイル（stage.html と同じ順） */
const TAROT_FILES = ['js/stage/themes/tarot-3d-face.js', 'js/stage/themes/tarot-3d-hold.js', 'js/stage/themes/tarot-3d-motion.js', 'js/stage/themes/tarot-3d-deck.js', 'js/stage/themes/tarot-3d-dust.js', 'js/stage/themes/tarot-3d.js'];
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

function makeThree(c) {
    const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(v) { this.x = this.y = this.z = v; } });
    class Color { constructor(h) { this.r = 1; this.g = 1; this.b = 1; this.h = h; } multiplyScalar() { return this; } set() { return this; } }
    class Obj {
        constructor() { this.position = vec(); this.rotation = vec(); this.scale = vec(); this.children = []; this.visible = true; }
        add(...k) { this.children.push(...k); }
        traverse(f) { f(this); this.children.forEach((k) => k.traverse(f)); }
        lookAt() {}
    }
    class Group extends Obj { constructor() { super(); c.groups = (c.groups || []).concat(this); } }
    class Geo { constructor() { this.attributes = {}; } setAttribute(n, a) { this.attributes[n] = a; } dispose() { c.geo++; } }
    class Tex { constructor(img) { this.image = img; this.offset = { x: 0, y: 0 }; } dispose() { c.tex++; } }
    class Mat { constructor(o) { Object.assign(this, { opacity: 1, transparent: false, visible: true }, o); } dispose() { c.mat++; } }
    class Mesh extends Obj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
    class Sprite extends Obj { constructor(m) { super(); this.material = m; this.isSprite = true; } }
    class Light extends Obj { constructor() { super(); this.intensity = 1; } }
    class Camera extends Obj { constructor() { super(); this.aspect = 1; } updateProjectionMatrix() {} }
    class Renderer {
        constructor(o) {
            c.rendererOpts = o;
            if (c.rendererThrows) throw new Error('no webgl');
            c.renderers++;
            this.capabilities = { getMaxAnisotropy: () => 16 };
        }
        setPixelRatio() {} setClearColor() {} initTexture() {}
        setSize() { c.setSize++; }
        render(sc, cam) { c.render++; c.scene = sc; c.cam = cam; }
        compile() { c.compile++; }
        dispose() { c.rDispose++; }
        forceContextLoss() { c.lose++; }
    }
    if (!c.noCompileAsync) Renderer.prototype.compileAsync = function () { c.compileAsync++; return new Promise((r) => c.world.setTimeout(r, 10)); };
    return {
        Color, Scene: Obj, Group, Mesh, Points: Mesh, Sprite, AmbientLight: Light, PointLight: Light, PerspectiveCamera: Camera,
        BoxGeometry: Geo, TorusGeometry: Geo, RingGeometry: Geo, PlaneGeometry: Geo, SphereGeometry: Geo, BufferGeometry: Geo,
        BufferAttribute: class { constructor(a) { this.array = a; } },
        MeshStandardMaterial: Mat, MeshBasicMaterial: Mat, PointsMaterial: Mat, SpriteMaterial: Mat,
        Texture: Tex, CanvasTexture: Tex, WebGLRenderer: Renderer,
        PMREMGenerator: class { fromScene() { return { texture: new Tex(), dispose() { c.rt++; } }; } dispose() {} },
        ACESFilmicToneMapping: 1, SRGBColorSpace: 'srgb', AdditiveBlending: 2, BackSide: 1, DoubleSide: 2
    };
}

/** 偽の世界を作り、モジュールを読み込む */
function makeWorld(opts) {
    const c = Object.assign({ geo: 0, tex: 0, mat: 0, rt: 0, rDispose: 0, lose: 0, render: 0, compile: 0, compileAsync: 0, setSize: 0, renderers: 0, rafCancel: 0, canvases: [], win: {}, winHandlers: {}, probeOpts: [], doc: {}, docHandlers: {}, focusCalls: [] }, opts);
    const w = { t: 1000, seq: 0, timers: [], rafs: new Map() };
    c.world = w;
    w.setTimeout = (fn, ms) => { const id = ++w.seq; w.timers.push({ id, at: w.t + Math.max(0, ms || 0), fn }); return id; };
    const ctx2d = new Proxy({ font: '' }, {
        get: (t, k) => (k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : (k === 'createLinearGradient' || k === 'createRadialGradient') ? () => ({ addColorStop() {} }) : () => {})),
        set: (t, k, v) => { t[k] = v; return true; }
    });
    const mkCanvas = () => {
        const cv = {
            width: 300, height: 150, style: {}, className: '', parentNode: null, cvListeners: 0,
            setAttribute() {}, handlers: {},
            addEventListener(t, f) { cv.cvListeners++; (cv.handlers[t] = cv.handlers[t] || []).push(f); }, removeEventListener() { cv.cvListeners--; },
            getContext(type, o) { c.probeOpts.push(o); if (type === '2d') cv.used2d = true; if (type !== '2d' && c.probeMs) { w.t += c.probeMs; c.probeMs = 0; } /* 低速端末: isSupported の確認に（1回だけ）時間がかかる */ return type === '2d' ? ctx2d : { getExtension: () => ({ loseContext() { c.probeLose = (c.probeLose || 0) + 1; } }) }; }
        };
        c.canvases.push(cv);
        return cv;
    };
    // 待機の「タップして鑑定結果を見る」ボタン（偽）
    const mkButton = () => {
        const el = {
            tagName: 'BUTTON', className: '', textContent: '', type: '', parentNode: null, listeners: 0, classes: new Set(),
            classList: { add: (k) => el.classes.add(k), contains: (k) => el.classes.has(k) },
            focus(o) { c.focusCalls.push(o); },
            addEventListener() { el.listeners++; }, removeEventListener() { el.listeners--; }
        };
        c.buttons = (c.buttons || []).concat(el);
        return el;
    };
    const stageEl = {
        children: [], clientWidth: 350, clientHeight: 600, getBoundingClientRect: () => ({ width: 350, height: 600 }),
        classes: new Set(), handlers: {}, closest: () => null,
        classList: { add: (k) => stageEl.classes.add(k), remove: (k) => stageEl.classes.delete(k), contains: (k) => stageEl.classes.has(k) },
        addEventListener(t, f) { (stageEl.handlers[t] = stageEl.handlers[t] || []).push(f); },
        removeEventListener(t, f) { stageEl.handlers[t] = (stageEl.handlers[t] || []).filter((x) => x !== f); },
        replaceChildren() { stageEl.children.forEach((k) => { k.parentNode = null; }); stageEl.children = []; },
        get firstChild() { return stageEl.children[0] || null; },
        appendChild(k) { k.parentNode = stageEl; stageEl.children.push(k); return k; },
        removeChild(k) { stageEl.children = stageEl.children.filter((x) => x !== k); k.parentNode = null; }
    };
    const FRONT = 'data:front', BACK = 'data:back';
    const sb = {
        console, performance: { now: () => w.t }, setTimeout: w.setTimeout,
        clearTimeout: (id) => { w.timers = w.timers.filter((x) => x.id !== id); },
        requestAnimationFrame: (fn) => { const id = ++w.seq; w.rafs.set(id, fn); c.rafRequests = (c.rafRequests || 0) + 1; return id; },
        cancelAnimationFrame: (id) => { c.rafCancel++; w.rafs.delete(id); },
        document: {
            createElement: (t) => (t === 'canvas' ? mkCanvas() : mkButton()), documentElement: { clientWidth: 390, clientHeight: 844 },
            addEventListener(t, f) { c.doc[t] = (c.doc[t] || 0) + 1; (c.docHandlers[t] = c.docHandlers[t] || []).push(f); },
            removeEventListener(t, f) { const l = c.docHandlers[t] || []; if (l.includes(f)) { c.doc[t]--; c.docHandlers[t] = l.filter((x) => x !== f); } }
        },
        navigator: { hardwareConcurrency: 8 }, devicePixelRatio: 2, innerWidth: 390,
        addEventListener(t, f) { c.win[t] = (c.win[t] || 0) + 1; (c.winHandlers[t] = c.winHandlers[t] || []).push(f); },
        removeEventListener(t, f) { const l = c.winHandlers[t] || []; if (l.includes(f)) { c.win[t]--; c.winHandlers[t] = l.filter((x) => x !== f); } },
        Image: class { set src(v) { w.setTimeout(() => { if (c.failFront && v === FRONT) { this.onerror && this.onerror(); } else { this.onload && this.onload(); } }, c.imageMs || 20); } },
        StageTarotTextures: Object.freeze({ back: BACK, front: FRONT, width: 512, height: 768 })
    };
    sb.THREE = makeThree(c);
    vm.createContext(sb);
    TAROT_FILES.forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    return { c, w, sb, stageEl };
}

/**
 * 実の stage-controller.js + tarot.js + tarot-3d*.js を、偽の THREE・DOM・時計の上で通しで動かす。
 * 画面の部品（StageUI・StageAudio・粒子）だけ偽物。opts.probeMs = isSupported の確認にかかる時間（低速端末の再現）
 */
function makeApp(opts) {
    const W = makeWorld(opts);
    const { sb, c, stageEl } = W;
    const logs = { errors: [], audioStop: 0 };
    const els = { 'play-area': stageEl };
    const mk = () => ({ dataset: {}, disabled: false, textContent: '', addEventListener() {}, setAttribute() {}, focus() {}, classList: { add() {}, remove() {} } });
    Object.assign(sb.document, {
        body: { dataset: {} }, querySelector: () => null,
        getElementById: (id) => (els[id] = els[id] || mk())
    });
    Object.assign(sb, {
        AbortController, DOMException, matchMedia: () => ({ matches: false }), scrollTo() {}, innerHeight: 844,
        console: { log() {}, warn() {}, error: (...a) => logs.errors.push(a.join(' ')) }
    });
    sb.globalThis = sb;
    ['js/stage/stage-contract.js', 'js/stage/stage-effects.js'].forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    const NOOP = { burst() {}, ambient() {}, size: () => ({ w: 0, h: 0 }), destroy() {} };
    sb.StageEffects = Object.assign({}, sb.StageEffects, { createParticleField: () => NOOP });
    sb.StageUI = {
        $: sb.document.getElementById, initForm() {}, readForm: () => ({}), writeForm() {}, showError(m) { logs.error = m; },
        renderChips() {}, markChip() {}, setSoundButton() {}, fitTitle() {}, renderResult(r) { logs.rendered = r.key; }
    };
    sb.StageAudio = { unlock() {}, play: () => true, stopAll() { logs.audioStop++; }, toggleMuted: () => false, isMuted: () => false };
    vm.runInContext(read('js/stage/themes/tarot.js'), sb, { filename: 'tarot.js' });
    sb.StageEngines.register({
        id: 'dummy', label: 'd', validate: () => ({ ok: true, message: '' }),
        compute: () => ({ engine: 'dummy', key: '114', badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音', lead: 'l', message: 'm', keywords: ['a'], accent: '#c0a050', rarity: { score: 0, rank: 'R', tags: [] }, details: [{ label: 'L', value: 'V' }] })
    });
    vm.runInContext(read('js/stage/stage-controller.js'), sb, { filename: 'stage-controller.js' });
    c.base = { win: Object.assign({}, c.win), doc: Object.assign({}, c.doc) }; // controller 自身が付けたリスナー（比べる基準）
    const run = () => {
        sb.StageApp.setTheme('tarot');
        const o = { done: false };
        sb.StageApp.run({ engine: 'dummy' }).then((r) => { o.done = true; o.r = r; });
        return o;
    };
    const holdBtn = () => (c.buttons || []).find((b) => /tr-hold-btn/.test(b.className));
    const fireDoc = async (type, ev) => { (c.docHandlers[type] || []).slice().forEach((f) => f(ev)); await flush(); };
    return Object.assign(W, { logs, run, holdBtn, fireDoc, app: sb.StageApp });
}

/** 偽の時計を進める。runRaf=true なら 16ms ごとに rAF のコールバックも呼ぶ */
async function step(W, dt, runRaf) {
    const w = W.w;
    w.t += dt;
    for (;;) {
        const due = w.timers.filter((x) => x.at <= w.t).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!due) break;
        w.timers = w.timers.filter((x) => x !== due);
        due.fn(); await flush();
    }
    if (runRaf) { const list = [...w.rafs.values()]; w.rafs.clear(); list.forEach((f) => f(w.t)); await flush(); }
}
async function until(W, cond, runRaf, maxMs) {
    for (let i = 0; i < (maxMs || 12000) / 8 && !cond(); i++) await step(W, 8, runRaf);
    assert.ok(cond(), '条件に届かなかった');
}

function start(W, extra) {
    const ac = new AbortController();
    const phases = [];
    const out = { done: false };
    const t0 = W.w.t;
    const p = W.sb.StageTarot3D.play(Object.assign({ stageEl: W.stageEl, result: { badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音' }, signal: ac.signal, onPhase: (n, latest) => phases.push([n, latest]) }, extra));
    p.then(() => { out.done = true; out.ok = true; out.ms = W.w.t - t0; }, (e) => { out.done = true; out.err = e; out.ms = W.w.t - t0; });
    return { ac, phases, out, p, t0 };
}

function assertCleaned(W, label) {
    const c = W.c;
    assert.equal(c.rDispose, 1, label + ': renderer.dispose は1回');
    assert.equal(c.lose, 1, label + ': forceContextLoss は1回');
    assert.equal(W.stageEl.children.length, 0, label + ': canvas が除かれる');
    assert.equal((c.win.resize || 0) - ((c.base || { win: {} }).win.resize || 0), 0, label + ': resize リスナーが外れる');
    assert.equal((c.win.orientationchange || 0) - ((c.base || { win: {} }).win.orientationchange || 0), 0, label + ': orientationchange リスナーが外れる');
    c.canvases.forEach((cv) => assert.equal(cv.cvListeners, 0, label + ': canvas のリスナーが外れる'));
    c.canvases.filter((cv) => cv.used2d && cv.className !== 'tr3d-canvas').forEach((cv) => assert.equal(cv.width + cv.height, 0, label + ': 2D canvas は 0x0'));
    assert.equal(W.w.rafs.size, 0, label + ': 予約された rAF が残らない');
}

/** 待機のあとの後始末も含めて確かめる（ボタン・document のリスナー） */
function assertHoldCleaned(W, label) {
    assertCleaned(W, label);
    ['click', 'keydown', 'pointermove', 'pointerdown'].forEach((k) => assert.equal((W.c.doc[k] || 0) - ((W.c.base || { doc: {} }).doc[k] || 0), 0, label + ': document の ' + k + ' リスナーが外れる'));
    assert.equal((W.stageEl.handlers.pointerup || []).length, 0, label + ': 演出エリアの pointerup リスナーが外れる');
    assert.equal(W.stageEl.classes.has('tr-holding'), false, label + ': cursor 用のクラスが外れる');
    (W.c.buttons || []).forEach((b) => { assert.equal(b.parentNode, null, label + ': 待機ボタンが除かれる'); assert.equal(b.listeners, 0, label + ': ボタンのリスナーが外れる'); });
}

module.exports = { TAROT_FILES, makeWorld, makeApp, step, until, start, assertCleaned, assertHoldCleaned, flush, read };
