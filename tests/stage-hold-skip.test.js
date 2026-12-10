/**
 * スキップボタンと待機（controller）。古い再生の遅れた holdBegin() が、次の再生のスキップを隠さない。
 * 世界（偽の DOM・時計）は tests/helpers/hold-world.js。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { advance, appWorld, runApp } = require('./helpers/hold-world');

test('h10) controller: abort 済みの再生の holdBegin() は何もしない（次の再生のスキップが隠れない）', async () => {
    const A = appWorld(false);
    const stale = {};
    A.sb.StageThemes.register({
        id: 'late', label: 'l', shortLabel: 'l', description: 'l', duration: 4600, holdsForTap: true,
        async play(ctx) { stale.holdBegin = ctx.holdBegin; stale.signal = ctx.signal; await new Promise((res) => ctx.signal.addEventListener('abort', res, { once: true })); }
    });
    const skip = A.sb.document.getElementById('btn-skip');
    const o1 = runApp(A, 'late');
    await advance(A.W, 100);
    assert.equal(skip.disabled, false);
    A.sb.StageApp.skip();                       // 待機に入る前にスキップ → 結果へ
    await advance(A.W, 50);
    assert.ok(o1.done && stale.signal.aborted);
    const o2 = runApp(A, 'holdy');              // 次の再生（まだ待機に入っていない）
    await advance(A.W, 100);
    assert.equal(skip.disabled, false, '次の再生では押せる');
    stale.holdBegin();                          // 古い再生の遅れた呼び出し
    assert.equal(skip.disabled, false, '古い呼び出しでは隠れない');
    await advance(A.W, 4600);
    assert.ok(A.seen.held && skip.disabled === true, '本当に待機に入ったら隠れる');
    A.seen.release(); await advance(A.W, 50);
    assert.ok(o2.done);
});
