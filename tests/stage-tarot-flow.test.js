/**
 * 星灯りタロットの通しテスト（外部接続なし）。
 * 実の stage-controller.js + tarot.js + tarot-3d.js + tarot-3d-hold.js を、偽の THREE・DOM・時計の上で動かし、
 * 「3D で演出 → 待機 → タップ → 結果画面」まで確かめる。tests/helpers/tarot-world.js の makeApp。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeApp, step, until, assertHoldCleaned } = require('./helpers/tarot-world');

const tapDoc = (A) => A.fireDoc('click', { target: { closest: () => null } });

test('m5-a) 通し: 3D で流れて待機に入り、30秒たっても結果へ進まず、タップで 450ms フェードして結果画面へ。後始末が全部済む', async () => {
    const A = makeApp({});
    const o = A.run();
    await until(A, () => !!A.holdBtn(), true, 12000);
    assert.equal(A.holdBtn().textContent, 'タップして鑑定結果を見る');
    assert.equal(A.app.getState().running, true);
    assert.ok(A.stageEl.classes.has('tr-holding'), '待機中は cursor:pointer 用のクラスが付く');
    assert.ok(A.c.render > 10, '3D で描いている（CSS 版ではない）');
    for (let i = 0; i < 300; i++) await step(A, 100, true); // 30 秒
    assert.equal(o.done, false, '待機に時間制限は無い');
    assert.equal(A.app.getState().screen, 'play');
    await tapDoc(A);
    await until(A, () => o.done, true, 2000);
    assert.ok(o.r.ok);
    assert.equal(A.logs.rendered, '114', '結果が描かれる');
    assert.equal(A.app.getState().screen, 'result');
    assert.equal(A.app.getState().running, false);
    assert.equal(A.logs.errors.length, 0, A.logs.errors.join('|'));
    assertHoldCleaned(A, '通し');
});

test('m5-b) 通し・M2: isSupported の確認に 1 秒かかる低速端末でも、5秒の打ち切りに負けずに待機に入る（結果へ飛ばない）', async () => {
    const A = makeApp({ probeMs: 1000 });
    const o = A.run();
    await until(A, () => !!A.holdBtn() || o.done, true, 12000);
    assert.ok(A.holdBtn(), '待機に入る');
    assert.equal(o.done, false, '4.9 秒の打ち切りで結果へ進んでいない');
    for (let i = 0; i < 100; i++) await step(A, 100, true);
    assert.equal(o.done, false);
    await tapDoc(A); // 待機に入って 300ms 以上たっている
    await until(A, () => o.done, true, 2000);
    assert.equal(A.logs.rendered, '114');
    assertHoldCleaned(A, '低速端末');
});

test('m5-c) 通し・M2: 待機に入れないほど遅い（準備に 3 秒）と、上限（8.5 秒以内。7 秒の演出＋余裕 1.2 秒）で結果へ進み、固まらない', async () => {
    const A = makeApp({ probeMs: 3000 });
    const o = A.run();
    await until(A, () => o.done, true, 12000);
    assert.ok(o.r.ok);
    assert.ok(A.w.t - 1000 <= 8500, '8.5 秒以内に結果へ: ' + (A.w.t - 1000));
    assert.equal(A.app.getState().running, false);
});

test('m5-d) 通し: 待機中のスキップは、すぐ結果へ進む。Escape も同じ', async () => {
    for (const how of ['skip', 'escape']) {
        const A = makeApp({});
        const o = A.run();
        await until(A, () => !!A.holdBtn(), true, 12000);
        if (how === 'skip') A.app.skip(); else await A.fireDoc('keydown', { key: 'Escape', target: { tagName: 'BODY' } });
        await until(A, () => o.done, true, 1000);
        assert.equal(A.logs.rendered, '114', how);
        assertHoldCleaned(A, how);
    }
});

test('m5-e) 通し: 待機ボタンのクリック・Space でも進む。音ボタン（.stage-controls の中）のクリックでは進まない', async () => {
    const A = makeApp({});
    const o = A.run();
    await until(A, () => !!A.holdBtn(), true, 12000);
    await step(A, 400, true);
    await A.fireDoc('click', { target: { closest: (q) => (q === '.stage-controls' ? {} : null) } });
    await step(A, 200, true);
    assert.equal(o.done, false);
    await A.fireDoc('keydown', { key: ' ', target: { tagName: 'BODY' }, preventDefault() {} });
    await until(A, () => o.done, true, 2000);
    assert.equal(A.logs.rendered, '114');
});

test('m5-f) 通し・L1: 待機の部品が作れず例外になっても、固まらずに結果へ進む', async () => {
    const A = makeApp({});
    const o = A.run();
    A.sb.StageTarotHold.create = () => { throw new Error('boom'); };
    await until(A, () => o.done, true, 12000);
    assert.ok(o.r.ok);
    assert.equal(A.logs.rendered, '114');
    assert.equal(A.app.getState().running, false);
});
