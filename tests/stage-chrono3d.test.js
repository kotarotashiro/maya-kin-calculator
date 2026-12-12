/**
 * 星巡りの刻 3D: StageChrono3D.play() を、偽の THREE・偽の DOM・偽の時計で実際に動かすテスト。外部接続なし。
 * 見ること: 後始末（dispose / forceContextLoss / canvas / リスナー）がどこで中断しても1回だけ、安全タイマー、phase の通知、
 * 5.2 秒より前にメダリオンが見えないこと、リングが外輪 → 中輪 → 内輪の順に正面へ収まること、待機（タップして鑑定結果を見る）、画面の大きさへの収まり。
 * 3幕の中身（目印・目盛り・溜め・カメラ）は tests/stage-chrono-acts.test.js。
 * 偽の世界は tests/helpers/chrono-world.js（tarot-world.js の部品を使い回す）。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeChronoWorld, step, until, start, assertCleaned, assertHoldCleaned, flush, fire, tap, undisposed, medalGroup, ringPivots, beadOf, artGroup, ROOT } = require('./helpers/chrono-world');

const PHASES = ['year', 'crest', 'tone', 'align', 'hush', 'birth', 'glow'];
const FILES = ['js/stage/themes/chrono-3d-parts.js', 'js/stage/themes/chrono-3d-marks.js', 'js/stage/themes/chrono-3d-motion.js', 'js/stage/themes/chrono-3d-face.js', 'js/stage/themes/chrono-3d.js', 'js/stage/themes/chrono.js'];
const secs = (W, s) => (W.w.t - s.t0) / 1000;
const medalOpacities = (g) => [g.children[0].material.opacity, g.children[3].material.opacity];

test('a) 通しで流すと 7000ms 付近で終わり、phase が順に1回ずつ通知され、全部 dispose される。光は通常合成', async () => {
    const W = makeChronoWorld({});
    const s = start(W);
    await until(W, () => s.out.done, true);
    assert.ok(s.out.ok);
    assert.ok(s.out.ms >= 7000 && s.out.ms <= 7100, 'ms=' + s.out.ms);
    assert.deepEqual(s.phases.map((p) => p[0]), PHASES);
    assert.ok(s.phases.every((p) => p[1] === true));
    assert.ok(W.c.render > 100 && W.c.compileAsync === 1);
    assert.equal(W.c.rendererOpts.failIfMajorPerformanceCaveat, true);
    assert.equal(W.c.rendererOpts.alpha, true, '背景は透明');
    assertCleaned(W, '通し');
    assert.ok(W.c.tracked.length > 40 && undisposed(W) === 0, 'Geometry・Material・Texture が全部 dispose される（残り ' + undisposed(W) + '）');
    assert.equal(W.c.rt, 1, '環境マップ（PMREM の出力）も dispose される');
    assert.ok(W.c.canvases.some((cv) => cv.className === 'ch3d-canvas'));
    assert.ok(W.c.tracked.every((x) => x.blending === undefined), '加算合成は使わない（縁がカクッと切れる光を作らない）');
    assert.ok(s.times.length > 100 && s.times.every((t, i) => i === 0 || t >= s.times[i - 1]) && s.times[s.times.length - 1] <= 7.0, 'onTime は増えながら 7.0 秒まで');
    assert.ok(s.times[s.times.length - 1] > 6.9);
});

test('b1) 準備の途中（renderer を作った直後）で abort: 後始末が1回ずつ、1枚も描かない', async () => {
    const W = makeChronoWorld({});
    const s = start(W);
    await until(W, () => W.c.renderers === 1 && !W.c.rafRequests, false);
    assert.equal(W.stageEl.children.length, 1);
    s.ac.abort(); await flush();
    assert.equal(s.out.err.name, 'AbortError');
    await step(W, 300, true);
    assertCleaned(W, '準備中');
    assert.equal(W.c.render, 0);
    assert.equal(s.phases.length, 0);
});

test('b2) compileAsync を待っている間に abort: canvas はすぐ消え、GPU の後始末は確認が終わってから1回', async () => {
    const W = makeChronoWorld({});
    const s = start(W);
    await until(W, () => W.c.compileAsync === 1, false);
    s.ac.abort(); await flush();
    assert.equal(s.out.err.name, 'AbortError');
    assert.equal(W.stageEl.children.length, 0);
    assert.equal(W.c.rDispose, 0, '確認が走っている間は Material を捨てない');
    await step(W, 50, true);
    assertCleaned(W, 'compile 待ち');
    assert.equal(W.c.render, 0);
});

test('b3) 描画の途中（rAF）と 5.4 秒のメダリオン出現のさなかで abort: 後始末が1回ずつ、以後は描かず phase も出さない。全部 dispose', async () => {
    const W = makeChronoWorld({});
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
    assert.equal(undisposed(W), 0);
    const X = makeChronoWorld({});
    const sx = start(X);
    await until(X, () => secs(X, sx) >= 5.4, true);
    sx.ac.abort(); await flush();
    assert.equal(sx.out.err.name, 'AbortError');
    assertCleaned(X, '出現中');
    assert.equal(undisposed(X), 0);
    const Y = makeChronoWorld({});
    const ac = new AbortController(); ac.abort();
    const sy = start(Y, { signal: ac.signal });
    await flush();
    assert.equal(sy.out.err.name, 'AbortError', 'abort 済みの signal では何も作らない');
    assert.equal(Y.c.renderers, 0);
    assert.equal(Y.stageEl.children.length, 0);
});

test('c) rAF が一度も呼ばれなくても、安全タイマーで 7000〜7100ms に終わる（準備に時間がかかっても同じ）', async () => {
    for (const imageMs of [20, 900]) {
        const W = makeChronoWorld({ imageMs });
        const s = start(W);
        await until(W, () => s.out.done, false);
        assert.ok(s.out.ok, 'imageMs=' + imageMs);
        assert.ok(s.out.ms >= 7000 && s.out.ms <= 7100, `imageMs=${imageMs} ms=${s.out.ms}`);
        assertCleaned(W, 'safety ' + imageMs);
    }
});

test('d) フレームが飛んで複数の phase を越えたら、全部通知するが latest は最後の1つだけ', async () => {
    const W = makeChronoWorld({});
    const s = start(W);
    await until(W, () => W.c.render === 1, false);
    assert.deepEqual(s.phases, [['year', true]]);
    W.w.t += 6500;
    await step(W, 0, true);
    assert.deepEqual(s.phases.slice(1), [['crest', false], ['tone', false], ['align', false], ['hush', false], ['birth', false], ['glow', true]]);
    s.ac.abort(); await flush(); await step(W, 50, false);
});

test('e) メダリオンの画像が読めなくても（代わりの絵に文字だけ）最後まで流れる。renderer が作れなければ AbortError ではない例外で終わる', async () => {
    const W = makeChronoWorld({ failMedal: true });
    const s = start(W);
    await until(W, () => s.out.done, true);
    assert.ok(s.out.ok);
    assertCleaned(W, '画像なし');
    const X = makeChronoWorld({ rendererThrows: true });
    const sx = start(X);
    await until(X, () => sx.out.done, true);
    assert.ok(sx.out.err && sx.out.err.name !== 'AbortError');
    assert.equal(X.stageEl.children.length, 0);
    assert.equal(X.c.win.resize || 0, 0);
});

test('f) isSupported: 文脈を調べたあとは手放す。素材（StageChronoTextures）・部品が無ければ false', async () => {
    const W = makeChronoWorld({});
    assert.equal(W.sb.StageChrono3D.isSupported(), true);
    assert.equal(W.c.probeLose, 1);
    assert.equal(W.c.probeOpts[0].failIfMajorPerformanceCaveat, true);
    assert.equal(W.sb.StageChrono3D.isSupported(), true);
    assert.equal(W.c.probeLose, 1, '2回目は調べ直さない');
    for (const k of ['StageChronoTextures', 'StageChronoFace', 'StageChronoParts', 'THREE']) {
        const X = makeChronoWorld({});
        X.sb[k] = undefined;
        assert.equal(X.sb.StageChrono3D.isSupported(), false, k + ' が無ければ false');
    }
});

test('g) ネタバレ防止: 5.2 秒（誕生）より前はメダリオンが一瞬も見えない（visible=false・不透明度 0）。5.2 秒で現れ、浮かび上がって完全に不透明になる', async () => {
    const W = makeChronoWorld({});
    const s = start(W);
    await until(W, () => W.c.render >= 1, true);
    const md = medalGroup(W);
    assert.ok(md, 'メダリオンの Group が見つかる');
    const pre = [], post = [];
    for (let i = 0; i < 600; i++) {
        await step(W, 16, true);
        const t = secs(W, s);
        if (t < 5.2) pre.push({ vis: md.visible, op: medalOpacities(md) });
        else post.push({ t, vis: md.visible, op: medalOpacities(md) });
        if (t > 6.1) break;
    }
    assert.ok(pre.length > 300, '5.2 秒より前を十分に見た: ' + pre.length);
    assert.ok(pre.every((q) => q.vis === false && q.op[0] === 0 && q.op[1] === 0), '5.2 秒より前は見えない（溜めの間も）');
    assert.ok(post[0].vis === true && post[0].op[1] < 0.2, '5.2 秒で出始める（最初は透明に近い）');
    const mid = post.find((q) => q.t > 5.65), end = post.find((q) => q.t > 6.05);
    assert.ok(mid.op[1] > 0.3 && mid.op[1] < 1 && end.op[1] > 0.95, '浮かび上がって不透明になる: ' + mid.op[1] + ' → ' + end.op[1]);
    assert.ok(W.c.canvases.some((cv) => cv.used2d && cv.width === 1024), '表面の絵は 1024x1024 の canvas に描く');
    s.ac.abort(); await flush(); await step(W, 50, false);
});

test('h) 3 つのリングは、最初は別々の角度で交差し、外輪（2.0 秒）→ 中輪（3.4 秒）→ 内輪（4.6 秒）の順に1つずつ正面へ収まり、光の粒は頂点にそろう。半径は 1.38 / 1.18 / 0.98', async () => {
    const W = makeChronoWorld({});
    const s = start(W);
    await until(W, () => W.c.render >= 1, true);
    const pv = ringPivots(W);
    assert.equal(pv.length, 3);
    await until(W, () => secs(W, s) >= 1.0, true);
    const tilts = pv.map((p) => p.rotation.x);
    assert.ok(tilts.every((x) => Math.abs(x) > 0.2), '1 秒ごろは3つとも傾いている: ' + tilts.join(','));
    assert.ok(new Set(tilts.map((x) => x.toFixed(2))).size === 3, '傾きは別々');
    const front = (p, i) => {
        assert.ok(Math.abs(p.rotation.x) < 1e-6, `リング${i}: 傾きが正面（x=0）`);
        assert.ok(Math.abs(Math.sin(p.rotation.y)) < 1e-6 && Math.cos(p.rotation.y) > 0, `リング${i}: 直径まわりの回転が整数周（表を向く）`);
        const b = beadOf(p).position, r = [1.38, 1.18, 0.98][i];
        assert.ok(Math.abs(b.x) < 0.12 && b.y > r * 0.95, `リング${i}: 光の粒が頂点にそろう（${b.x}, ${b.y}）`);
        assert.ok(Math.abs(Math.hypot(b.x, b.y) - r) < 1e-9, `リング${i}: 光の粒は半径 ${r} の軌道の上`);
    };
    const isFront = (p) => Math.abs(p.rotation.x) < 1e-6 && Math.abs(Math.sin(p.rotation.y)) < 1e-6;
    await until(W, () => secs(W, s) >= 2.1, true);
    front(pv[0], 0);
    assert.ok(!isFront(pv[1]) && !isFront(pv[2]), '2.1 秒: 外輪だけが収まり、中輪・内輪はまだ回っている');
    await until(W, () => secs(W, s) >= 3.5, true);
    front(pv[0], 0); front(pv[1], 1);
    assert.ok(!isFront(pv[2]), '3.5 秒: 内輪はまだ');
    await until(W, () => secs(W, s) >= 4.7, true);
    pv.forEach(front);
    assert.deepEqual(Array.from(W.sb.StageChronoParts.RADII), [1.38, 1.18, 0.98]);
    s.ac.abort(); await flush(); await step(W, 50, false);
});

// ---------- 待機 ----------
const results = { holds: 0 };
async function toHold(W, extra) {
    const s = start(W, Object.assign({ onHold: () => { results.holds++; } }, extra));
    await until(W, () => !!(W.c.buttons || []).find((b) => /ch-hold-btn/.test(b.className)), true, 9000);
    return s;
}

test('i1) 待機: 7.0 秒で onHold を呼んで終わらず、ボタン（ch-hold-btn・「タップして鑑定結果を見る」）が出る。30秒たっても進まない。タップで 220ms フェードして終わる', async () => {
    results.holds = 0;
    const W = makeChronoWorld({});
    const s = await toHold(W);
    const btn = W.c.buttons.find((b) => /ch-hold-btn/.test(b.className));
    assert.equal(btn.textContent, 'タップして鑑定結果を見る');
    assert.ok(/is-abs/.test(btn.className) && !/tr-hold-btn/.test(btn.className));
    assert.equal(results.holds, 1);
    assert.ok(W.w.t - s.t0 <= 7100, 'holdBegin は 7.1 秒以内: ' + (W.w.t - s.t0));
    assert.ok(W.stageEl.classes.has('tr-holding'));
    for (let i = 0; i < 300; i++) await step(W, 100, true); // 30 秒
    assert.equal(s.out.done, false, '待機に時間制限は無い');
    await tap(W);
    const cv = W.c.canvases.find((x) => x.className === 'ch3d-canvas');
    assert.equal(cv.style.opacity, '0', '天球儀がフェードアウトする');
    await step(W, 120, true);
    assert.equal(s.out.done, false, 'フェード中（220ms）はまだ終わらない');
    await step(W, 130, true);
    assert.ok(s.out.ok);
    assertHoldCleaned(W, '待機');
    assert.equal(undisposed(W), 0);
});

test('i2) 待機: スキップ（abort）はすぐ終わる。Space でも進む。待機中は 3D が描き続ける', async () => {
    const W = makeChronoWorld({});
    const s = await toHold(W);
    const r = W.c.render;
    for (let i = 0; i < 30; i++) await step(W, 16, true);
    assert.ok(W.c.render > r + 10);
    s.ac.abort(); await flush();
    assert.equal(s.out.err.name, 'AbortError');
    assertHoldCleaned(W, 'スキップ');
    const X = makeChronoWorld({});
    const sx = await toHold(X);
    await step(X, 400, true);
    await fire(X, 'keydown', { key: ' ', target: { tagName: 'BODY' }, preventDefault() {} });
    await step(X, 500, true);
    assert.ok(sx.out.ok);
    assertHoldCleaned(X, 'Space');
});

test('i3) 待機: ポインターに合わせて天球儀が立体的に傾き（右と左で向きが変わる）、光沢が追従する', async () => {
    const W = makeChronoWorld({});
    const s = await toHold(W);
    const art = artGroup(W), md = medalGroup(W);
    assert.ok(art && md);
    await fire(W, 'pointermove', { clientX: 390, clientY: 400 });
    await step(W, 1500, true);
    const right = art.rotation.y, sheenR = md.children[4].material.map.offset.x;
    await fire(W, 'pointermove', { clientX: 0, clientY: 400 });
    await step(W, 1500, true);
    const left = art.rotation.y, sheenL = md.children[4].material.map.offset.x;
    assert.ok(right - left > 0.3, `right=${right} left=${left}`);
    assert.ok(sheenL - sheenR > 0.3, '光沢の筋がポインターに追従: ' + sheenR + ' / ' + sheenL);
    s.ac.abort(); await flush();
});

test('i4) 待機: 30 秒を超えたら描画を間引く（勝手には進めない）', async () => {
    const W = makeChronoWorld({});
    const s = await toHold(W);
    let r = W.c.render;
    for (let i = 0; i < 120; i++) await step(W, 16, true);
    const early = W.c.render - r;
    for (let i = 0; i < 1900; i++) await step(W, 16, true); // 30 秒超
    r = W.c.render;
    for (let i = 0; i < 120; i++) await step(W, 16, true);
    const late = W.c.render - r;
    assert.ok(late < early / 2, `early=${early} late=${late}`);
    assert.equal(s.out.done, false);
    s.ac.abort(); await flush();
});

test('i5) 待機の部品が作れず例外になっても、固まらずに終わる。待機の部品が無ければ onHold が来ても 7.0 秒で終わる', async () => {
    results.holds = 0;
    const W = makeChronoWorld({});
    W.sb.StageTarotHold.create = () => { throw new Error('boom'); };
    const s = start(W, { onHold: () => { results.holds++; } });
    await until(W, () => s.out.done, true, 9000);
    assert.ok(s.out.ok);
    assert.equal(results.holds, 1);
    assertCleaned(W, '部品の例外');
    const X = makeChronoWorld({});
    X.sb.StageTarotHold = undefined;
    const sx = start(X, { onHold: () => { results.holds++; } });
    await until(X, () => sx.out.done, true, 9000);
    assert.ok(sx.out.ok && sx.out.ms <= 7100);
    assert.equal(results.holds, 1, '待機できないので onHold は呼ばない');
    assert.equal((X.c.buttons || []).length, 0);
});

test('i6) 待機中に WebGL の文脈が失われても、固まらずに終わる', async () => {
    const W = makeChronoWorld({});
    const s = await toHold(W);
    const cv = W.c.canvases.find((x) => x.className === 'ch3d-canvas');
    cv.handlers.webglcontextlost.forEach((f) => f({ preventDefault() {} }));
    await flush();
    assert.ok(s.out.err && /contextlost/.test(s.out.err.message));
    assertHoldCleaned(W, '文脈喪失');
});

// ---------- 画面への収まり ----------
const TAN = Math.tan(17 * Math.PI / 180);
/** 画面（viewport）と演出エリアの大きさを決めて、at 秒（既定 5.05 = カメラが最も寄った溜め）まで流し、カメラから見える大きさ（ワールド単位）を返す */
async function frameFor(vw, vh, rect, dpr, at) {
    const W = makeChronoWorld({});
    W.sb.document.documentElement.clientWidth = vw; W.sb.document.documentElement.clientHeight = vh;
    W.sb.innerWidth = vw; W.sb.devicePixelRatio = dpr || 2;
    W.stageEl.getBoundingClientRect = () => rect; W.stageEl.clientWidth = rect.width; W.stageEl.clientHeight = rect.height;
    const s = start(W);
    await until(W, () => secs(W, s) >= (at || 5.05), true);
    const cp = W.c.camera.position, d = Math.hypot(cp.x, cp.y + 0.3, cp.z), visH = 2 * d * TAN, visW = visH * W.c.camera.aspect;
    const out = { visW, visH, stageH: visH * rect.height / vh, stageW: visW * rect.width / vw, size: W.c.size, pr: W.c.pixelRatio, offset: W.c.viewOffset };
    s.ac.abort(); await flush(); await step(W, 50, false);
    return out;
}

