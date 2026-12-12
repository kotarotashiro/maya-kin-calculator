/**
 * 星巡りの刻の通しテスト（外部接続なし）。
 * 実の stage-controller.js + chrono.js + chrono-3d*.js + tarot-3d-hold.js を、偽の THREE・DOM・時計の上で動かし、
 * 「3D で演出（約7秒の3幕）→ 待機 → タップ → 結果画面」・年号カウンター・字幕・音・CSS 版への切り替え・低モーション・スキップ・controller が渡す生年月日・初期テーマを確かめる。
 * 偽の世界は tests/helpers/chrono-world.js。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const W0 = require('./helpers/hold-world');
const { makeChronoApp, makeChronoCssWorld, step, until, assertHoldCleaned, tap, fire, undisposed, flush, read, ROOT } = require('./helpers/chrono-world');

const INPUT = { year: '1990', month: '12', day: '31' };
const DATE_RE = /^\d{4} \. \d{2} \. \d{2}$/;
const el = (A, cls) => A.stageEl.children.find((x) => x.className === cls);
const secs = (A, t0) => (A.w.t - t0) / 1000;
const NOW = new Date(2026, 11, 10); // 2026-12-10
const mkInfo = (input, badge) => { const W = makeChronoCssWorld(); return W.sb.StageChrono.clockInfo({ now: NOW, input, result: { badge: badge || 'KIN 114' } }); };

// ---------- 年号カウンターの計算 ----------
test('a1) 年号: 今日 → 生年月日へ巻き戻り、2.0 秒でぴたりと止まる。表示は「2026 . 12 . 10」の形（月日は2桁）。最後は必ず入力どおり', () => {
    const C = makeChronoCssWorld().sb.StageChrono;
    const info = mkInfo({ year: 1990, month: 12, day: 31 });
    assert.equal(C.clockAt(0, info), '2026 . 12 . 10');
    assert.equal(C.clockAt(-1, info), '2026 . 12 . 10', '開始前も今日');
    const days = (str) => { const m = /^(\d{4}) \. (\d{2}) \. (\d{2})$/.exec(str); return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5; };
    let prev = Infinity;
    const trail = [];
    for (let t = 0; t < 2.0; t += 0.05) {
        const s = C.clockAt(t, info);
        assert.match(s, DATE_RE);
        const d = days(s);
        assert.ok(d <= prev, '日付は戻る一方: ' + s);
        const dt = new Date(d * 864e5);
        assert.ok(d >= days('1990 . 12 . 31') && d <= days('2026 . 12 . 10') && dt.getUTCDate() >= 1, '実在する日付: ' + s);
        trail.push(prev === Infinity ? 0 : prev - d); prev = d;
    }
    for (const t of [2.0, 2.01, 3.6, 5.2, 9]) assert.equal(C.clockAt(t, info), '1990 . 12 . 31', 't=' + t);
    // 加速 → 減速: 真ん中（1.2 秒ごろ）がいちばん速く、最初と最後は遅い
    const step = (a, b) => days(C.clockAt(a, info)) - days(C.clockAt(b, info));
    assert.ok(step(1.15, 1.25) > step(0.05, 0.15) * 3 && step(1.15, 1.25) > step(1.85, 1.95) * 3, '真ん中が速い');
    assert.ok(step(1.9, 1.99) < step(1.0, 1.09), '止まる直前はゆっくり');
});

test('a2) 年号: 文字列の入力（フォームの値）でも2桁ゼロ埋め。範囲外・数にならない入力は「入力なし」として扱う', () => {
    const C = makeChronoCssWorld().sb.StageChrono;
    assert.equal(C.clockAt(3.0, mkInfo({ year: '1990', month: '8', day: '5' })), '1990 . 08 . 05');
    assert.equal(C.clockAt(3.2, mkInfo({ year: 2000, month: 2, day: 29 })), '2000 . 02 . 29');
    for (const bad of [{ year: 'abc', month: 1, day: 1 }, { year: 1990, month: 13, day: 1 }, { year: 1990, month: 1, day: 0 }, { year: 90, month: 1, day: 1 }, { year: 1990.5, month: 1, day: 1 }, null, undefined, 'x']) {
        assert.equal(C.normInput(bad), null, JSON.stringify(bad));
    }
    assert.equal(C.normInput({ year: '1990', month: '8', day: '5' }).y, 1990);
});

test('a3) 年号: 入力が無いときは、年だけ巻き戻して 2.0 秒で止まる（KIN 番号は出さない）。今日は ctx.now で差し替えられる', () => {
    const C = makeChronoCssWorld().sb.StageChrono;
    const info = mkInfo(undefined, 'KIN 247');
    assert.equal(C.clockAt(0, info), '2026');
    const ys = [];
    for (let t = 0; t < 2.0; t += 0.1) { const s = C.clockAt(t, info); assert.match(s, /^\d{4}$/); ys.push(+s); }
    assert.ok(ys.every((y, i) => i === 0 || y <= ys[i - 1]) && ys[ys.length - 1] < 2000, '年は戻る: ' + ys.slice(-3));
    for (const t of [2.0, 4.0, 5.1, 7]) assert.equal(C.clockAt(t, info), '1986', 't=' + t + ': 止まった年のまま。5.2 秒の誕生より前に KIN 番号は出さない');
    // 今日の差し替え: Date でもミリ秒でも
    const W = makeChronoCssWorld();
    assert.equal(W.sb.StageChrono.clockAt(0, W.sb.StageChrono.clockInfo({ now: new Date(2031, 0, 2), input: { year: 1990, month: 1, day: 1 }, result: { badge: 'K' } })), '2031 . 01 . 02');
    assert.equal(W.sb.StageChrono.clockAt(0, W.sb.StageChrono.clockInfo({ now: new Date(2031, 0, 2).getTime(), input: { year: 1990, month: 1, day: 1 }, result: { badge: 'K' } })), '2031 . 01 . 02');
    const real = W.sb.StageChrono.clockInfo({ input: { year: 1990, month: 1, day: 1 }, result: { badge: 'K' } });
    assert.equal(real.today.y, new Date().getFullYear(), 'now が無ければ今の日付');
});

// ---------- 通し（3D） ----------
test('p1) 通し: 3D で流れて年号が巻き戻り、2.0 秒で生年月日に止まって光る。字幕は幕ごとに変わり、4.85 秒（溜め）に字幕が、6.0 秒に年号が消える。7.0 秒に待機に入り、タップで 450ms フェードして結果画面へ。溜めは無音。後始末が全部済む', async () => {
    const A = makeChronoApp({});
    const calls = [];
    A.sb.StageAudio.play = (n, o) => { calls.push([n, o, A.w.t]); return true; };
    const o = A.run(INPUT);
    const t0 = A.w.t;
    await until(A, () => secs(A, t0) >= 1.0 && A.c.render > 5, true, 9000);
    const clock = el(A, 'ch3d-clock'), cap = el(A, 'ch3d-caption');
    assert.ok(clock && cap, '年号と字幕がある');
    assert.equal(clock.attrs['aria-hidden'], 'true');
    assert.match(clock.textContent, DATE_RE);
    const at1 = clock.textContent;
    assert.notEqual(at1, '1990 . 12 . 31', '1 秒ではまだ巻き戻しの途中');
    assert.equal(cap.textContent, '1990年12月31日。あなたが生まれた夜へ', '字幕の主語は「あなた」。入力の日付が入る');
    assert.ok(!clock.classes.has('is-glow'));
    await until(A, () => secs(A, t0) >= 2.1, true, 9000);
    assert.ok(clock.textContent < at1 || clock.textContent === '1990 . 12 . 31', '日付は戻っている: ' + at1 + ' → ' + clock.textContent);
    assert.equal(clock.textContent, '1990 . 12 . 31', '2.0 秒でぴたりと止まる');
    assert.ok(clock.classes.has('is-glow') && !clock.classes.has('is-hide'), '止まって光る');
    assert.equal(cap.textContent, '20の紋章から、あなたの印を');
    await until(A, () => secs(A, t0) >= 3.5, true, 9000);
    assert.equal(cap.textContent, '13の音から、あなたの響きを');
    await until(A, () => secs(A, t0) >= 4.7, true, 9000);
    assert.ok(!cap.classes.has('is-hide'), '4.85 秒の溜めまでは字幕が残る');
    await until(A, () => secs(A, t0) >= 5.0, true, 9000);
    assert.ok(cap.classes.has('is-hide') && !clock.classes.has('is-hide'), '溜めで字幕が消える（年号は残る）');
    await until(A, () => secs(A, t0) >= 6.1, true, 9000);
    assert.ok(clock.classes.has('is-hide'), '6.0 秒から年号が静かに消える');
    assert.equal(clock.textContent, '1990 . 12 . 31');
    await until(A, () => !!A.holdBtn(), true, 9000);
    assert.ok(secs(A, t0) >= 7.0 && secs(A, t0) < 7.2, '待機は 7.0 秒: ' + secs(A, t0));
    assert.equal(A.holdBtn().textContent, 'タップして鑑定結果を見る');
    assert.equal(A.app.getState().running, true);
    for (let i = 0; i < 300; i++) await step(A, 100, true);
    assert.equal(o.done, false, '待機に時間制限は無い');
    await tap(A);
    await until(A, () => o.done, true, 2000);
    assert.ok(o.r.ok);
    assert.equal(A.logs.rendered, '114');
    assert.equal(A.app.getState().screen, 'result');
    assert.equal(A.logs.errors.length, 0, A.logs.errors.join('|'));
    assertHoldCleaned(A, '通し');
    assert.equal(undisposed(A), 0);
    assert.deepEqual(calls.map((c) => c[0]), ['rewind', 'click', 'spin', 'click', 'count', 'click', 'unison', 'sparkle', 'sparkle'], '音: 巻き戻しの刻み → 各幕の止まる瞬間の「カチッ」3回（紋章は刻み、音は数える）→ 誕生の和音 → きらめき');
    assert.deepEqual(calls.filter((c) => c[0] === 'click').map((c) => c[1].step), [1, 2, 3]);
    // KIN 114: 紋章 = (113 % 20) + 1 = 14（光が 20 + 13 個の目印を渡る）、音 = (113 % 13) + 1 = 10（10 個の目盛り）
    assert.equal(calls.find((c) => c[0] === 'spin')[1].times.length, 33);
    assert.equal(calls.find((c) => c[0] === 'count')[1].times.length, 10);
    const quiet = calls.filter((c) => (c[2] - t0) / 1000 > 4.7 && (c[2] - t0) / 1000 < 5.15);
    assert.equal(quiet.length, 0, '溜め（4.85〜5.2 秒）は音が鳴らない: ' + quiet.map((c) => c[0]));
    const birth = calls.find((c) => c[0] === 'unison');
    assert.ok((birth[2] - t0) / 1000 >= 5.2 && (birth[2] - t0) / 1000 < 5.4, '和音は 5.2 秒の誕生');
});

test('p2) 通し: 入力が無い（生年月日が渡らない）ときも固まらず、年だけ巻き戻して止まる。字幕に日付は入らない。KIN 番号は年号に出さない', async () => {
    const A = makeChronoApp({});
    const o = A.run({ year: 'abc' });
    const t0 = A.w.t;
    await until(A, () => secs(A, t0) >= 1.0 && A.c.render > 5, true, 9000);
    const clock = el(A, 'ch3d-clock');
    assert.match(clock.textContent, /^\d{4}$/);
    assert.equal(el(A, 'ch3d-caption').textContent, 'あなたが生まれた夜へ');
    await until(A, () => secs(A, t0) >= 5.1, true, 9000);
    assert.equal(clock.textContent, String(new Date().getFullYear() - 40));
    await until(A, () => !!A.holdBtn(), true, 9000);
    await step(A, 400, true); // 待機に入った直後の 300ms は入力を受けない
    await tap(A);
    await until(A, () => o.done, true, 2000);
    assert.ok(o.r.ok);
});

test('p3) 通し: 待機中のスキップ・Escape は、すぐ結果へ進む。演出の途中（2 秒）のスキップも同じ', async () => {
    for (const how of ['skip', 'escape']) {
        const A = makeChronoApp({});
        const o = A.run(INPUT);
        await until(A, () => !!A.holdBtn(), true, 9000);
        if (how === 'skip') A.app.skip(); else await fire(A, 'keydown', { key: 'Escape', target: { tagName: 'BODY' } });
        await until(A, () => o.done, true, 1000);
        assert.equal(A.logs.rendered, '114', how);
        assertHoldCleaned(A, how);
    }
    const B = makeChronoApp({});
    const ob = B.run(INPUT);
    await until(B, () => B.w.t - 1000 > 2000 && B.c.render > 20, true, 9000);
    B.app.skip();
    await until(B, () => ob.done, true, 1000);
    assert.equal(B.logs.rendered, '114');
    assert.equal(B.c.rDispose, 1);
    assert.equal(B.c.lose, 1);
    assert.equal(B.stageEl.children.length, 0);
});

test('p4) 通し: 低モーション設定のときは待機せず 3D も使わない（900ms の「診断中…」→ 結果。今まで通り）', async () => {
    const A = makeChronoApp({});
    A.sb.matchMedia = () => ({ matches: true });
    const o = A.run(INPUT);
    await step(A, 300, true);
    assert.equal(o.done, false);
    await until(A, () => o.done, true, 2000);
    assert.ok(o.r.ok);
    assert.equal(A.c.renderers, 0, '3D は作らない');
    assert.equal(A.holdBtn(), undefined);
});

test('p5) 通し: 準備に 1 秒かかる低速端末でも、打ち切りに負けずに待機に入る（8.0 秒ごろ）。3 秒かかるほど遅いと、約 8.2 秒で打ち切られて結果へ進む（固まらない）', async () => {
    const A = makeChronoApp({ probeMs: 1000 });
    const o = A.run(INPUT);
    await until(A, () => !!A.holdBtn() || o.done, true, 12000);
    assert.ok(A.holdBtn(), '待機に入る');
    assert.equal(o.done, false);
    await step(A, 400, true);
    await tap(A); await step(A, 100, true);
    await until(A, () => o.done, true, 2000);
    assert.equal(A.logs.rendered, '114');
    const B = makeChronoApp({ probeMs: 3000 });
    const ob = B.run(INPUT);
    await until(B, () => ob.done, true, 12000);
    assert.ok(ob.r.ok);
    assert.ok(B.w.t - 1000 <= 8600, '8.2 秒前後で結果へ: ' + (B.w.t - 1000));
});

// ---------- CSS 演出（3D が使えない・失敗したとき） ----------
for (const how of ['rendererThrows', 'noThree']) {
    test('q) CSS 演出（' + how + '）: 3本のリングが外輪 → 中輪 → 内輪の順に止まり（カチッ）、5.2 秒にメダリオンが出る。5.2 秒より前は出ない。待機・タップで結果へ', async () => {
        const A = makeChronoApp(how === 'rendererThrows' ? { rendererThrows: true } : {});
        if (how === 'noThree') A.sb.THREE = undefined;
        const o = A.run(INPUT);
        const t0 = A.w.t;
        await until(A, () => !!el(A, 'ch-wrap'), true, 3000);
        const wrap = el(A, 'ch-wrap');
        assert.equal(A.c.render, 0, '3D は描かない');
        assert.ok(wrap.children.some((x) => x.className === 'ch-rings') && wrap.children.some((x) => x.className === 'ch-medal'));
        const medal = wrap.children.find((x) => x.className === 'ch-medal');
        const rings = wrap.children.find((x) => x.className === 'ch-rings').children;
        assert.equal(rings.length, 3);
        assert.equal(medal.children.map((x) => x.textContent).join('|').includes('白い魔法使い'), true, 'メダリオンの文字は textContent で入る');
        [2.0, 3.4, 4.6].forEach((sec, i) => assert.ok(Math.abs(parseFloat(wrap.style.props['--ch-d' + (i + 1)]) - sec) < 0.03, '外輪・中輪・内輪の止まる時刻: ' + wrap.style.props['--ch-d' + (i + 1)]));
        const pre = [];
        await until(A, () => { if (secs(A, t0) < 5.1) pre.push(wrap.classes.has('is-reveal') || medal.attrs['aria-hidden'] !== 'true'); return secs(A, t0) >= 5.1; }, true, 9000);
        assert.ok(pre.length > 3 && pre.every((v) => v === false), '5.2 秒より前はメダリオンを出さない（is-reveal が付かず、読み上げにも出ない aria-hidden）');
        assert.ok(wrap.classes.has('is-start'));
        const clock = el(A, 'ch3d-clock'), cap = el(A, 'ch3d-caption');
        assert.ok(clock.classes.has('is-glow') && cap.classes.has('is-hide'), '年号は止まって光り、字幕は溜めで消えている');
        await until(A, () => secs(A, t0) >= 5.3, true, 9000);
        assert.ok(wrap.classes.has('is-reveal'), '5.2 秒でメダリオンが出る');
        assert.equal(medal.attrs['aria-hidden'], undefined, '出たら読み上げにも出す');
        assert.equal(clock.textContent, '1990 . 12 . 31', '年号は入力どおりで止まる');
        await until(A, () => !!A.holdBtn(), true, 9000);
        assert.equal(A.holdBtn().textContent, 'タップして鑑定結果を見る');
        assert.ok(wrap.classes.has('is-hold') && clock.classes.has('is-hide'));
        for (let i = 0; i < 100; i++) await step(A, 100, true);
        assert.equal(o.done, false, '待機に時間制限は無い');
        await tap(A);
        await until(A, () => o.done, true, 2000);
        assert.ok(o.r.ok);
        assert.equal(A.logs.rendered, '114');
        assert.equal(A.stageEl.children.length, 0);
        assert.equal(A.logs.errors.length, 0);
    });
}

test('q1) CSS 演出: 「カチッ」の光（is-click）は外輪 2.0 秒 → 中輪 3.4 秒 → 内輪 4.6 秒の順に付く。字幕は3D と同じ幕ごとの文言', async () => {
    const A = makeChronoApp({ rendererThrows: true });
    A.run(INPUT);
    const t0 = A.w.t;
    await until(A, () => !!el(A, 'ch-wrap'), true, 3000);
    const wrap = el(A, 'ch-wrap'), rings = wrap.children.find((x) => x.className === 'ch-rings').children, cap = el(A, 'ch3d-caption');
    const lit = () => rings.map((r) => r.classes.has('is-click'));
    assert.equal(cap.textContent, '1990年12月31日。あなたが生まれた夜へ');
    await until(A, () => secs(A, t0) >= 1.9, true, 9000);
    assert.deepEqual(lit(), [false, false, false]);
    await until(A, () => secs(A, t0) >= 2.1, true, 9000);
    assert.deepEqual(lit(), [true, false, false]); assert.equal(cap.textContent, '20の紋章から、あなたの印を');
    await until(A, () => secs(A, t0) >= 3.5, true, 9000);
    assert.deepEqual(lit(), [true, true, false]); assert.equal(cap.textContent, '13の音から、あなたの響きを');
    await until(A, () => secs(A, t0) >= 4.7, true, 9000);
    assert.deepEqual(lit(), [true, true, true]);
    A.app.skip(); await until(A, () => A.logs.rendered === '114', true, 1000);
});

test('q2) CSS 演出: 時間がほとんど残っていなければ、メダリオンを出した状態で待機に入る。スキップ（abort）で即終わる。年号は最終の文字', async () => {
    const C = makeChronoCssWorld();
    const ac = new AbortController();
    let held = 0;
    const ctx = C.mkCtx(ac.signal, () => { held++; }, { input: { year: 1990, month: 12, day: 31 }, now: NOW });
    const p = C.sb.StageChronoFallback.playCss(ctx, 6300);
    await new Promise((r) => setTimeout(r, 40)); // 段取りの待ちは実時間で 1ms
    const wrap = ctx.stageEl.children.find((x) => x.className === 'ch-wrap');
    assert.ok(wrap.classes.has('is-reveal') && wrap.classes.has('is-fast'));
    assert.equal(held, 1);
    assert.ok(C.buttons().some((b) => /ch-hold-btn/.test(b.className)));
    ac.abort(); await p;
    assert.ok(ctx.calls.includes('unison'));
    // 待機が使えない（holdBegin なし）ときは、時間いっぱい演出して終わる。音は 3D と同じ順（溜めは無音）
    const D = makeChronoCssWorld();
    const ctx2 = D.mkCtx(new AbortController().signal, null, { input: undefined });
    await D.sb.StageChronoFallback.playCss(ctx2, 0);
    assert.deepEqual(ctx2.calls.filter((n) => n !== 'sparkle'), ['rewind', 'click', 'spin', 'click', 'count', 'click', 'unison']);
    assert.ok(ctx2.calls.includes('unison'));
});

// ---------- controller・登録・音・CSS ----------
test('r1) controller は演出に生年月日（数値だけ）を渡す。形が崩れていれば渡さない。契約（stage-contract.js）は変えていない', async () => {
    const A = makeChronoApp({});
    let seen = 'unset';
    A.sb.StageThemes.register({ id: 'spy', label: 's', shortLabel: 's', description: 's', duration: 3000, async play(ctx) { seen = ctx.input; } });
    const run = async (input) => { A.sb.StageApp.setTheme('spy'); seen = 'unset'; await A.sb.StageApp.run(Object.assign({ engine: 'dummy' }, input)); return seen; };
    const a = await run({ year: '1990', month: '8', day: '20', leapYearAdjust: true });
    assert.deepEqual([typeof a.year, a.year, a.month, a.day], ['number', 1990, 8, 20]);
    assert.equal(Object.keys(a).sort().join(), 'day,month,year', '数値だけ（engine などは渡さない）');
    const b = await run({ year: 2000, month: 2, day: 29 });
    assert.deepEqual([b.year, b.month, b.day], [2000, 2, 29]);
    assert.equal(await run({ year: 'abc', month: '1', day: '1' }), undefined);
    const z = await run({ year: '１９９０', month: '１２', day: '３１' }); // IME の全角数字も渡る
    assert.deepEqual([z.year, z.month, z.day], [1990, 12, 31]);
    assert.equal(await run({ year: '1990.5', month: '1', day: '1' }), undefined);
    assert.equal(await run({}), undefined);
    const c = fs.readFileSync(path.join(ROOT, 'js/stage/stage-contract.js'), 'utf8');
    assert.ok(!/chrono|input/.test(c.replace(/\/\*[\s\S]*?\*\//g, '')), 'stage-contract.js は変えていない（input を契約に足さない）');
});

test('r2) 登録: id・名前・説明・themeColor・演出時間 7000ms（契約の 3000〜10000）・待機あり。初期表示は chrono で、チップは先頭', () => {
    const C = makeChronoCssWorld();
    const t = C.sb.StageThemes.get('chrono');
    assert.equal(t.id, 'chrono'); assert.equal(t.label, '星巡りの刻'); assert.equal(t.shortLabel, '星巡り');
    assert.equal(t.description, '星空が過去へ巻き戻り、生まれた瞬間の星が重なります。');
    assert.equal(t.themeColor, '#070a18'); assert.equal(t.duration, 7000); assert.equal(t.holdsForTap, true);
    assert.ok(t.duration >= C.sb.StageThemes.MIN_DURATION && t.duration <= C.sb.StageThemes.MAX_DURATION);
    // 初期テーマ: chrono.js を先に読み込んだ世界で controller を起こすと、保存が無ければ chrono から始まり、チップの先頭も chrono
    const W = W0.makeWorld(['js/stage/stage-contract.js', 'js/stage/stage-effects.js'], { matchMedia: () => ({ matches: false }) });
    const sb = W.sb, chips = [];
    sb.StageUI = { $: (id) => sb.document.getElementById(id), initForm() {}, readForm: () => INPUT, writeForm() {}, showError() {}, renderChips(box, themes) { themes.forEach((x) => chips.push(x.id)); }, markChip() {}, setSoundButton() {}, fitTitle() {}, renderResult() {} };
    sb.StageAudio = { unlock() {}, play: () => true, stopAll() {}, toggleMuted: () => false, isMuted: () => false };
    ['js/stage/themes/chrono.js', 'js/stage/themes/tarot.js', 'js/stage/themes/pop.js', 'js/stage/stage-controller.js'].forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    assert.equal(sb.StageApp.getState().themeId, 'chrono', '初期テーマは chrono');
    assert.equal(chips[0], 'chrono');
    assert.equal(sb.document.body.dataset.theme, 'chrono');
});

test('r2b) 保存済みの古いテーマ（削除した wamodern・fever）は、エラーにせず初期テーマ chrono へ戻り、保存も chrono に直る。有効な保存（pop）はそのまま', () => {
    const boot = (saved) => {
        const W = W0.makeWorld(['js/stage/stage-contract.js', 'js/stage/stage-effects.js'], { matchMedia: () => ({ matches: false }) });
        const sb = W.sb, chips = [], mem = { 'stage.theme': saved };
        sb.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
        sb.StageUI = { $: (id) => sb.document.getElementById(id), initForm() {}, readForm: () => INPUT, writeForm() {}, showError() {}, renderChips(box, themes) { themes.forEach((x) => chips.push(x.id)); }, markChip() {}, setSoundButton() {}, fitTitle() {}, renderResult() {} };
        sb.StageAudio = { unlock() {}, play: () => true, stopAll() {}, toggleMuted: () => false, isMuted: () => false };
        ['js/stage/themes/chrono.js', 'js/stage/themes/tarot.js', 'js/stage/themes/pop.js', 'js/stage/stage-controller.js'].forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
        return { sb, chips, mem };
    };
    ['wamodern', 'fever', 'nope'].forEach((old) => {
        const A = boot(old);
        assert.equal(A.sb.StageApp.getState().themeId, 'chrono', old + ' -> chrono');
        assert.equal(A.sb.document.body.dataset.theme, 'chrono');
        assert.deepEqual(A.chips, ['chrono', 'tarot', 'pop']);
        assert.equal(A.mem['stage.theme'], 'chrono', '保存し直される');
    });
    assert.equal(boot('pop').sb.StageApp.getState().themeId, 'pop', '有効な保存は残る');
});

test('r3) 音: 巻き戻し（rewind）・カチッ（click）・紋章のルーレットの刻み（spin）・音を数える（count）・和音（unison）は登録され、静か（1音の大きさ 0.1 以下）で、有限の周波数だけを鳴らす。演出の長さに収まる', () => {
    const recs = {};
    const sb = { StageAudio: { defineSound(n, f) { recs[n] = f; } } };
    sb.globalThis = sb; vm.createContext(sb);
    vm.runInContext(read('js/stage/stage-sounds.js'), sb, { filename: 'stage-sounds.js' });
    for (const n of ['chime', 'bell', 'sparkle', 'rewind', 'click', 'spin', 'count', 'unison']) assert.equal(typeof recs[n], 'function', n);
    const rec = (n, o) => { const tones = [], noises = []; recs[n]({ tone: (x) => tones.push(x), noise: (x) => noises.push(x), now: () => 0 }, o || {}); return { tones, noises }; };
    const quiet = (tones, n, max) => {
        assert.ok(tones.every((o) => Number.isFinite(o.freq) && o.freq > 0 && (o.gain === undefined || o.gain <= 0.1) && o.dur > 0), n + ': 静か・有限');
        assert.ok(tones.every((o) => (o.at || 0) + o.dur <= max), n + ': 長さに収まる');
    };
    const MK = (() => { const w = { globalThis: null }; w.globalThis = w; vm.createContext(w); vm.runInContext(read('js/stage/themes/chrono-3d-marks.js'), w); return w.StageChronoMarks; })();
    const r = rec('rewind'); assert.ok(r.tones.length >= 10); quiet(r.tones, 'rewind', 2.0);
    const gaps = r.tones.filter((o) => o.type === 'triangle').map((o) => o.at);
    assert.ok(gaps[1] - gaps[0] < gaps[gaps.length - 1] - gaps[gaps.length - 2], '巻き戻しの刻みは、はじめは速く、止まる前にゆっくり');
    const u = rec('unison'); assert.ok(u.tones.length >= 4); quiet(u.tones, 'unison', 2.3);
    const c = rec('click', { step: 2 }); assert.ok(c.tones.length >= 3 && c.noises.length >= 1); quiet(c.tones, 'click', 0.5);
    assert.ok(rec('click', { step: 3 }).tones[0].freq > rec('click', { step: 1 }).tones[0].freq, 'カチッは幕が進むほど少し高い');
    assert.equal(rec('click', {}).tones.length, c.tones.length, 'step が無くても鳴る');
    const sp = rec('spin', { times: MK.crossTimes(13).map((x) => x - 2.0) }); assert.equal(sp.tones.length, 33); quiet(sp.tones, 'spin', 1.4);
    assert.ok(sp.tones[0].freq > sp.tones[32].freq, 'ルーレットの刻みはだんだん低く');
    const ct = rec('count', { times: MK.tickTimes(10).map((x) => x - 3.4) }); assert.ok(ct.tones.length >= 10 && ct.tones.length <= 11); quiet(ct.tones, 'count', 1.6);
    assert.equal(rec('spin', {}).tones.length, 0, '刻みの時刻が無ければ鳴らさない');
    assert.equal(rec('count', { times: [NaN, -1, 5] }).tones.length, 0, '壊れた時刻は無視');
    assert.equal(rec('count', { times: Array.from({ length: 40 }, (_, i) => i * 0.03) }).tones.length <= 14, true, '13 音まで');
});

test('r4) CSS: 待機ボタン（真鍮の二重線・focus-visible の輪）・年号・字幕・canvas・低モーション。画面端で切れる加算合成・ネオンは使わない', () => {
    const css = fs.readFileSync(path.join(ROOT, 'css/stage/theme-chrono-play.css'), 'utf8');
    for (const sel of ['.ch3d-canvas', '.ch3d-clock', '.ch3d-caption', '.ch-hold-btn', '.ch-hold-btn:focus-visible', '.ch-hold-btn.is-abs', '.ch-wrap', '.ch-medal', '.ch-ring', '.ch-r1.is-click', '--ch-d1', '--ch-d2', '--ch-d3', '@keyframes chFlash']) assert.ok(css.includes(sel), sel);
    assert.ok(/\.ch-hold-btn:focus-visible\s*\{[^}]*outline:\s*[3-9]px solid/.test(css), 'focus-visible の輪は 3px 以上');
    assert.ok(/body\[data-theme="chrono"\] \.tr-holding/.test(css));
    assert.ok(/\.ch-medal\s*\{[^}]*opacity:\s*0/.test(css), 'CSS 版のメダリオンは、出る合図（is-reveal）まで見えない');
    assert.ok(/@media \(prefers-reduced-motion: reduce\)/.test(css));
    assert.ok(!/mix-blend-mode|blend-mode:\s*(screen|plus-lighter)|ff00ff|#f0f|hotpink/i.test(css), '加算合成・ネオンは使わない');
    assert.ok(/\.ch3d-canvas\s*\{[^}]*pointer-events:\s*none/.test(css));
});
