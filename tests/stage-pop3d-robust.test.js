/**
 * ポップガチャ 3D の「壊れにくさ」のテスト（外部接続なし）。
 * - 同梱の three.min.js に、ポップが使う API が入っているか（版を替えて名前が消えたら気づく）
 * - 画面サイズ変更・スクロール・回転で layout() が走る経路（canvas は画面いっぱい。位置と画素数の上限）
 * - 準備中・描画中に WebGL の文脈が失われたら CSS 版へ切り替え、待機 → 結果まで進む
 * - 最初のフレームを描く前に安全タイマーが来たら、空の待機にせず結果へ進む
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePopWorld, makePopApp, step, until, start, assertCleaned, flush, tap, read } = require('./helpers/pop-world');

const ROOT = path.join(__dirname, '..');

test('r1) 同梱の three.min.js に、ポップが使う API が全部入っている（コードの THREE.* と .メソッド名を拾って照合）', () => {
    const vendor = fs.readFileSync(path.join(ROOT, 'js/vendor/three.min.js'), 'utf8');
    const used = new Set();
    ['js/stage/themes/pop-3d.js', 'js/stage/themes/pop-3d-medal.js', 'js/stage/themes/pop-3d-crowd.js', 'js/stage/themes/pop-3d-motion.js'].forEach((f) => {
        for (const m of read(f).matchAll(/THREE\.([A-Z][A-Za-z0-9]+)/g)) used.add(m[1]);
    });
    ['compileAsync', 'initTexture', 'setViewOffset', 'forceContextLoss', 'fromScene', 'setPixelRatio', 'toneMappingExposure', 'iridescence', 'clearcoat', 'emissiveMap', 'instanceMatrix', 'setMatrixAt'].forEach((n) => used.add(n));
    ['InstancedMesh', 'MeshPhysicalMaterial', 'PMREMGenerator', 'ACESFilmicToneMapping', 'SRGBColorSpace'].forEach((n) => assert.ok(used.has(n), n + ' を使っている前提'));
    const missing = [...used].filter((n) => !vendor.includes(n));
    assert.deepEqual(missing, [], 'three.min.js に無い名前: ' + missing.join(', '));
});

test('r2) layout: canvas は画面いっぱい。resize・orientationchange・scroll のたびに setSize と setViewOffset が走り、終わったら全部外れる', async () => {
    const W = makePopWorld({});
    const s = start(W);
    await until(W, () => W.c.render >= 3, true);
    assert.ok(W.c.size[0] > 0 && W.c.size[1] > 0);
    const cv = W.c.canvases.find((x) => x.className === 'pp3d-canvas');
    assert.ok(cv.style.left !== undefined && cv.style.top !== undefined, '演出エリアに合わせた位置が入る');
    for (const type of ['resize', 'orientationchange', 'scroll']) {
        assert.equal((W.c.win[type] || 0) > 0, true, type + ' を聞いている');
        const n = W.c.viewOffsets, z = W.c.setSize;
        W.c.winHandlers[type].slice().forEach((f) => f({}));
        await step(W, 40, true);
        assert.ok(W.c.viewOffsets > n && W.c.setSize > z, type + ' で layout が走る');
    }
    s.ac.abort(); await flush(); await step(W, 50, true);
    assertCleaned(W, '後始末');
    assert.equal(W.c.win.scroll || 0, 0, 'scroll リスナーが外れる');
});

test('r3) 画素数の上限: 大きい画面・高 DPR では setPixelRatio を下げる（約 250 万画素まで）', async () => {
    const W = makePopWorld({});
    W.sb.devicePixelRatio = 3; W.sb.document.documentElement.clientWidth = 1600; W.sb.document.documentElement.clientHeight = 1000;
    const s = start(W);
    await until(W, () => W.c.render >= 2, true);
    const [w, h] = W.c.size;
    assert.ok(W.c.pixelRatio < 2, 'DPR は 2 から下がる: ' + W.c.pixelRatio);
    assert.ok(w * h * W.c.pixelRatio * W.c.pixelRatio <= 2.5e6 * 1.01, '画素数 ' + w * h * W.c.pixelRatio ** 2);
    s.ac.abort(); await flush(); await step(W, 50, true);
    const X = makePopWorld({});
    X.sb.devicePixelRatio = 2;
    const sx = start(X);
    await until(X, () => X.c.render >= 2, true);
    assert.equal(X.c.pixelRatio, 2, 'スマホ大きさでは 2 のまま');
    sx.ac.abort(); await flush(); await step(X, 50, true);
});

test('r4) 最初のフレームを描く前に安全タイマーが来たら、空の待機にせず結果へ進む', async () => {
    const A = makePopApp({});
    const proto = A.sb.THREE.WebGLRenderer.prototype, orig = proto.compileAsync;
    proto.compileAsync = function () { return new Promise(() => {}); }; // 準備が終わらない（compileAsync が返らない）
    const o = A.run();
    await until(A, () => o.done, true, 9000);
    assert.ok(o.r.ok);
    assert.equal(A.holdBtn(), undefined, '空の待機（ボタンだけ）にならない');
    assert.equal(A.c.render, 0);
    assert.equal(A.logs.rendered, '114');
    proto.compileAsync = orig;
});

test('r4b) 準備の途中（最初のフレームの前）に resize・scroll が来ても描かない。原点のカプセルも仮の表（文字なし）も出ない。表の面は隠れたまま。最初のフレームのあとは従来どおり描く', async () => {
    const W = makePopWorld({});
    let reached = false;
    W.sb.THREE.WebGLRenderer.prototype.compileAsync = function () { reached = true; return new Promise(() => {}); }; // 場面はできたが、最初のフレームはまだ（準備が終わらない）
    const s = start(W);
    await until(W, () => reached, false, 3000);
    assert.ok(reached && W.c.render === 0);
    const front = W.c.groups.find((g) => g.children.length === 5).children[4].children[3];
    assert.equal(front.visible, false, '表の面は、最初のフレームの前から隠れている');
    const z = W.c.setSize;
    for (const type of ['resize', 'orientationchange', 'scroll']) W.c.winHandlers[type].slice().forEach((f) => f({}));
    await step(W, 40, false);
    assert.ok(W.c.setSize > z, 'layout は走る');
    assert.equal(W.c.render, 0, '準備の途中では描かない');
    s.ac.abort(); await flush(); await step(W, 700, false);
    assertCleaned(W, '準備中の resize');
    // 最初のフレームを描いたあとは、resize のたびにすぐ描く（r2）
    const X = makePopWorld({});
    const sx = start(X);
    await until(X, () => X.c.render >= 3, true);
    const n = X.c.render; X.c.winHandlers.resize.slice().forEach((f) => f({}));
    assert.equal(X.c.render, n + 1, 'フレームのあとは resize で1回描く');
    sx.ac.abort(); await flush(); await step(X, 50, true);
});

const lose = (A) => A.c.canvases.filter((x) => x.className === 'pp3d-canvas').forEach((cv) => (cv.handlers.webglcontextlost || []).forEach((f) => f({ preventDefault() {} })));

test('r5) 準備中に WebGL の文脈が失われたら、CSS 版へ切り替わって待機 → タップ → 結果', async () => {
    const A = makePopApp({});
    const o = A.run();
    await until(A, () => A.c.renderers === 1 && A.c.compileAsync === 1, false, 3000);
    lose(A);
    await until(A, () => !!A.holdBtn(), true, 9000);
    assert.equal(o.done, false, 'CSS 版でも待機に入る');
    await step(A, 400, true);
    await tap(A);
    await until(A, () => o.done, true, 2000);
    assert.ok(o.r.ok);
    assert.equal(A.logs.rendered, '114');
    assert.equal(A.c.rDispose, 1); assert.equal(A.c.lose, 1);
});

test('r6) 描画中に文脈が失われたら CSS 版へ。待機に入る前の失敗でも、待機 → 結果まで進む（途中で固まらない）', async () => {
    const A = makePopApp({});
    const o = A.run();
    await until(A, () => A.c.render >= 20 && A.w.t - 1000 < 3500, true, 9000);
    lose(A);
    await until(A, () => !!A.holdBtn(), true, 9000);
    assert.equal(o.done, false);
    await step(A, 400, true);
    await tap(A);
    await until(A, () => o.done, true, 2000);
    assert.ok(o.r.ok);
    assert.equal(A.logs.rendered, '114');
    assert.equal(A.logs.errors.length, 0, A.logs.errors.join('|'));
    assert.equal(A.c.rDispose, 1); assert.equal(A.c.lose, 1);
});

test('r7) THREE が無い・renderer が作れないときは、3D を試さず CSS 版で待機 → 結果へ', async () => {
    const A = makePopApp({ rendererThrows: true });
    const o = A.run();
    await until(A, () => !!A.holdBtn(), true, 9000);
    await step(A, 400, true);
    await tap(A);
    await until(A, () => o.done, true, 2000);
    assert.equal(A.logs.rendered, '114');
    const B = makePopApp({});
    delete B.sb.THREE;
    const ob = B.run();
    await until(B, () => !!B.holdBtn(), true, 9000);
    await step(B, 400, true);
    await tap(B);
    await until(B, () => ob.done, true, 2000);
    assert.equal(B.logs.rendered, '114');
});
