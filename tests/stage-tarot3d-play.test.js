/**
 * 星灯りタロット 3D: StageTarot3D.play() を、偽の THREE・偽の DOM・偽の時計で実際に動かすテスト。
 * 外部接続なし。時間は偽の時計（performance.now / setTimeout / requestAnimationFrame）で進めるので一瞬で終わる。
 * 見ること: 後始末（dispose / forceContextLoss / canvas / リスナー）がどこで中断しても1回だけ、安全タイマー、phase の通知。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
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
    class Geo { constructor() { this.attributes = {}; } setAttribute(n, a) { this.attributes[n] = a; } dispose() { c.geo++; } }
    class Tex { constructor(img) { this.image = img; this.offset = { x: 0, y: 0 }; } dispose() { c.tex++; } }
    class Mat { constructor(o) { Object.assign(this, { opacity: 1, transparent: false }, o); } dispose() { c.mat++; } }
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
        render() { c.render++; }
        compile() { c.compile++; }
        dispose() { c.rDispose++; }
        forceContextLoss() { c.lose++; }
    }
    if (!c.noCompileAsync) Renderer.prototype.compileAsync = function () { c.compileAsync++; return new Promise((r) => c.world.setTimeout(r, 10)); };
    return {
        Color, Scene: Obj, Group: Obj, Mesh, Points: Mesh, Sprite, AmbientLight: Light, PointLight: Light, PerspectiveCamera: Camera,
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
    const c = Object.assign({ geo: 0, tex: 0, mat: 0, rt: 0, rDispose: 0, lose: 0, render: 0, compile: 0, compileAsync: 0, setSize: 0, renderers: 0, rafCancel: 0, canvases: [], win: {}, winHandlers: {}, probeOpts: [] }, opts);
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
            setAttribute() {}, addEventListener() { cv.cvListeners++; }, removeEventListener() { cv.cvListeners--; },
            getContext(type, o) { c.probeOpts.push(o); return type === '2d' ? ctx2d : { getExtension: () => ({ loseContext() { c.probeLose = (c.probeLose || 0) + 1; } }) }; }
        };
        c.canvases.push(cv);
        return cv;
    };
    const stageEl = {
        children: [], clientWidth: 350, clientHeight: 600, getBoundingClientRect: () => ({ width: 350, height: 600 }),
        appendChild(k) { k.parentNode = stageEl; stageEl.children.push(k); return k; },
        removeChild(k) { stageEl.children = stageEl.children.filter((x) => x !== k); k.parentNode = null; }
    };
    const FRONT = 'data:front', BACK = 'data:back';
    const sb = {
        console, performance: { now: () => w.t }, setTimeout: w.setTimeout,
        clearTimeout: (id) => { w.timers = w.timers.filter((x) => x.id !== id); },
        requestAnimationFrame: (fn) => { const id = ++w.seq; w.rafs.set(id, fn); c.rafRequests = (c.rafRequests || 0) + 1; return id; },
        cancelAnimationFrame: (id) => { c.rafCancel++; w.rafs.delete(id); },
        document: { createElement: (t) => (t === 'canvas' ? mkCanvas() : {}), documentElement: { clientWidth: 390 } },
        navigator: { hardwareConcurrency: 8 }, devicePixelRatio: 2, innerWidth: 390,
        addEventListener(t, f) { c.win[t] = (c.win[t] || 0) + 1; (c.winHandlers[t] = c.winHandlers[t] || []).push(f); },
        removeEventListener(t, f) { const l = c.winHandlers[t] || []; if (l.includes(f)) { c.win[t]--; c.winHandlers[t] = l.filter((x) => x !== f); } },
        Image: class { set src(v) { w.setTimeout(() => { if (c.failFront && v === FRONT) { this.onerror && this.onerror(); } else { this.onload && this.onload(); } }, c.imageMs || 20); } },
        StageTarotTextures: Object.freeze({ back: BACK, front: FRONT, width: 512, height: 768 })
    };
    sb.THREE = makeThree(c);
    vm.createContext(sb);
    ['js/stage/themes/tarot-3d-face.js', 'js/stage/themes/tarot-3d.js'].forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    return { c, w, sb, stageEl };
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
    assert.equal(c.win.resize || 0, 0, label + ': resize リスナーが外れる');
    assert.equal(c.win.orientationchange || 0, 0, label + ': orientationchange リスナーが外れる');
    c.canvases.forEach((cv) => assert.equal(cv.cvListeners, 0, label + ': canvas のリスナーが外れる'));
    c.canvases.filter((cv) => cv.className !== 'tr3d-canvas').forEach((cv) => assert.equal(cv.width + cv.height, 0, label + ': 2D canvas は 0x0'));
    assert.equal(W.w.rafs.size, 0, label + ': 予約された rAF が残らない');
}

test('a) 通しで流すと 4600ms 付近で終わり、phase が順に1回ずつ通知され、後始末される', async () => {
    const W = makeWorld({});
    const s = start(W);
    await until(W, () => s.out.done, true);
    assert.ok(s.out.ok);
    assert.ok(s.out.ms >= 4600 && s.out.ms <= 4700, 'ms=' + s.out.ms);
    assert.deepEqual(s.phases.map((p) => p[0]), ['descend', 'gather', 'flip', 'linger', 'shimmer']);
    assert.ok(s.phases.every((p) => p[1] === true));
    assert.ok(W.c.render > 100 && W.c.compileAsync === 1);
    assert.equal(W.c.rendererOpts.failIfMajorPerformanceCaveat, true);
    assertCleaned(W, '通し');
    assert.ok(W.c.mat > 0 && W.c.geo > 0 && W.c.tex > 0 && W.c.rt === 1, 'Material・Geometry・Texture・環境マップが dispose される');
});

test('b1) 画像待ちの途中で abort: AbortError で終わり、renderer は作られない', async () => {
    const W = makeWorld({});
    const s = start(W);
    await step(W, 5, true);
    s.ac.abort(); await flush();
    assert.equal(s.out.done, true);
    assert.equal(s.out.err.name, 'AbortError');
    assert.equal(W.c.renderers, 0);
    assert.equal(W.stageEl.children.length, 0);
    assert.equal(W.c.win.resize || 0, 0);
    await step(W, 200, true); // 遅れて画像が読めても何も起きない
    assert.equal(W.c.renderers, 0);
});

test('b2) 準備の await の途中（renderer を作った直後）で abort: 後始末が1回ずつ', async () => {
    const W = makeWorld({});
    const s = start(W);
    await until(W, () => W.c.renderers === 1 && !W.c.rafRequests, false);
    assert.equal(W.stageEl.children.length, 1);
    s.ac.abort(); await flush();
    assert.equal(s.out.err.name, 'AbortError');
    await step(W, 300, true);
    assertCleaned(W, '準備中');
    assert.equal(W.c.render, 0, '1枚も描かない');
    assert.equal(s.phases.length, 0);
});

test('b3) compileAsync を待っている間に abort: canvas はすぐ消え、GPU の後始末は確認が終わってから1回', async () => {
    const W = makeWorld({});
    const s = start(W);
    await until(W, () => W.c.compileAsync === 1, false);
    s.ac.abort(); await flush();
    assert.equal(s.out.err.name, 'AbortError');
    assert.equal(W.stageEl.children.length, 0, 'canvas はすぐ消える');
    assert.equal(W.c.rDispose, 0, '確認が走っている間は Material を捨てない');
    await step(W, 50, true);
    assertCleaned(W, 'compile 待ち');
    assert.equal(W.c.render, 0);
});

test('b4) 描画の途中（rAF）で abort: 後始末が1回ずつ、以後は描かず phase も出さない', async () => {
    const W = makeWorld({});
    const s = start(W);
    await until(W, () => W.c.render >= 5, true);
    const n = s.phases.length;
    s.ac.abort(); await flush();
    assert.equal(s.out.err.name, 'AbortError');
    const r = W.c.render;
    await step(W, 500, true);
    assert.equal(W.c.render, r);
    assert.equal(s.phases.length, n);
    assertCleaned(W, '描画中');
});

test('c) rAF が一度も呼ばれなくても、安全タイマーで 4600〜4700ms に終わる（準備に時間がかかっても同じ）', async () => {
    for (const imageMs of [20, 900]) {
        const W = makeWorld({ imageMs });
        const s = start(W);
        await until(W, () => s.out.done, false);
        assert.ok(s.out.ok, 'imageMs=' + imageMs);
        assert.ok(s.out.ms >= 4600 && s.out.ms <= 4700, `imageMs=${imageMs} ms=${s.out.ms}`);
        assertCleaned(W, 'safety ' + imageMs);
    }
});

test('d) 準備中に画像待ちが長引いても、期限は最初から数える（4700ms を越えない）', async () => {
    const W = makeWorld({ imageMs: 5000 }); // 画像が来ない
    const s = start(W);
    await until(W, () => s.out.done, true);
    assert.ok(s.out.ms <= 4700, 'ms=' + s.out.ms);
});

test('e) フレームが飛んで複数の phase を越えたら、全部通知するが latest は最後の1つだけ', async () => {
    const W = makeWorld({});
    const s = start(W);
    await until(W, () => W.c.render === 1, false); // 最初のフレームは準備の直後に1枚描かれる（descend だけ）
    assert.deepEqual(s.phases, [['descend', true]]);
    W.w.t += 2500; // 次のフレームまでに 2.5 秒飛ぶ
    await step(W, 0, true);
    assert.deepEqual(s.phases.slice(1), [['gather', false], ['flip', true]]);
    s.ac.abort(); await flush(); await step(W, 50, false);
});

test('f) 表面の画像が読めなくても（紙色の地に文字だけ）最後まで流れる。renderer が作れなければ AbortError ではない例外で終わる', async () => {
    const W = makeWorld({ failFront: true });
    const s = start(W);
    await until(W, () => s.out.done, true);
    assert.ok(s.out.ok);
    assertCleaned(W, '画像なし');

    const X = makeWorld({ rendererThrows: true });
    const sx = start(X);
    await until(X, () => sx.out.done, true);
    assert.ok(sx.out.err && sx.out.err.name !== 'AbortError');
    assert.equal(X.stageEl.children.length, 0);
    assert.equal(X.c.win.resize || 0, 0);
});

test('g) resize のあとすぐ1回描く。compileAsync が無ければ compile を使う', async () => {
    const W = makeWorld({ noCompileAsync: true });
    const s = start(W);
    await until(W, () => W.c.render >= 3, true);
    assert.equal(W.c.compile, 1);
    assert.equal(W.c.compileAsync, 0);
    const before = { r: W.c.render, s: W.c.setSize };
    W.c.winHandlers.resize.forEach((f) => f());
    assert.equal(W.c.setSize, before.s + 1);
    assert.equal(W.c.render, before.r + 1, 'setSize の直後に描く');
    s.ac.abort(); await flush(); await step(W, 50, false);
});

test('h) isSupported: 判定用の文脈に failIfMajorPerformanceCaveat を付け、調べた文脈はすぐ手放す', () => {
    const W = makeWorld({});
    assert.equal(W.sb.StageTarot3D.isSupported(), true);
    assert.ok(W.c.probeOpts.some((o) => o && o.failIfMajorPerformanceCaveat === true));
    assert.equal(W.c.probeLose, 1);
    delete W.sb.THREE;
    assert.equal(W.sb.StageTarot3D.isSupported(), false);
});
