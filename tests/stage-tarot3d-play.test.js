/**
 * 星灯りタロット 3D: StageTarot3D.play() を、偽の THREE・偽の DOM・偽の時計で実際に動かすテスト。
 * 外部接続なし。時間は偽の時計（performance.now / setTimeout / requestAnimationFrame）で進めるので一瞬で終わる。
 * 見ること: 後始末（dispose / forceContextLoss / canvas / リスナー）がどこで中断しても1回だけ、安全タイマー、phase の通知。
 * 偽の世界は tests/helpers/tarot-world.js。待機（タップして結果へ）のテストは末尾と tests/stage-hold.test.js。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeWorld, step, until, start, assertCleaned, assertHoldCleaned, flush } = require('./helpers/tarot-world');

test('a) 通しで流すと 7000ms 付近で終わり、phase が順に1回ずつ通知され、後始末される', async () => {
    const W = makeWorld({});
    const s = start(W);
    await until(W, () => s.out.done, true);
    assert.ok(s.out.ok);
    assert.ok(s.out.ms >= 7000 && s.out.ms <= 7100, 'ms=' + s.out.ms);
    assert.deepEqual(s.phases.map((p) => p[0]), ['shuffle', 'pick', 'gather', 'hush', 'flip', 'linger', 'shimmer']);
    assert.ok(s.phases.every((p) => p[1] === true));
    assert.ok(W.c.render > 150 && W.c.compileAsync === 1);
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

test('c) rAF が一度も呼ばれなくても、安全タイマーで 7000〜7100ms に終わる（準備に時間がかかっても同じ）', async () => {
    for (const imageMs of [20, 900]) {
        const W = makeWorld({ imageMs });
        const s = start(W);
        await until(W, () => s.out.done, false);
        assert.ok(s.out.ok, 'imageMs=' + imageMs);
        assert.ok(s.out.ms >= 7000 && s.out.ms <= 7100, `imageMs=${imageMs} ms=${s.out.ms}`);
        assertCleaned(W, 'safety ' + imageMs);
    }
});

test('d) 準備中に画像待ちが長引いても、期限は最初から数える（7100ms を越えない）', async () => {
    const W = makeWorld({ imageMs: 5000 }); // 画像が来ない
    const s = start(W);
    await until(W, () => s.out.done, true);
    assert.ok(s.out.ms <= 7100, 'ms=' + s.out.ms);
});

test('e) フレームが飛んで複数の phase を越えたら、全部通知するが latest は最後の1つだけ', async () => {
    const W = makeWorld({});
    const s = start(W);
    await until(W, () => W.c.render === 1, false); // 最初のフレームは準備の直後に1枚描かれる（shuffle だけ）
    assert.deepEqual(s.phases, [['shuffle', true]]);
    W.w.t += 3500; // 次のフレームまでに 3.5 秒飛ぶ（選ぶ・満ちるを越える）
    await step(W, 0, true);
    assert.deepEqual(s.phases.slice(1), [['pick', false], ['gather', true]]);
    W.w.t += 1600; // さらに飛んで 溜め・めくるを越える
    await step(W, 0, true);
    assert.deepEqual(s.phases.slice(3), [['hush', false], ['flip', true]]);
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

// ---- 待機（onHold を渡すと、7000ms で閉じずに「タップして鑑定結果を見る」で待つ） ----
const tap = async (W, target) => { W.c.docHandlers.click.slice().forEach((f) => f({ target: target || { closest: () => null } })); await flush(); };
const key = async (W, k, target) => { (W.c.docHandlers.keydown || []).slice().forEach((f) => f({ key: k, target: target || { tagName: 'BODY' }, preventDefault() { W.c.prevented = (W.c.prevented || 0) + 1; } })); await flush(); };
const hold = (W, extra) => { const h = { begun: 0 }; return Object.assign(start(W, Object.assign({ onHold: () => { h.begun++; } }, extra)), { h }); };
const wait = async (W, ms, raf) => { for (let i = 0; i < ms / 16; i++) await step(W, 16, raf); };

test('h1) 待機: 7000ms で onHold が1回呼ばれ、終わらずにカードが残る。60秒進めても打ち切られず、描き続ける。ボタンにフォーカスが移る', async () => {
    const W = makeWorld({});
    const s = hold(W);
    await until(W, () => s.h.begun === 1, true);
    assert.ok(W.w.t - s.t0 >= 7000 && W.w.t - s.t0 <= 7100);
    assert.equal(s.out.done, false);
    const btn = W.c.buttons[0];
    assert.equal(btn.tagName, 'BUTTON');
    assert.equal(btn.textContent, 'タップして鑑定結果を見る');
    assert.ok(W.c.focusCalls.length === 1 && W.c.focusCalls[0].preventScroll === true, 'フォーカスは preventScroll で移す');
    assert.equal(W.stageEl.children.length, 2, 'canvas とボタン');
    const r0 = W.c.render;
    await wait(W, 60000, true);
    assert.equal(s.out.done, false, '60秒たっても勝手に進まない');
    assert.equal(s.h.begun, 1);
    assert.ok(W.c.render - r0 > 1500, '描き続けている: ' + (W.c.render - r0));
    s.ac.abort(); await flush();
    assertHoldCleaned(W, '待機→スキップ');
});

test('h2) 待機: タップ・クリックで canvas とボタンが 220ms でフェードアウトし、そのあと終わる（後始末は全部1回）', async () => {
    const W = makeWorld({});
    const s = hold(W);
    await until(W, () => s.h.begun === 1, true);
    await wait(W, 400, true);
    await tap(W);
    assert.equal(W.c.canvases.find((c) => c.className === 'tr3d-canvas').style.opacity, '0');
    assert.ok(W.c.buttons[0].classes.has('is-leave'));
    await wait(W, 120, true);
    assert.equal(s.out.done, false, 'フェード中（220ms）はまだ終わらない');
    await wait(W, 130, true);
    assert.ok(s.out.ok, '220ms 後に終わる');
    assertHoldCleaned(W, 'タップ');
    await tap(W); // 終わったあとのタップは何も起こさない（リスナーも外れている）
});

test('h3) 待機: Enter・Space（フォーカスが外れている場合）で終わる。他のボタン（音・スキップ）の上の操作や、音ボタンのクリックでは終わらない', async () => {
    for (const k of ['Enter', ' ']) {
        const W = makeWorld({});
        const s = hold(W);
        await until(W, () => s.h.begun === 1, true);
        await wait(W, 400, true);
        await tap(W, { closest: (q) => (q === '.stage-controls' ? {} : null) }); // 音ボタン
        await key(W, k, { tagName: 'BUTTON' });                                   // 他のボタンにフォーカス
        await key(W, 'a');
        await wait(W, 600, true);
        assert.equal(s.out.done, false, k + ': 進まない');
        await key(W, k);
        assert.equal(W.c.prevented, 1, 'ページが動かないよう preventDefault');
        await wait(W, 500, true);
        assert.ok(s.out.ok, k + ': 終わる');
        assertHoldCleaned(W, k);
    }
});

test('h4) 待機に入った直後の300msは入力を受けない（うっかり進まない）。待機ボタン自身の Enter/Space は、ブラウザの click に任せる', async () => {
    const W = makeWorld({});
    const s = hold(W);
    await until(W, () => s.h.begun === 1, true);
    await tap(W); await key(W, 'Enter');
    await wait(W, 600, true);
    assert.equal(s.out.done, false);
    await key(W, 'Enter', W.c.buttons[0]); // ボタン自身: keydown では進めない（click が来る）
    await wait(W, 600, true);
    assert.equal(s.out.done, false);
    await tap(W, W.c.buttons[0]);
    await wait(W, 600, true);
    assert.ok(s.out.ok);
    assertHoldCleaned(W, '猶予');
});

test('h5) 待機: フェードの途中でスキップ（abort）しても、すぐ AbortError で終わり、タイマーも残らない', async () => {
    const W = makeWorld({});
    const s = hold(W);
    await until(W, () => s.h.begun === 1, true);
    await wait(W, 400, true);
    await tap(W);
    await wait(W, 100, true);
    s.ac.abort(); await flush();
    assert.equal(s.out.err.name, 'AbortError');
    assertHoldCleaned(W, 'フェード中スキップ');
    await wait(W, 1000, true);
    assert.equal(W.w.timers.length, 0, 'タイマーが残らない');
});

test('h6) 待機中に WebGL の文脈が失われたら、AbortError ではない例外で終わる（tarot.js はそのまま結果へ進む）', async () => {
    const W = makeWorld({});
    const s = hold(W);
    await until(W, () => s.h.begun === 1, true);
    const cv = W.c.canvases.find((c) => c.className === 'tr3d-canvas');
    cv.handlers.webglcontextlost.forEach((f) => f({ preventDefault() {} }));
    await flush();
    assert.ok(s.out.err && s.out.err.message === 'webglcontextlost');
    assertHoldCleaned(W, '文脈喪失');
});

test('h7) 最初のフレームを描いたあと rAF が止まっても（裏のタブなど）、安全タイマーで待機に入る。待機に入れなければ（準備が間に合わない）従来どおり終わる', async () => {
    const W = makeWorld({});
    const s = hold(W);
    await wait(W, 500, true); // 最初のフレームは描いた（これが待機に入る条件）
    assert.ok(W.c.render > 0);
    await until(W, () => s.h.begun === 1, false);
    assert.ok(W.w.t - s.t0 >= 7000 && W.w.t - s.t0 <= 7100);
    await step(W, 60000, false);
    assert.equal(s.out.done, false);
    await step(W, 400, false); await tap(W);
    await step(W, 500, false);
    assert.ok(s.out.ok);
    assertHoldCleaned(W, '安全タイマー待機');

    const X = makeWorld({ imageMs: 9000 }); // 画像が来ない: 場面ができる前に期限
    const sx = hold(X);
    await until(X, () => sx.out.done, false);
    assert.ok(sx.out.ok && sx.h.begun === 0, '待機に入らず終わる');
});

test('h7b) 最初のフレームを描く前に安全タイマーが来たら（準備が7秒を越えた低速端末）、空の待機（ボタンだけ）にせず、待機に入らず終わって結果へ進む', async () => {
    const W = makeWorld({});
    W.sb.THREE.WebGLRenderer.prototype.compileAsync = function () { return new Promise(() => {}); }; // 準備が終わらない
    const s = hold(W);
    await until(W, () => s.out.done, true, 9000);
    assert.ok(s.out.ok);
    assert.equal(s.h.begun, 0, '待機に入らない');
    assert.equal((W.c.buttons || []).length, 0, '空の待機（ボタンだけ）にならない');
    assert.equal(W.c.render, 0, '1枚も描いていない');
    assert.ok(W.w.t - s.t0 >= 7000 && W.w.t - s.t0 <= 7100, 'ms=' + (W.w.t - s.t0));
    await step(W, 700, false);
    assertCleaned(W, '描く前に期限');
});

test('h8) 待機: ポインターに合わせてカードがごくわずかに傾く（最大およそ5〜6度）', async () => {
    const W = makeWorld({});
    const s = hold(W);
    await until(W, () => s.h.begun === 1, true);
    await wait(W, 1500, true);
    const pivot = W.c.groups[0];
    const mean = async (x, y) => {
        W.c.docHandlers.pointermove.forEach((f) => f({ clientX: x, clientY: y }));
        await wait(W, 800, true); // 追従させる
        let sum = 0, sumX = 0, max = 0, n = 0;
        for (let i = 0; i < 400; i++) { await step(W, 16, true); sum += pivot.rotation.y - Math.PI; sumX += pivot.rotation.x; max = Math.max(max, Math.abs(pivot.rotation.y - Math.PI)); n++; }
        return { y: sum / n, x: sumX / n, max };
    };
    const right = await mean(390, 422), left = await mean(0, 422), down = await mean(195, 844);
    assert.ok(right.y > 0.07 && right.y < 0.11, 'right ' + right.y);
    assert.ok(left.y < -0.07 && left.y > -0.11, 'left ' + left.y);
    assert.ok(down.x > 0.06 && down.x < 0.11, 'down ' + down.x);
    assert.ok(right.max < 0.095 + 0.045 + 0.01, '傾きの最大 ' + right.max);
    s.ac.abort(); await flush();
});

test('h9) 待機が30秒を超えたら描画を間引く（4フレームに1回）。勝手には進まず、そのあともタップで進める', async () => {
    const W = makeWorld({});
    const s = hold(W);
    await until(W, () => s.h.begun === 1, true);
    await wait(W, 20000, true);
    const r0 = W.c.render; await wait(W, 5000, true);
    const early = W.c.render - r0; // 30秒前: ほぼ毎フレーム
    await wait(W, 12000, true); // 30 秒を越える
    const r1 = W.c.render; await wait(W, 5000, true);
    const late = W.c.render - r1;
    assert.ok(late > 0 && late < early * 0.4, '間引いている: 前 ' + early + ' / 後 ' + late);
    assert.equal(s.out.done, false, '勝手には進まない');
    await tap(W);
    await until(W, () => s.out.done, true, 1000);
    assert.ok(s.out.ok);
    assertHoldCleaned(W, '長い待機');
});

test('h10) 待機: iOS 向けに、演出エリア自身の pointerup でも進む（click が出なくても）。cursor 用のクラスは待機の間だけ。10px 以上のドラッグでは進まない', async () => {
    const W = makeWorld({});
    const s = hold(W);
    await until(W, () => s.h.begun === 1, true);
    assert.ok(W.stageEl.classes.has('tr-holding'));
    await wait(W, 400, true);
    const down = async (x, y) => { (W.c.docHandlers.pointerdown || []).slice().forEach((f) => f({ clientX: x, clientY: y })); await flush(); };
    const up = async (x, y) => { (W.stageEl.handlers.pointerup || []).slice().forEach((f) => f({ clientX: x, clientY: y, target: {} })); await flush(); };
    await down(100, 100); await up(180, 100);
    await wait(W, 100, true);
    assert.equal(s.out.done, false, 'ドラッグでは進まない');
    await down(100, 100); await up(101, 99);
    await until(W, () => s.out.done, true, 1000);
    assert.ok(s.out.ok);
    assertHoldCleaned(W, 'pointerup');
});
