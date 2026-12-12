/**
 * ポップガチャ 3D: StagePop3D.play() を、偽の THREE・偽の DOM・偽の時計で実際に動かすテスト。外部接続なし。
 * 見ること: 後始末（dispose / forceContextLoss / canvas / リスナー）がどこで中断しても1回だけ、安全タイマー、phase の通知、
 * 待機（タップして結果をみる）。偽の世界は tests/helpers/pop-world.js（tarot-world.js の部品を使い回す）。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makePopWorld, step, until, start, assertCleaned, assertHoldCleaned, flush, fire, tap, undisposed } = require('./helpers/pop-world');

const PHASES = ['crank', 'crank2', 'gachan', 'drop', 'land', 'bounce2', 'bounce3', 'shake', 'shake2', 'shake3', 'feint', 'tilt', 'swell', 'open', 'prize', 'linger', 'shimmer'];

test('a) 通しで流すと 7000ms 付近で終わり、phase が順に1回ずつ通知され、全部 dispose される', async () => {
    const W = makePopWorld({});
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
    assert.ok(W.c.tracked.length > 20 && undisposed(W) === 0, 'Geometry・Material・Texture が全部 dispose される（残り ' + undisposed(W) + '）');
    assert.ok(W.c.rt === 1, '環境マップ');
    assert.equal(W.c.inst, 4, 'InstancedMesh（紙吹雪・星・奥の玉の上下）も解放される');
    assert.ok(W.c.canvases.some((cv) => cv.className === 'pp3d-canvas'));
});

test('b1) 準備の途中（renderer を作った直後）で abort: 後始末が1回ずつ、1枚も描かない', async () => {
    const W = makePopWorld({});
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
    const W = makePopWorld({});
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

test('b3) 描画の途中（rAF）で abort: 後始末が1回ずつ、以後は描かず phase も出さない。全部 dispose', async () => {
    const W = makePopWorld({});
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
});

test('b4) 開封のさなか（5.2秒）の abort でも後始末が1回ずつ。すでに abort 済みの signal では何も作らない', async () => {
    const W = makePopWorld({});
    const s = start(W);
    await until(W, () => W.w.t - s.t0 >= 5200, true);
    s.ac.abort(); await flush();
    assert.equal(s.out.err.name, 'AbortError');
    assertCleaned(W, '開封中');
    const X = makePopWorld({});
    const ac = new AbortController(); ac.abort();
    const sx = start(X, { signal: ac.signal });
    await flush();
    assert.equal(sx.out.err.name, 'AbortError');
    assert.equal(X.c.renderers, 0);
    assert.equal(X.stageEl.children.length, 0);
});

test('c) rAF が一度も呼ばれなくても、安全タイマーで 7000〜7100ms に終わる（準備に時間がかかっても同じ）', async () => {
    for (const imageMs of [20, 900]) {
        const W = makePopWorld({ imageMs });
        const s = start(W);
        await until(W, () => s.out.done, false);
        assert.ok(s.out.ok, 'imageMs=' + imageMs);
        assert.ok(s.out.ms >= 7000 && s.out.ms <= 7100, `imageMs=${imageMs} ms=${s.out.ms}`);
        assertCleaned(W, 'safety ' + imageMs);
    }
});

test('d) フレームが飛んで複数の phase を越えたら、全部通知するが latest は最後の1つだけ', async () => {
    const W = makePopWorld({});
    const s = start(W);
    await until(W, () => W.c.render === 1, false);
    assert.deepEqual(s.phases, [['crank', true]]);
    W.w.t += 5200;
    await step(W, 0, true);
    const rest = s.phases.slice(1);
    assert.deepEqual(rest.map((p) => p[0]), PHASES.slice(1, PHASES.indexOf('prize') + 1), '5.2 秒まで飛んでも、通過した phase は全部通知する');
    assert.deepEqual(rest.map((p) => p[1]), rest.map((p, i) => i === rest.length - 1), 'latest は最後の1つだけ');
    s.ac.abort(); await flush(); await step(W, 50, false);
});

test('e) メダルの画像が読めなくても（代わりの絵に文字だけ）最後まで流れる。renderer が作れなければ AbortError ではない例外で終わる', async () => {
    const W = makePopWorld({ failMedal: true });
    const s = start(W);
    await until(W, () => s.out.done, true);
    assert.ok(s.out.ok);
    assertCleaned(W, '画像なし');
    const X = makePopWorld({ rendererThrows: true });
    const sx = start(X);
    await until(X, () => sx.out.done, true);
    assert.ok(sx.out.err && sx.out.err.name !== 'AbortError');
    assert.equal(X.stageEl.children.length, 0);
    assert.equal(X.c.win.resize || 0, 0);
});

test('f) isSupported: 文脈を調べたあとは手放す。素材（StagePopTextures）が無ければ false', async () => {
    const W = makePopWorld({});
    assert.equal(W.sb.StagePop3D.isSupported(), true);
    assert.equal(W.c.probeLose, 1);
    assert.equal(W.c.probeOpts[0].failIfMajorPerformanceCaveat, true);
    assert.equal(W.sb.StagePop3D.isSupported(), true);
    assert.equal(W.c.probeLose, 1, '2回目は調べ直さない');
    const X = makePopWorld({});
    X.sb.StagePopTextures = undefined;
    assert.equal(X.sb.StagePop3D.isSupported(), false);
});

// ---------- 待機 ----------
const results = { holds: 0 };
async function toHold(W, extra) {
    const s = start(W, Object.assign({ onHold: () => { results.holds++; } }, extra));
    await until(W, () => !!(W.c.buttons || []).find((b) => /pp-hold-btn/.test(b.className)), true, 9000);
    return s;
}
const medalRot = (W) => W.c.groups.find((g) => g.children.length === 6).rotation;

test('g1) 待機: 7 秒で onHold を呼んで終わらず、ボタン（pp-hold-btn・「タップして結果をみる」）が出る。30秒たっても進まない。タップで 220ms フェードして終わる', async () => {
    results.holds = 0;
    const W = makePopWorld({});
    const s = await toHold(W);
    const btn = W.c.buttons.find((b) => /pp-hold-btn/.test(b.className));
    assert.equal(btn.textContent, 'タップして結果をみる');
    assert.ok(/is-abs/.test(btn.className) && !/tr-hold-btn/.test(btn.className));
    assert.equal(results.holds, 1);
    assert.ok(W.w.t - s.t0 <= 7100, 'holdBegin は 7.1 秒以内: ' + (W.w.t - s.t0));
    assert.ok(W.stageEl.classes.has('tr-holding'));
    for (let i = 0; i < 300; i++) await step(W, 100, true); // 30 秒
    assert.equal(s.out.done, false, '待機に時間制限は無い');
    await tap(W);
    const cv = W.c.canvases.find((x) => x.className === 'pp3d-canvas');
    assert.equal(cv.style.opacity, '0', 'メダルがフェードアウトする');
    await step(W, 120, true);
    assert.equal(s.out.done, false, 'フェード中（220ms）はまだ終わらない');
    await step(W, 130, true);
    assert.ok(s.out.ok);
    assertHoldCleaned(W, '待機');
    assert.equal(undisposed(W), 0);
});

test('g2) 待機: スキップ（abort）はすぐ終わる。Enter・Space でも進む。待機中は 3D が描き続ける', async () => {
    const W = makePopWorld({});
    const s = await toHold(W);
    const r = W.c.render;
    for (let i = 0; i < 30; i++) await step(W, 16, true);
    assert.ok(W.c.render > r + 10);
    s.ac.abort(); await flush();
    assert.equal(s.out.err.name, 'AbortError');
    assertHoldCleaned(W, 'スキップ');
    const X = makePopWorld({});
    const sx = await toHold(X);
    await step(X, 400, true);
    await fire(X, 'keydown', { key: ' ', target: { tagName: 'BODY' }, preventDefault() {} });
    await step(X, 500, true);
    assert.ok(sx.out.ok);
    assertHoldCleaned(X, 'Space');
});

test('g3) 待機: ポインターに合わせてメダルが傾く（右と左で向きが変わる）', async () => {
    const W = makePopWorld({});
    const s = await toHold(W);
    await fire(W, 'pointermove', { clientX: 390, clientY: 400 });
    await step(W, 1500, true);
    const right = medalRot(W).y;
    await fire(W, 'pointermove', { clientX: 0, clientY: 400 });
    await step(W, 1500, true);
    const left = medalRot(W).y;
    assert.ok(right - left > 0.3, `right=${right} left=${left}`);
    s.ac.abort(); await flush();
});

test('g4) 待機: 30 秒を超えたら描画を間引く（勝手には進めない）', async () => {
    const W = makePopWorld({});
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

test('g5) 待機の部品が作れず例外になっても、固まらずに終わる。待機の部品が無ければ onHold が来ても 7 秒で終わる', async () => {
    results.holds = 0;
    const W = makePopWorld({});
    W.sb.StageTarotHold.create = () => { throw new Error('boom'); };
    const s = start(W, { onHold: () => { results.holds++; } });
    await until(W, () => s.out.done, true, 9000);
    assert.ok(s.out.ok);
    assert.equal(results.holds, 1);
    assertCleaned(W, '部品の例外');
    const X = makePopWorld({});
    X.sb.StageTarotHold = undefined;
    const sx = start(X, { onHold: () => { results.holds++; } });
    await until(X, () => sx.out.done, true, 9000);
    assert.ok(sx.out.ok && sx.out.ms <= 7100);
    assert.equal(results.holds, 1, '待機できないので onHold は呼ばない');
    assert.equal((X.c.buttons || []).length, 0);
});

test('g6) 待機中に WebGL の文脈が失われても、固まらずに終わる', async () => {
    const W = makePopWorld({});
    const s = await toHold(W);
    const cv = W.c.canvases.find((x) => x.className === 'pp3d-canvas');
    cv.handlers.webglcontextlost.forEach((f) => f({ preventDefault() {} }));
    await flush();
    assert.ok(s.out.err && /contextlost/.test(s.out.err.message));
    assertHoldCleaned(W, '文脈喪失');
});

test('n) ネタバレ防止: 開封前のメダルは裏（rotation.y=π）・低め（y=0.18）・表の面は描かない。開封の瞬間は姿勢が飛ばず、裏から回って表（1.5回転）で止まる', async () => {
    const W = makePopWorld({});
    const s = start(W);
    await until(W, () => W.c.render >= 1, true);
    const grp = W.c.groups.find((g) => g.children.length === 6);
    const front = grp.children[3];
    const pre = [], post = [];
    for (let i = 0; i < 500; i++) {
        await step(W, 16, true);
        const t = (W.w.t - s.t0) / 1000;
        if (t < 4.95) pre.push({ ry: grp.rotation.y, rx: grp.rotation.x, y: grp.position.y, vis: front.visible });
        else if (t < 4.99) post.push({ ry: grp.rotation.y, rx: grp.rotation.x, y: grp.position.y, vis: front.visible, t });
        if (t > 5.0) break;
    }
    assert.ok(pre.length > 100, '開封前を十分に見た: ' + pre.length);
    assert.ok(pre.every((q) => Math.abs(q.ry - Math.PI) < 1e-9 && Math.abs(q.rx - 0.18) < 1e-9), '開封前は裏向き・x=0.18');
    assert.ok(pre.every((q) => Math.abs(q.y - 0.18) < 0.07 && q.y < 0.3), '開封前は低め（揺れの幅を除いて 0.18）');
    assert.ok(pre.every((q) => q.vis === false), '開封前は表の面を描かない');
    assert.ok(post.length >= 1 && post[0].vis === true, '開封で表の面が出る');
    assert.ok(Math.abs(post[0].ry - Math.PI) < 0.3 && Math.abs(post[0].rx - 0.18) < 0.05 && Math.abs(post[0].y - 0.18) < 0.07, '開封の瞬間は開封前の姿勢から続く（飛ばない）');
    await until(W, () => W.w.t - s.t0 >= 6200, true);
    const turn = (grp.rotation.y % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    assert.ok(Math.min(turn, Math.PI * 2 - turn) < 0.2, '余韻のころには表が正面: ' + grp.rotation.y);
    s.ac.abort(); await flush(); await step(W, 50, false);
});
