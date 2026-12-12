/**
 * ポップガチャの通しテスト（外部接続なし）。
 * 実の stage-controller.js + pop.js + pop-3d.js + tarot-3d-hold.js を、偽の THREE・DOM・時計の上で動かし、
 * 「3D で演出 → 待機 → タップ → 結果画面」と、低モーション・スキップ・テーマの切り替えを確かめる。tests/helpers/pop-world.js の makePopApp。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makePopApp, step, until, assertHoldCleaned, tap, fire, undisposed } = require('./helpers/pop-world');

test('p5-a) 通し: 3D で流れて待機に入り、30秒たっても結果へ進まず、タップで 450ms フェードして結果画面へ。後始末が全部済む', async () => {
    const A = makePopApp({});
    const o = A.run();
    await until(A, () => !!A.holdBtn(), true, 9000);
    assert.equal(A.holdBtn().textContent, 'タップして結果をみる');
    assert.equal(A.app.getState().running, true);
    assert.ok(A.stageEl.classes.has('tr-holding'));
    assert.ok(A.c.render > 10, '3D で描いている（CSS 版ではない）');
    for (let i = 0; i < 300; i++) await step(A, 100, true);
    assert.equal(o.done, false, '待機に時間制限は無い');
    assert.equal(A.app.getState().screen, 'play');
    await tap(A);
    await until(A, () => o.done, true, 2000);
    assert.ok(o.r.ok);
    assert.equal(A.logs.rendered, '114');
    assert.equal(A.app.getState().screen, 'result');
    assert.equal(A.app.getState().running, false);
    assert.equal(A.logs.errors.length, 0, A.logs.errors.join('|'));
    assertHoldCleaned(A, '通し');
    assert.equal(undisposed(A), 0);
});

test('p5-b) 通し: 準備に 1 秒かかる低速端末でも、打ち切りに負けずに待機に入る。3 秒かかるほど遅いと、8.5 秒以内に結果へ進む（固まらない）', async () => {
    const A = makePopApp({ probeMs: 1000 });
    const o = A.run();
    await until(A, () => !!A.holdBtn() || o.done, true, 9000);
    assert.ok(A.holdBtn(), '待機に入る');
    assert.equal(o.done, false);
    await step(A, 400, true);
    await tap(A); await step(A, 100, true);
    await until(A, () => o.done, true, 2000);
    assert.equal(A.logs.rendered, '114');
    const B = makePopApp({ probeMs: 3000 });
    const ob = B.run();
    await until(B, () => ob.done, true, 9000);
    assert.ok(ob.r.ok);
    assert.ok(B.w.t - 1000 <= 8600, '8.5 秒以内に結果へ: ' + (B.w.t - 1000));
});

test('p5-c) 通し: 待機中のスキップ・Escape は、すぐ結果へ進む', async () => {
    for (const how of ['skip', 'escape']) {
        const A = makePopApp({});
        const o = A.run();
        await until(A, () => !!A.holdBtn(), true, 9000);
        if (how === 'skip') A.app.skip(); else await fire(A, 'keydown', { key: 'Escape', target: { tagName: 'BODY' } });
        await until(A, () => o.done, true, 1000);
        assert.equal(A.logs.rendered, '114', how);
        assertHoldCleaned(A, how);
    }
});

test('p5-d) 通し: 演出の途中（2 秒）のスキップも、すぐ結果へ進んで後始末される', async () => {
    const A = makePopApp({});
    const o = A.run();
    await until(A, () => A.w.t - 1000 > 2000 && A.c.render > 20, true, 9000);
    A.app.skip();
    await until(A, () => o.done, true, 1000);
    assert.equal(A.logs.rendered, '114');
    assert.equal(A.c.rDispose, 1);
    assert.equal(A.c.lose, 1);
    assert.equal(A.stageEl.children.length, 0);
});

test('p5-e) 通し: 低モーション設定のときは待機せず 3D も使わない（900ms の「診断中…」→ 結果。今まで通り）', async () => {
    const A = makePopApp({});
    A.sb.matchMedia = () => ({ matches: true });
    const o = A.run();
    await step(A, 300, true);
    assert.equal(o.done, false);
    await until(A, () => o.done, true, 2000);
    assert.ok(o.r.ok);
    assert.equal(A.c.renderers, 0, '3D は作らない');
    assert.equal(A.holdBtn(), undefined);
});

test('p5-f) 通し: 待機のボタンのクリック・Space でも進む。音ボタン（.stage-controls の中）のクリックでは進まない。タロットの待機は今のまま', async () => {
    const A = makePopApp({});
    const o = A.run();
    await until(A, () => !!A.holdBtn(), true, 9000);
    await step(A, 400, true);
    await fire(A, 'click', { target: { closest: (q) => (q === '.stage-controls' ? {} : null) } });
    await step(A, 200, true);
    assert.equal(o.done, false);
    await fire(A, 'keydown', { key: ' ', target: { tagName: 'BODY' }, preventDefault() {} });
    await until(A, () => o.done, true, 2000);
    assert.equal(A.logs.rendered, '114');
    const hold = A.sb.StageTarotHold;
    const el = { appendChild() {}, classList: { add() {}, remove() {} }, closest: () => null };
    const h = hold.create({ container: el, signal: new AbortController().signal });
    assert.equal(h.button.textContent, 'タップして鑑定結果を見る');
    assert.match(h.button.className, /^tr-hold-btn is-abs$/);
    h.dispose();
});
