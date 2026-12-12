/**
 * ポップガチャ 3D のテスト用の「偽の世界」（偽の THREE・DOM・時計）。外部接続なし。
 * 偽の THREE・時計・待機の部品は tests/helpers/tarot-world.js のものを使い回し、ポップに必要な部品（Physical マテリアル・円柱・
 * InstancedMesh など）を足す。作った Geometry / Material / Texture は c.tracked に記録し、全部 dispose されたかを後で確かめる。
 * makePopWorld = 3D だけ。makePopApp = 実の stage-controller + pop.js 込み。makeCssWorld = 3D 無しで CSS 版を動かす世界。
 */
const path = require('path');
const vm = require('vm');
const T = require('./tarot-world');

const { makeWorld, makeApp, read, flush } = T;
const POP_FILES = ['js/stage/themes/pop-3d-medal.js', 'js/stage/themes/pop-3d-motion.js', 'js/stage/themes/pop-3d-crowd.js', 'js/stage/themes/pop-3d.js'];

/** 子要素・クラス・リスナー数を持つ偽の要素（CSS 版も動かせる）。button は c.buttons に記録する */
function richEl(tag, c) {
    const el = {
        tagName: String(tag).toUpperCase(), className: '', textContent: '', type: '', style: { props: {}, setProperty(k, v) { this.props[k] = v; } }, children: [],
        parentNode: null, clientWidth: 300, listeners: 0, classes: new Set(), attrs: {},
        append(...k) { k.forEach((x) => el.appendChild(x)); },
        appendChild(k) { el.children.push(k); k.parentNode = el; return k; },
        removeChild(k) { el.children = el.children.filter((x) => x !== k); k.parentNode = null; return k; },
        addEventListener() { el.listeners++; }, removeEventListener() { el.listeners--; },
        setAttribute(k, v) { el.attrs[k] = String(v); }, removeAttribute(k) { delete el.attrs[k]; }, closest() { return null; }, focus(o) { c.focusCalls.push(o); }
    };
    el.classList = { add: (...k) => k.forEach((x) => el.classes.add(x)), remove: (...k) => k.forEach((x) => el.classes.delete(x)), contains: (k) => el.classes.has(k) };
    if (el.tagName === 'BUTTON') c.buttons = (c.buttons || []).concat(el);
    return el;
}

function extend(W, opts) {
    const { c, sb, w } = W, TH = sb.THREE;
    c.tracked = [];
    c.inst = 0;
    const track = (Base) => class extends Base {
        constructor(...a) { super(...a); c.tracked.push(this); }
        dispose() { this.disposed = (this.disposed || 0) + 1; super.dispose(); }
    };
    const Geo = track(TH.BoxGeometry), Mat = track(TH.MeshStandardMaterial), Tex = track(TH.CanvasTexture);
    ['BoxGeometry', 'TorusGeometry', 'PlaneGeometry', 'SphereGeometry', 'BufferGeometry'].forEach((k) => { TH[k] = Geo; });
    ['MeshStandardMaterial', 'MeshBasicMaterial', 'PointsMaterial', 'SpriteMaterial'].forEach((k) => { TH[k] = Mat; });
    TH.CanvasTexture = TH.Texture = Tex;
    Object.assign(TH, {
        CylinderGeometry: class extends Geo {}, CircleGeometry: class extends Geo {}, ExtrudeGeometry: class extends Geo {},
        MeshPhysicalMaterial: class extends Mat {}, DirectionalLight: TH.PointLight, FrontSide: 0,
        Object3D: class extends TH.Scene { updateMatrix() { this.matrix = {}; } },
        Shape: class { moveTo() {} lineTo() {} closePath() {} },
        InstancedMesh: class extends TH.Mesh {
            constructor(g, m, n) { super(g, m); this.count = n; this.isInstancedMesh = true; this.instanceMatrix = { needsUpdate: false }; c.instanced = (c.instanced || []).concat(this); }
            setMatrixAt() {} setColorAt() { this.instanceColor = { needsUpdate: false }; }
            dispose() { c.inst++; }
        }
    });
    const origCreate = sb.document.createElement;
    sb.document.createElement = (t) => (t === 'canvas' ? origCreate(t) : richEl(t, c)); // canvas 以外は、CSS 版も動かせる要素
    TH.PerspectiveCamera.prototype.setViewOffset = function (...a) { c.viewOffset = a; c.viewOffsets = (c.viewOffsets || 0) + 1; };
    TH.WebGLRenderer.prototype.setPixelRatio = function (v) { c.pixelRatio = v; };
    const origSize = TH.WebGLRenderer.prototype.setSize;
    TH.WebGLRenderer.prototype.setSize = function (w, h) { c.size = [w, h]; return origSize.call(this); };
    sb.Image = class { set src(v) { w.setTimeout(() => { if (c.failMedal) { this.onerror && this.onerror(); } else { this.onload && this.onload(); } }, c.imageMs || 20); } };
    sb.StagePopTextures = Object.freeze({ medal: 'data:medal', medalSize: 512, bgStudio: 'data:bg', bgWidth: 1280, bgHeight: 720 });
    POP_FILES.forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    return W;
}

function makePopWorld(opts) { return extend(makeWorld(opts), opts); }