test('j) 大きさ: カメラが最も寄ったとき（5.05 秒）も、細い画面（320x568）でも横長の PC 画面（1280x720）でも、リング（直径 約 2.86）が演出エリアからはみ出さない。待機（7.0 秒）はもう少し余白がある。setViewOffset で演出エリアの中心に置く', async () => {
    const R = { narrow: [320, 568, { width: 320, height: 568, left: 0, top: 0 }], phone: [390, 844, { width: 358, height: 608, left: 16, top: 90 }], wide: [1280, 720, { width: 560, height: 518, left: 360, top: 100 }] };
    for (const [name, a] of Object.entries(R)) {
        const push = await frameFor(a[0], a[1], a[2], 2, 5.05);
        assert.ok(Math.min(push.stageW, push.stageH) >= 2.95, `${name} 寄り: ${push.stageW} x ${push.stageH}`);
        const hold = await frameFor(a[0], a[1], a[2], 2, 7.05);
        assert.ok(hold.stageW >= push.stageW - 1e-9 && Math.min(hold.stageW, hold.stageH) >= 3.2, `${name} 待機: ${hold.stageW} x ${hold.stageH}`);
        assert.ok(push.offset && push.offset.length === 6);
    }
    const start0 = await frameFor(320, 568, R.narrow[2], 2, 0.5);
    assert.ok(start0.stageW > 3.9, '第1幕は少し引いて始まる: ' + start0.stageW);
});

