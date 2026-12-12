/**
 * 星巡りの刻: 約7秒の3幕の中身のテスト（外部接続なし）。
 * 第1幕 年 / 第2幕 紋章（20の目印をルーレットの光が走り、あなたの紋章で止まる）/ 第3幕 音（13の目盛りがあなたの音の数まで灯る）/
 * 溜め（星空も光も止まる）/ カメラ / controller の打ち切り（chrono は 7000 + 1200、タロット・ポップは従来のまま）。
 * 計算は THREE 無しの純粋な関数（chrono-3d-marks.js・chrono-3d-motion.js）を直接、場面は tests/helpers/chrono-world.js の偽の世界で見る。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const H = require('./helpers/hold-world');
const { makeChronoWorld, makeChronoCssWorld, step, until, start, flush, starsGroup, marksGroups, ringPivots, beadOf, read } = require('./helpers/chrono-world');

const pure = (() => { const C = makeChronoCssWorld(); return { MK: C.sb.StageChronoMarks, M: C.sb.StageChronoMotion, P: C.sb.StageChronoParts }; })();
const { MK, M, P } = pure;
const secs = (W, s) => (W.w.t - s.t0) / 1000;
const R = (key, accent) => ({ key, badge: 'KIN ' + key, title: '白い魔法使い', subtitle: '惑星の音', accent: accent || '#3b82f6' });

test('a) 紋章と音の求め方: 紋章 = ((kin-1) % 20) + 1、音 = ((kin-1) % 13) + 1。端の値と、KIN 番号でない key は null', () => {
    const cases = [['1', 1, 1], ['13', 13, 13], ['14', 14, 1], ['20', 20, 7], ['21', 1, 8], ['114', 14, 10], ['247', 7, 13], ['259', 19, 12], ['260', 20, 13]];
    cases.forEach(([k, c, t]) => { assert.equal(MK.crestOf(k), c, 'KIN ' + k + ' 紋章'); assert.equal(MK.toneOf(k), t, 'KIN ' + k + ' 音'); });
    for (let kin = 1; kin <= 260; kin++) {
        assert.equal(MK.crestOf(String(kin)), ((kin - 1) % 20) + 1); assert.equal(MK.toneOf(kin), ((kin - 1) % 13) + 1, '数値でも求まる');
        assert.ok(MK.crestOf(kin) >= 1 && MK.crestOf(kin) <= 20 && MK.toneOf(kin) >= 1 && MK.toneOf(kin) <= 13);
    }
    for (const bad of [undefined, null, '', 'abc', '0', '261', '-1', '1.5', ' 12', '１２', 'KIN 114', NaN, {}, [], 0, 261]) {
        assert.equal(MK.crestOf(bad), null, JSON.stringify(bad)); assert.equal(MK.toneOf(bad), null, JSON.stringify(bad));
    }
    assert.deepEqual([0, 1, 2, 3, 4, 19].map(MK.hueOf), [0xe0463c, 0xf4f1e8, 0x4a7fe0, 0xf0c93c, 0xe0463c, 0xf0c93c], '赤・白・青・黄のくり返し（紋章1が赤）');
});

test('b) ルーレット: 光は R0 から20の目印を走り、だんだん遅くなり、あなたの紋章で止まって灯る（どの紋章でも）。止まったあとは、その1つだけが灯る', () => {
    for (let idx = 0; idx < 20; idx++) {
        const cross = MK.crossTimes(idx);
        assert.equal(cross.length, 20 + idx, '一周 + あなたの紋章まで');
        assert.equal(cross[cross.length - 1], MK.landAt());
        assert.ok(MK.landAt() > 3.1 && MK.landAt() < 3.4, '3.4 秒の「カチッ」より前に止まる: ' + MK.landAt());
        for (let i = 2; i < cross.length; i++) assert.ok(cross[i] - cross[i - 1] >= cross[i - 1] - cross[i - 2] - 1e-9, 'だんだん遅くなる: idx=' + idx + ' i=' + i);
        let last = -1, passes = 0;
        for (let t = MK.R0; t <= 3.4; t += 0.004) {
            const lv = MK.crestLevels(t, idx);
            assert.equal(lv.length, 20);
            assert.ok(lv.every((v) => v >= 0 && v <= 1));
            const top = lv.indexOf(Math.max(...lv));
            if (top !== last) { passes++; last = top; }
        }
        assert.equal(last, idx, '最後に灯っているのは、あなたの紋章の目印（idx=' + idx + '）');
        assert.ok(passes >= 20, '光が一周以上走った: ' + passes);
        MK.crestLevels(3.4, idx).forEach((v, i) => (i === idx ? assert.equal(v, 1) : assert.ok(v < 0.4, `カチッのころは尾が残る程度: ${i} ${v}`)));
        MK.crestLevels(3.9, idx).forEach((v, i) => (i === idx ? assert.equal(v, 1) : assert.ok(v < 0.02, `止まったあとは他が消える: ${i} ${v}`)));
        assert.equal(MK.crestLevels(MK.R0 - 0.1, idx).reduce((a, b) => a + b, 0), 0, '走り出す前は灯らない');
        assert.equal(MK.crestLevels(4.7, idx)[idx], 1, '灯ったまま残る');
    }
    assert.ok(MK.crestPulse(MK.landAt() - 0.01) === 0 && MK.crestPulse(MK.landAt()) === 1 && MK.crestPulse(4.5) < 0.01, '止まった瞬間のひと呼吸');
});

test('c) ルーレット（key が不正）: 止まらずに一周して消える。どの目印も最後まで残らない', () => {
    for (const t of [MK.landAt() + 0.8, 4.0, 4.7]) assert.ok(MK.crestLevels(t, null).every((v) => v < 0.01), 't=' + t);
    let max = 0; for (let t = MK.R0; t < MK.landAt(); t += 0.01) max = Math.max(max, ...MK.crestLevels(t, null));
    assert.equal(max, 1, '走っている間は灯る');
    assert.equal(MK.crossTimes().length, 20, '一周');
});

test('d) 音の目盛り: 1つずつ灯り、あなたの音の数（1〜13）で止まる。数だけが灯って、残りは消えたまま。最後の1つが脈打つ', () => {
    for (let n = 1; n <= 13; n++) {
        const ts = MK.tickTimes(n);
        assert.equal(ts.length, n);
        assert.equal(ts[0], MK.K0); assert.ok(Math.abs(ts[n - 1] - (n > 1 ? MK.K0 + MK.KSPAN : MK.K0)) < 1e-9);
        for (let i = 2; i < n; i++) assert.ok(ts[i] - ts[i - 1] >= ts[i - 1] - ts[i - 2] - 1e-9, 'だんだん間があく');
        assert.ok(MK.toneLevels(MK.K0 - 0.05, n).every((v) => v === 0), '数え始める前は灯らない');
        const lit = (t) => MK.toneLevels(t, n).filter((v) => v > 0.99).length;
        assert.equal(lit(4.6), n, `n=${n}: 灯るのは ${n} 個`);
        assert.equal(lit(4.9), n, '止まったら増えも減りもしない');
        assert.ok(MK.toneLevels(4.6, n).slice(n).every((v) => v === 0), '残りは消えたまま');
        let prev = 0; for (let t = 3.4; t <= 4.6; t += 0.01) { const c = lit(t); assert.ok(c >= prev, '灯ったものは消えない'); prev = c; }
        assert.equal(MK.tonePulse(MK.K0 - 0.1, n), 1);
        let hi = 1; for (let t = ts[n - 1]; t < ts[n - 1] + 1.2; t += 0.01) hi = Math.max(hi, MK.tonePulse(t, n));
        assert.ok(hi > 1.3 && hi <= 1.5 + 1e-9, '最後の1つが脈打つ: ' + hi);
    }
    assert.equal(MK.toneLevels(4.85, null).filter((v) => v > 0.02).length, 0, 'key が不正なら、全部を順に灯して、溜めの前に消える');
    let max = 0; for (let t = 3.4; t < 4.6; t += 0.01) max = Math.max(max, ...MK.toneLevels(t, null));
    assert.ok(max > 0.5, "順に灯る光が見える");
    assert.equal(MK.tonePulse(4.4, null), 1);
});

test('e) 溜め（4.85〜5.2 秒）: 星空の回転・奥行き・リング・光の粒・カメラ・揺れがすべて止まる。その前後は動いている', () => {
    const T = M.T;
    assert.deepEqual([T.year, T.crest, T.tone, T.align, T.hush, T.birth, T.glow, T.hold], [0, 2.0, 3.4, 4.6, 4.85, 5.2, 6.0, 7.0]);
    const ts = [4.86, 4.95, 5.05, 5.15, 5.199];
    for (const t of ts) {
        const J = JSON.stringify;
        assert.equal(M.starAngle(t), M.starAngle(4.86), '星空は回らない t=' + t);
        assert.equal(M.starZ(t), M.starZ(4.86));
        assert.equal(M.hush(t), 1);
        assert.equal(J(M.shake(t)), J({ x: 0, y: 0 }));
        for (let i = 0; i < 3; i++) { assert.equal(J(M.ringPose(i, t)), J(M.ringPose(i, 4.86)), 'リング' + i + ' は止まっている'); assert.equal(M.flash(i, t), 0, '光も出ていない'); }
        assert.equal(J(M.camPose(t, 0.85)), J(M.camPose(4.85, 0.85)), 'カメラは静止（寄ったまま）');
    }
    assert.ok(M.starAngle(4.5) < M.starAngle(4.8) && M.starAngle(5.6) > M.starAngle(5.2), '前後は動く');
    assert.ok(M.hush(4.0) === 0 && M.hush(5.6) === 0);
    // 揺れ（カチッ）は 3 回、数 px 相当（0.05 ワールド単位未満）。止まる前は 0
    assert.equal(JSON.stringify(M.shake(1.9)), '{"x":0,"y":0}');
    [2.0, 3.4, 4.6].forEach((L) => {
        let mx = 0; for (let t = L; t < L + 0.4; t += 0.002) { const s = M.shake(t); mx = Math.max(mx, Math.abs(s.x), Math.abs(s.y)); }
        assert.ok(mx > 0.008 && mx < 0.05, 'カチッの揺れは小さい: ' + mx);
        assert.equal(JSON.stringify(M.shake(L + 0.25)), '{"x":0,"y":0}');
    });
});

test('f) リングの収まり方: 外輪 2.0・中輪 3.4・内輪 4.6 秒に正面（x=y=z=0、光の粒は頂点）で止まり、収まる瞬間に光る。収まったあとは動かない（外輪だけ余韻の 6.0 秒から回る）', () => {
    [2.0, 3.4, 4.6].forEach((L, i) => {
        const before = M.ringPose(i, L - 0.3), at = M.ringPose(i, L + 0.5);
        assert.ok(Math.abs(before.y) > 1e-3 || Math.abs(before.z) > 1e-3 || Math.abs(before.x) > 1e-3, `リング${i}: 収まる前は動いている`);
        assert.ok(Math.abs(at.x) < 1e-9 && Math.abs(at.y) < 1e-9 && Math.abs(at.z) < 1e-9, `リング${i}: 収まったら正面で動かない`);
        assert.ok(Math.abs(at.bead - Math.PI / 2 - Math.PI * 2 * M.RING[i].orbit) < 1e-9, `リング${i}: 光の粒は頂点`);
        assert.equal(M.flash(i, L - 0.01), 0); assert.equal(M.flash(i, L), 1); assert.equal(M.flash(i, L + 0.3), 0, '光は 0.25 秒で消える');
        const kick = M.ringPose(i, L + 0.1).z; assert.ok(Math.abs(kick) > 1e-4 && Math.abs(kick) < 0.04, 'カチッの小さな揺れ（2°以内）: ' + kick);
    });
    assert.ok(M.ringPose(0, 6.8).z > M.ringPose(0, 6.2).z && M.ringPose(0, 6.0).z === 0, '外輪は余韻（6.0 秒〜）でごくゆっくり回る');
    assert.equal(M.ringPose(1, 6.8).z, 0); assert.equal(M.ringPose(2, 6.8).z, 0);
    assert.ok(M.outerDrift(8) - M.outerDrift(7) < 0.1, 'ごくゆっくり（1 秒に 0.1 ラジアン未満）');
    // 中輪は 2.4 秒、内輪は 3.5 秒には転がり終えて、第2幕・第3幕で目印が読める（直径まわりの回転がほぼ表向き）
    assert.ok(Math.abs(Math.sin(M.ringPose(1, 2.5).y)) < 0.05 && Math.abs(Math.sin(M.ringPose(2, 3.6).y)) < 0.05, '自分の幕のときは表を向いている');
    assert.ok(Math.abs(M.ringPose(1, 2.8).x) < 0.2 && Math.abs(M.ringPose(2, 4.0).x) < 0.2, '傾きは小さい');
});

test('g) カメラ: 斜め上から少し引いて始まり、4.6〜4.85 に正面へ回り込んでぐっと寄り、5.2 秒から待機の距離へゆっくり戻る。寄りは画面に合わせて決まる', () => {
    const c0 = M.camPose(0, 0.84), c46 = M.camPose(4.6, 0.84), c49 = M.camPose(4.85, 0.84), c7 = M.camPose(7, 0.84);
    assert.ok(c0.el > 0.2 && c0.k > 1.1 && Math.abs(c0.az) > 0.2, '斜め上から引いて');
    assert.ok(c49.el === 0 && c49.az === 0, '正面');
    assert.ok(Math.abs(c49.k - 0.84) < 1e-9 && c49.k < c46.k - 0.2, 'ぐっと寄る');
    assert.ok(c46.el > 0.05 && c46.k > 1.0, '4.6 秒まではまだ斜め');
    assert.ok(c7.k === M.HOLDK && c7.k > c49.k && c7.k <= 1, '待機は少し戻る: ' + c7.k);
    assert.ok(M.camPose(6, 0.84).k > c49.k && M.camPose(6, 0.84).k < c7.k, 'ゆっくり戻る');
});

// ---------- 場面（偽の THREE） ----------
const coreOp = (g, i) => g.children[i * 3 + 1].material.opacity;
const baseOf = (g, i) => g.children[i * 3];
const lit = (g, n) => Array.from({ length: n }, (_, i) => coreOp(g, i));

test('h) 場面: 20の目印・13の目盛りがリングの上に置かれ、ルーレットが止まった紋章・数えた音の数だけが灯る。灯りの色は result.accent。溜めの間、星空も光も動かない', async () => {
    const W = makeChronoWorld({});
    const s = start(W, { result: R('114', '#3b82f6') }); // KIN 114: 紋章 14（位置 13）、音 10
    await until(W, () => W.c.render >= 1, true);
    const mk = marksGroups(W), pv = ringPivots(W), stars = starsGroup(W);
    assert.ok(mk.crest && mk.tone, '目印・目盛りの Group が見つかる');
    assert.equal(mk.crest.children.length, 60); assert.equal(mk.tone.children.length, 39);
    assert.ok(pv[1].children.includes(mk.crest) && pv[2].children.includes(mk.tone), '中輪に20の目印、内輪に13の目盛り');
    assert.ok(beadOf(pv[1]) === pv[1].children[pv[1].children.length - 1], '光の粒は最後の子のまま');
    assert.ok(!pv[0].children.includes(mk.crest) && !pv[0].children.includes(mk.tone));
    await until(W, () => secs(W, s) >= 1.5, true);
    assert.ok(mk.crest.children.every((o) => o.visible === false), '1.5 秒: 目印はまだ置かれていない');
    await until(W, () => secs(W, s) >= 2.5, true);
    assert.ok(mk.crest.children.every((o) => o.visible === true), '2.5 秒: 20の目印が置かれた');
    assert.ok(mk.tone.children.every((o) => o.visible === false), '目盛りは第3幕で置かれる');
    await until(W, () => secs(W, s) >= 3.3, true);
    lit(mk.crest, 20).forEach((v, i) => (i === 13 ? assert.equal(v, 1, 'あなたの紋章（14 番目）が灯る') : assert.ok(v < 0.7, `他の目印は尾を残して消えていく ${i}: ${v}`)));
    const target = mk.crest.children[13 * 3 + 1].material;
    assert.equal(target.color, P.beadColor('#3b82f6'), '灯りの色は result.accent');
    assert.notEqual(mk.crest.children[12 * 3 + 1].material.color, target.color, '他の目印は自分の色');
    // 目印の色は 赤・白・青・黄のくり返し（暗くした色）。0 番目と 4 番目は同じ赤
    assert.equal(baseOf(mk.crest, 0).material.color, baseOf(mk.crest, 4).material.color);
    assert.notEqual(baseOf(mk.crest, 0).material.color, baseOf(mk.crest, 1).material.color);
    await until(W, () => secs(W, s) >= 3.95, true);
    lit(mk.crest, 20).forEach((v, i) => (i === 13 ? assert.equal(v, 1) : assert.ok(v < 0.02, `止まったあとは他が消える ${i}: ${v}`)));
    await until(W, () => secs(W, s) >= 4.55, true);
    assert.deepEqual(lit(mk.tone, 13).map((v) => (v > 0.99 ? 1 : v < 0.01 ? 0 : 0.5)), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0], '音 10 → 10 個の目盛りが灯る');
    assert.ok(mk.tone.children.every((o) => o.visible === true));
    assert.equal(coreOp(mk.crest, 13), 1, '紋章は灯ったまま');
    // 溜め: 星空・リング・光の粒・目盛りが4.9〜5.19 秒の間、1フレームも動かない
    await until(W, () => secs(W, s) >= 4.9, true);
    const snap = () => JSON.stringify([stars.rotation.z, stars.position.z, pv.map((p) => [p.rotation.x, p.rotation.y, p.rotation.z, beadOf(p).position.x, beadOf(p).position.y]), W.c.camera.position.x, W.c.camera.position.y, W.c.camera.position.z, lit(mk.tone, 13), lit(mk.crest, 20)]);
    const frozen = snap();
    while (secs(W, s) < 5.19) { await step(W, 16, true); assert.equal(snap(), frozen, '溜め t=' + secs(W, s).toFixed(2)); }
    await until(W, () => secs(W, s) >= 5.6, true);
    assert.notEqual(snap(), frozen, '誕生のあとは動く');
    s.ac.abort(); await flush(); await step(W, 50, false);
});

test('i) 場面（key が不正）: 紋章は止まらず一周して消え、目盛りは順に灯って消える。例外にならず最後まで流れて全部 dispose される（目印・目盛りの材質も）', async () => {
    const W = makeChronoWorld({});
    const s = start(W, { result: R('abc') });
    await until(W, () => s.out.done, true);
    assert.ok(s.out.ok);
    const mk = marksGroups(W);
    assert.ok(lit(mk.crest, 20).every((v) => v < 0.01) && lit(mk.tone, 13).every((v) => v < 0.01), '何も灯ったまま残らない');
    assert.equal(W.c.tracked.filter((x) => !x.disposed).length, 0, '目印・目盛りの Geometry・Material・Texture も全部 dispose');
    assert.ok(mk.crest.children.every((o) => o.material && o.material.disposed >= 1), '20 の目印の材質');
});

test('j) 紋章・音の端の値でも流れる（KIN 1・20・21・260）。目印・目盛りの数は紋章・音と一致し、止まったら増減しない', async () => {
    for (const [key, crest, tone] of [['1', 1, 1], ['20', 20, 7], ['21', 1, 8], ['260', 20, 13]]) {
        const W = makeChronoWorld({});
        const s = start(W, { result: R(key) });
        await until(W, () => secs(W, s) >= 4.7, true);
        const mk = marksGroups(W);
        const lc = lit(mk.crest, 20).map((v) => v > 0.99), lt = lit(mk.tone, 13).filter((v) => v > 0.99).length;
        assert.equal(lc.filter(Boolean).length, 1, 'KIN ' + key + ': 灯る紋章は1つ');
        assert.equal(lc.indexOf(true) + 1, crest, 'KIN ' + key + ': 紋章 ' + crest);
        assert.equal(lt, tone, 'KIN ' + key + ': 音 ' + tone);
        s.ac.abort(); await flush(); await step(W, 50, false);
    }
});

// ---------- controller の打ち切り ----------
test('k) controller: 星巡りの刻（自動演出 7000ms）は 8200ms まで打ち切られず待機に入れる（上限 8500ms）。タロット・ポップは従来どおり（演出時間 + 1200ms）', async () => {
    const A = H.appWorld(false);
    vm.runInContext(H.read('js/stage/themes/chrono.js'), A.sb, { filename: 'chrono.js' });
    const tarot = A.sb.StageThemes.get('tarot').duration, pop = A.sb.StageThemes.get('pop').duration;
    assert.deepEqual([tarot, pop], [4600, 4200]);
    const mkTheme = (id, duration, holdAt) => A.sb.StageThemes.register({
        id, label: id, shortLabel: id, description: id, duration, holdsForTap: true,
        async play(ctx) { await ctx.effects.sleep(holdAt, ctx.signal); ctx.holdBegin(); A.seen[id] = 'held'; await new Promise((res) => { A.seen['rel_' + id] = res; ctx.signal.addEventListener('abort', res, { once: true }); }); }
    });
    const cases = [['c-chrono', 7000], ['c-tarot', tarot], ['c-pop', pop]];
    for (const [id, d] of cases) {
        mkTheme(id + '-ok', d, d + 1100); mkTheme(id + '-late', d, d + 1300);
        const ok = H.runApp(A, id + '-ok');
        await H.advance(A.W, d + 1150);
        assert.equal(A.seen[id + '-ok'], 'held', id + ': 演出時間 + 1100ms で待機に入れる');
        assert.equal(ok.done, false);
        await H.advance(A.W, 30000);
        assert.equal(ok.done, false, id + ': 待機に入ったあとは時間制限なし');
        A.seen['rel_' + id + '-ok'](); await H.advance(A.W, 50);
        assert.ok(ok.done);
        const late = H.runApp(A, id + '-late');
        await H.advance(A.W, d + 1150);
        assert.equal(late.done, false);
        await H.advance(A.W, 100);
        assert.ok(late.done && late.r.ok, id + ': 演出時間 + 1200ms で打ち切られて結果へ（固まらない）');
        assert.equal(A.seen[id + '-late'], undefined, id + ': 打ち切られたので待機には入らない');
    }
    // 待機しないテーマの打ち切りは変わらない（planned + 300、5秒まで。契約の MAX_DURATION が 10000 でも）
    const B = H.appWorld(false);
    const o = H.runApp(B, 'plain2');
    await H.advance(B.W, 4800); assert.equal(o.done, false);
    await H.advance(B.W, 200); assert.ok(o.done, '待機なしは 4900ms');
    B.sb.StageThemes.register({ id: 'long-plain', label: 'l', shortLabel: 'l', description: 'l', duration: 9000, async play(ctx) { await new Promise((res) => ctx.signal.addEventListener('abort', res, { once: true })); } });
    const lp = H.runApp(B, 'long-plain');
    await H.advance(B.W, 4950); assert.equal(lp.done, false);
    await H.advance(B.W, 100); assert.ok(lp.done && lp.r.ok, '待機しないテーマは 9000ms と書いても 5000ms で打ち切る');
    const c = H.read('js/stage/stage-controller.js');
    assert.match(c, /HOLD_LIMIT_MAX = 8500;/);
    assert.equal(A.sb.StageThemes.MAX_DURATION, 10000, '契約（stage-contract.js）の上限は 10000 のまま');
});

test('l) 時刻表がずれない・未来の日付・大きなフレーム飛びでも誕生の和音と3回目のカチッは鳴る', () => {
    const C = makeChronoCssWorld(), S = C.sb.StageChrono, Tm = C.sb.StageChronoMotion.T;
    S.STAGES.forEach(([name, sec]) => assert.equal(Tm[name], sec, name + ' は CSS 版と 3D 版で同じ時刻'));
    const NOW = new Date(2026, 11, 12);
    assert.equal(S.clockInfo({ now: NOW, input: { year: 2030, month: 1, day: 1 }, result: { badge: 'K' } }).birth, null, '未来の日付は巻き戻しにしない');
    assert.equal(S.clockInfo({ now: NOW, input: { year: 2026, month: 12, day: 12 }, result: { badge: 'K' } }).birth.y, 2026, '今日はそのまま');
    const src = read('js/stage/themes/chrono.js');
    assert.match(src, /name === 'birth'\) \{ audio\.play\('unison'\);/, '誕生の和音は latest に関係なく鳴らす');
    assert.match(src, /name === 'align'\) \{ audio\.play\('click', \{ step: 3 \}\); \}/, '3回目のカチッも同じ');
    assert.match(read('css/stage/theme-chrono-play.css'), /\.ch3d-caption\.is-hide \{ opacity: 0; transition-duration: \.15s; \}/, '字幕は溜めのうちに消し切る');
});