/** 実の controller + tarot.js + pop.js + 3D + 待機の部品。A.run() はポップを再生する */
function makePopApp(opts) {
    const A = extend(makeApp(opts), opts);
    vm.runInContext(read('js/stage/themes/pop.js'), A.sb, { filename: 'pop.js' });
    // CSS 版の段取り（stage-effects の timeline）は Date.now を使うので、偽の時計に合わせた版に差し替える
    const E = A.sb.StageEffects;
    E.timeline = (sig) => { const t0 = A.w.t; return { at: (ms) => E.sleep(t0 + ms - A.w.t, sig), elapsed: () => A.w.t - t0 }; };
    A.run = () => {
        A.sb.StageApp.setTheme('pop');
        const o = { done: false };
        A.sb.StageApp.run({ engine: 'dummy' }).then((r) => { o.done = true; o.r = r; });
        return o;
    };
    A.holdBtn = () => (A.c.buttons || []).find((b) => /pp-hold-btn/.test(b.className));
    return A;
}

/** 3D の play を開始（偽の時計の上）。phases に [名前, latest] が溜まる */
function start(W, extra) {
    const ac = new AbortController();
    const phases = [];
    const out = { done: false };
    const t0 = W.w.t;
    const p = W.sb.StagePop3D.play(Object.assign({ stageEl: W.stageEl, result: { badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音', accent: '#7f8c8d' }, signal: ac.signal, onPhase: (n, latest) => phases.push([n, latest]) }, extra));
    p.then(() => { out.done = true; out.ok = true; out.ms = W.w.t - t0; }, (e) => { out.done = true; out.err = e; out.ms = W.w.t - t0; });
    return { ac, phases, out, p, t0 };
}

const fire = async (W, type, ev) => { (W.c.docHandlers[type] || []).slice().forEach((f) => f(ev)); await flush(); };
const tap = (W) => fire(W, 'click', { target: { closest: () => null } });

/** 作った Geometry / Material / Texture が全部 dispose され、InstancedMesh も解放されたか */
function undisposed(W) { return W.c.tracked.filter((x) => !x.disposed).length; }

/** 3D 無しで CSS 版を動かす世界（stage-hold.test.js の cssWorld と同じ作り。pop.js・待機の部品・StageThemes 込み） */
function makeCssWorld(extra) {
    const w = { t: 0, seq: 0, timers: [], docL: {}, winL: {}, els: {}, warns: [] };
    const mkEl = (tag) => {
        const el = {
            tagName: String(tag).toUpperCase(), className: '', textContent: '', style: { props: {}, setProperty(k, v) { this.props[k] = v; } }, children: [], parentNode: null,
            clientWidth: 300, listeners: 0, classes: new Set(), attrs: {},
            append(...k) { k.forEach((x) => el.appendChild(x)); },
            appendChild(k) { el.children.push(k); k.parentNode = el; return k; },
            removeChild(k) { el.children = el.children.filter((x) => x !== k); k.parentNode = null; return k; },
            addEventListener() { el.listeners++; }, removeEventListener() { el.listeners--; },
            setAttribute(k, v) { el.attrs[k] = String(v); }, removeAttribute(k) { delete el.attrs[k]; }, focus() {}, closest() { return null; }
        };
        el.classList = { add: (...k) => k.forEach((x) => el.classes.add(x)), remove: (...k) => k.forEach((x) => el.classes.delete(x)), contains: (k) => el.classes.has(k) };
        return el;
    };
    const sb = {
        console: { log() {}, error() {}, warn: (...a) => w.warns.push(a.join(' ')) }, performance: { now: () => w.t }, DOMException, AbortController,
        setTimeout, clearTimeout, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
        document: {
            body: { dataset: {} }, documentElement: { clientWidth: 390, clientHeight: 844 }, createElement: mkEl,
            addEventListener(t, f) { w.docL[t] = (w.docL[t] || []).concat(f); }, removeEventListener(t, f) { w.docL[t] = (w.docL[t] || []).filter((x) => x !== f); }
        },
        addEventListener() {}, removeEventListener() {}, innerWidth: 390, innerHeight: 844
    };
    sb.globalThis = sb;
    Object.assign(sb, extra || {});
    vm.createContext(sb);
    ['js/stage/stage-contract.js', 'js/stage/stage-effects.js', 'js/stage/themes/tarot-3d-hold.js', ...POP_FILES, 'js/stage/themes/pop.js'].forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    const base = sb.StageEffects;
    const E = Object.assign({}, base, {
        el: (tag, cls, text) => { const e = mkEl(tag); e.className = cls || ''; if (text !== undefined) e.textContent = text; return e; },
        timeline: (sig) => ({ at: () => base.sleep(1, sig), elapsed: () => 0 }) // 段取りの待ちは 1ms に縮める（順番だけ見る）
    });
    const mkCtx = (signal, holdBegin) => {
        const calls = [];
        const ctx = {
            stageEl: mkEl('div'), signal, effects: E, calls,
            audio: { play: (n) => { calls.push(n); return true; } },
            result: { badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音', accent: '#7f8c8d' },
            fx: { burst(k) { calls.push('burst:' + k); }, ambient() {}, size: () => ({ w: 0, h: 0 }), destroy() {} }
        };
        if (holdBegin) ctx.holdBegin = holdBegin;
        return ctx;
    };
    return { w, sb, E, mkEl, mkCtx, fire: async (t, ev) => { (w.docL[t] || []).slice().forEach((f) => f(ev)); await flush(); } };
}

module.exports = Object.assign({}, T, { makePopWorld, makePopApp, makeCssWorld, start, fire, tap, undisposed, ROOT: path.join(__dirname, '..', '..') });
