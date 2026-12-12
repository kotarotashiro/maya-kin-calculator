/**
 * 星巡りの刻 3D のテスト用の「偽の世界」（偽の THREE・DOM・時計）。外部接続なし。
 * 偽の THREE・時計・待機の部品は tests/helpers/tarot-world.js のものを使い回し、星巡りに必要な部品（Points・Lambert・円柱・円など）を足す。
 * 作った Geometry / Material / Texture は c.tracked に記録し、全部 dispose されたかを後で確かめる。
 * makeChronoWorld = 3D だけ。makeChronoApp = 実の stage-controller + chrono.js 込み。makeChronoCssWorld = 3D 無しで CSS 版を動かす世界。
 */
const path = require('path');
const vm = require('vm');
const T = require('./tarot-world');

const { makeWorld, makeApp, read, flush } = T;
const CHRONO_FILES = ['js/stage/themes/chrono-3d-parts.js', 'js/stage/themes/chrono-3d-marks.js', 'js/stage/themes/chrono-3d-motion.js', 'js/stage/themes/chrono-3d-face.js', 'js/stage/themes/chrono-3d.js'];
const TEX = Object.freeze({ medallion: 'data:medallion', medallionSize: 512, bgCosmos: 'data:bg', bgWidth: 1280, bgHeight: 720 });

/** 子要素・クラス・リスナー数を持つ偽の要素（CSS 版も動かせる）。button は c.buttons に記録する */
function richEl(tag, c) {
    const el = {
        tagName: String(tag).toUpperCase(), className: '', textContent: '', type: '', style: { props: {}, setProperty(k, v) { this.props[k] = v; } }, children: [],
        parentNode: null, clientWidth: 300, listeners: 0, classes: new Set(), attrs: {},
        append(...k) { k.forEach((x) => el.appendChild(x)); },
        appendChild(k) { el.children.push(k); k.parentNode = el; return k; },
        removeChild(k) { el.children = el.children.filter((x) => x !== k); k.parentNode = null; return k; },
        addEventListener() { el.listeners++; }, removeEventListener() { el.listeners--; },
        setAttribute(k, v) { el.attrs[k] = v; }, removeAttribute(k) { delete el.attrs[k]; }, closest() { return null; }, focus(o) { (c.focusCalls = c.focusCalls || []).push(o); }
    };
    el.classList = { add: (...k) => k.forEach((x) => el.classes.add(x)), remove: (...k) => k.forEach((x) => el.classes.delete(x)), contains: (k) => el.classes.has(k) };
    if (el.tagName === 'BUTTON') c.buttons = (c.buttons || []).concat(el);
    return el;
}

function extend(W, opts) {
    const { c, sb, w } = W, TH = sb.THREE;
    c.tracked = [];
    const track = (Base) => class extends Base {
        constructor(...a) { super(...a); c.tracked.push(this); }
        dispose() { this.disposed = (this.disposed || 0) + 1; super.dispose(); }
    };
    const Geo = track(TH.BoxGeometry), Mat = track(TH.MeshStandardMaterial), Tex = track(TH.CanvasTexture);
    ['BoxGeometry', 'TorusGeometry', 'PlaneGeometry', 'SphereGeometry', 'BufferGeometry', 'CylinderGeometry', 'CircleGeometry'].forEach((k) => { TH[k] = Geo; });
    ['MeshStandardMaterial', 'MeshBasicMaterial', 'PointsMaterial', 'SpriteMaterial', 'MeshLambertMaterial'].forEach((k) => { TH[k] = Mat; });
    TH.CanvasTexture = TH.Texture = Tex;
    TH.DirectionalLight = TH.PointLight;
    TH.FrontSide = 0;
    const Cam = TH.PerspectiveCamera;
    TH.PerspectiveCamera = class extends Cam { constructor(...a) { super(...a); c.camera = this; } };
    Cam.prototype.setViewOffset = function (...a) { c.viewOffset = a; c.viewOffsets = (c.viewOffsets || 0) + 1; };
    TH.WebGLRenderer.prototype.setPixelRatio = function (v) { c.pixelRatio = v; };
    const origSize = TH.WebGLRenderer.prototype.setSize;
    TH.WebGLRenderer.prototype.setSize = function (ww, hh) { c.size = [ww, hh]; return origSize.call(this); };
    const origCreate = sb.document.createElement;
    sb.document.createElement = (t) => (t === 'canvas' ? origCreate(t) : richEl(t, c)); // canvas 以外は、CSS 版も動かせる要素
    sb.Image = class { set src(v) { w.setTimeout(() => { if (c.failMedal) { this.onerror && this.onerror(); } else { this.onload && this.onload(); } }, c.imageMs || 20); } };
    sb.StageChronoTextures = TEX;
    CHRONO_FILES.forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    return W;
}

function makeChronoWorld(opts) { return extend(makeWorld(opts), opts); }