test('k) 画素数の上限: 大きい画面・高 DPR では解像度を落とし、canvas は約 250 万画素以内', async () => {
    const big = await frameFor(1920, 1080, { width: 700, height: 700, left: 610, top: 100 }, 3, 3.2);
    assert.ok(big.size[0] * big.size[1] * big.pr * big.pr <= 2.5e6 * 1.001, `px=${big.size[0] * big.size[1] * big.pr * big.pr}`);
    const small = await frameFor(390, 844, { width: 358, height: 608, left: 16, top: 90 }, 2, 3.2);
    assert.equal(small.pr, 2, '小さい画面は DPR 2 まで');
});

test('l) 作りの決まり: 1ファイル500行以内・結果の文字を HTML にしない（innerHTML なし）・外部通信なし・読み込み時に THREE も DOM も触らない', () => {
    for (const f of [...FILES, 'css/stage/theme-chrono-play.css', 'tests/stage-chrono3d.test.js', 'tests/stage-chrono-flow.test.js', 'tests/stage-chrono-face.test.js', 'tests/stage-chrono-acts.test.js', 'tests/helpers/chrono-world.js']) {
        const p = path.join(ROOT, f);
        assert.ok(fs.existsSync(p), f + ' が無い');
        const src = fs.readFileSync(p, 'utf8');
        assert.ok(src.split('\n').length <= 500, f + ' は500行以内');
        if (f.startsWith('js/')) {
            assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(src), f + ': HTML を組み立てない');
            assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\//.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), f + ': 外部通信なし');
        }
    }
    // THREE も DOM も無い世界で読み込める（chrono-world の CssWorld は THREE を持たない）
    const { makeChronoCssWorld } = require('./helpers/chrono-world');
    const C = makeChronoCssWorld();
    assert.equal(C.sb.StageThemes.get('chrono').id, 'chrono');
    assert.equal(C.sb.StageChrono3D.isSupported(), false);
});