/** 実の controller + tarot.js + chrono.js + 3D + 待機の部品。A.run(input) は星巡りを再生する（input = { year, month, day } など） */
function makeChronoApp(opts) {
    const A = extend(makeApp(opts), opts);
    vm.runInContext(read('js/stage/themes/chrono.js'), A.sb, { filename: 'chrono.js' });
    // CSS 版の段取り（stage-effects の timeline）は Date.now を使うので、偽の時計に合わせた版に差し替える
    const E = A.sb.StageEffects;
    E.timeline = (sig) => { const t0 = A.w.t; return { at: (ms) => E.sleep(t0 + ms - A.w.t, sig), elapsed: () => A.w.t - t0 }; };
    A.run = (input) => {
        A.sb.StageApp.setTheme('chrono');
        const o = { done: false };
        A.sb.StageApp.run(Object.assign({ engine: 'dummy' }, input)).then((r) => { o.done = true; o.r = r; });
        return o;
    };
    A.holdBtn = () => (A.c.buttons || []).find((b) => /ch-hold-btn/.test(b.className));
    return A;
}

/** 3D の play を開始（偽の時計の上）。phases に [名前, latest] が、times に onTime の値が溜まる */
function start(W, extra) {
    const ac = new AbortController();
    const phases = [], times = [];
    const out = { done: false };
    const t0 = W.w.t;
    const p = W.sb.StageChrono3D.play(Object.assign({
        stageEl: W.stageEl, result: { badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音', accent: '#7f8c8d' }, signal: ac.signal,
        onPhase: (n, latest) => phases.push([n, latest]), onTime: (t) => times.push(t)
    }, extra));
    p.then(() => { out.done = true; out.ok = true; out.ms = W.w.t - t0; }, (e) => { out.done = true; out.err = e; out.ms = W.w.t - t0; });
    return { ac, phases, times, out, p, t0 };
}

const fire = async (W, type, ev) => { (W.c.docHandlers[type] || []).slice().forEach((f) => f(ev)); await flush(); };
const tap = (W) => fire(W, 'click', { target: { closest: () => null } });

/** 作った Geometry / Material / Texture が全部 dispose されたか */
function undisposed(W) { return W.c.tracked.filter((x) => !x.disposed).length; }

// ---- 場面の部品を見つける（偽の Group は作った順に c.groups に入る） ----
/** メダリオン（円盤・縁2つ・表・光沢の 5 つの子。表の材質は emissiveIntensity 0.35） */
const medalGroup = (W) => W.c.groups.find((g) => g.children.length === 5 && g.children[3].material && g.children[3].material.emissiveIntensity === 0.35);
/** 星空の Group（場面に最初に入れる Group） */
const starsGroup = (W) => W.c.groups[0];
/** 中輪の20の目印・内輪の13の目盛りの Group（子が 60 個 = 玉 + 芯 + 光 の 20 組 / 39 個 = 13 組） */
const marksGroups = (W) => ({ crest: W.c.groups.find((g) => g.children.length === 60), tone: W.c.groups.find((g) => g.children.length === 39) });
/** 3重のリングの pivot（Euler の順が ZXY の Group）。外輪・中輪・内輪の順 */
const ringPivots = (W) => W.c.groups.filter((g) => g.rotation.order === 'ZXY');
/** pivot の光の粒（最後の子 = halo と core を持つ Group） */
const beadOf = (pivot) => pivot.children[pivot.children.length - 1];
/** リングとメダリオンを入れた Group（待機中に傾く） */
const artGroup = (W) => W.c.groups.find((g) => g.children.length === 3 && g.children[1] === medalGroup(W));

/** 3D 無しで CSS 版を動かす世界（stage-hold.test.js の cssWorld と同じ作り。chrono.js・待機の部品・StageThemes 込み） */
function makeChronoCssWorld(extra) {
    const w = { t: 0, seq: 0, timers: [], docL: {}, winL: {}, els: {}, warns: [] };
    const cc = {};
    const mkEl = (tag) => richEl(tag, cc);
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
    ['js/stage/stage-contract.js', 'js/stage/stage-effects.js', 'js/stage/themes/tarot-3d-hold.js', ...CHRONO_FILES, 'js/stage/themes/chrono.js'].forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    const base = sb.StageEffects;
    const E = Object.assign({}, base, {
        el: (tag, cls, text) => { const e = mkEl(tag); e.className = cls || ''; if (text !== undefined) e.textContent = text; return e; },
        timeline: (sig) => ({ at: () => base.sleep(1, sig), elapsed: () => 0 }) // 段取りの待ちは 1ms に縮める（順番だけ見る）
    });
    const mkCtx = (signal, holdBegin, more) => {
        const calls = [];
        const ctx = Object.assign({
            stageEl: mkEl('div'), signal, effects: E, calls,
            audio: { play: (n) => { calls.push(n); return true; } },
            result: { badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音', accent: '#7f8c8d' },
            fx: { burst(k) { calls.push('burst:' + k); }, ambient() {}, size: () => ({ w: 0, h: 0 }), destroy() {} }
        }, more || {});
        if (holdBegin) ctx.holdBegin = holdBegin;
        return ctx;
    };
    return { w, sb, E, mkEl, mkCtx, buttons: () => cc.buttons || [], fire: async (t, ev) => { (w.docL[t] || []).slice().forEach((f) => f(ev)); await flush(); } };
}

module.exports = Object.assign({}, T, {
    makeChronoWorld, makeChronoApp, makeChronoCssWorld, start, fire, tap, undisposed, medalGroup, ringPivots, beadOf, artGroup, starsGroup, marksGroups, richEl, TEX, CHRONO_FILES,
    ROOT: path.join(__dirname, '..', '..')
});
