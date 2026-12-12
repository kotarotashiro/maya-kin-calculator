/**
 * ポップガチャ: 約7秒の3幕の中身のテスト（外部接続なし）。
 * 第1幕（ハンドル・奥の玉・暗い膜）→ 落ちる（3回弾む）→ 第2幕（3段の揺れ・光・カメラ）→ フェイント（止まる・無音）→ 溜め（コトッ・ふくらみ）→
 * 第3幕（開く。表が初めて見える）→ 余韻 → 待機。計算は THREE 無しの純粋な関数（pop-3d-motion.js・pop-3d-crowd.js）を直接、
 * 場面と音は tests/helpers/pop-world.js の偽の世界で見る。タロット・星巡りの刻のテストは別ファイル。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makePopWorld, makePopApp, makeCssWorld, step, until, start, assertCleaned, flush, undisposed, read } = require('./helpers/pop-world');

const pure = (() => { const C = makeCssWorld(); return { M: C.sb.StagePop3DMotion, CR: C.sb.StagePop3DCrowd, FB: C.sb.StagePopFallback, C }; })();
const { M, CR, FB } = pure;
const T = M.T;
const secs = (W, s) => (W.w.t - s.t0) / 1000;
const range = (a, b, d) => { const o = []; for (let t = a; t <= b + 1e-9; t += d) o.push(Math.round(t * 1e6) / 1e6); return o; };
/** 場面の部品を拾えるように、Mesh と Sprite を記録する版に差し替える（start の前に呼ぶ） */
function record(W) {
    const TH = W.sb.THREE, M0 = TH.Mesh, S0 = TH.Sprite;
    W.meshes = []; W.sprites = [];
    TH.Mesh = class extends M0 { constructor(...a) { super(...a); W.meshes.push(this); } };
    TH.Sprite = class extends S0 { constructor(...a) { super(...a); W.sprites.push(this); } };
    return W;
}
const capRoot = (W) => W.c.groups.find((g) => g.children.length === 5);   // 玉（halo, 下半分, 上半分, 合わせ目の光, メダル）
const crowdGroup = (W) => W.c.groups.find((g) => g.children.some((k) => k.count === 7));
const dimMesh = (W) => W.meshes.find((m) => m.material && m.material.color === 0x1e2040);
const spotSprite = (W) => W.sprites.find((s) => s.material && s.material.color && s.material.color.h === '#fff1c8');

test('a) 時刻表: 約7秒の3幕。duration 7000・待機あり。フェーズは時刻順で、フェイント（4.0〜4.5）・溜め（4.5〜4.95）・開封 4.95・余韻 5.7〜7.0', () => {
    const th = pure.C.sb.StageThemes.get('pop');
    assert.equal(th.duration, 7000); assert.equal(th.holdsForTap, true);
    assert.equal(M.DURATION, 7000); assert.equal(pure.C.sb.StagePop3D.DURATION, 7000); assert.equal(FB.DURATION, 7000);
    const ts = Array.from(M.PHASES, (p) => p[0]);
    assert.deepEqual(ts, ts.slice().sort((a, b) => a - b), '時刻順');
    assert.deepEqual(Array.from(M.PHASES, (p) => p[1]), ['crank', 'crank2', 'gachan', 'drop', 'land', 'bounce2', 'bounce3', 'shake', 'shake2', 'shake3', 'feint', 'tilt', 'swell', 'open', 'prize', 'linger', 'shimmer']);
    assert.deepEqual([T.crank, T.crank2, T.gachan], [0, 0.35, 0.7], 'ガリ、ガリ、ガチャン');
    assert.equal(T.drop, 1.0); assert.equal(T.shake, 2.0); assert.equal(T.feint, 4.0); assert.equal(T.tilt, 4.5); assert.equal(T.open, 4.95); assert.equal(T.linger, 5.7); assert.equal(T.hold, 7.0);
    assert.ok(T.prize > T.open && T.prize - T.open <= 0.25, 'ファンファーレは開封のすぐあと');
    assert.ok(T.shimmer < 7.0 - 0.5, '光沢の筋は待機の前に終わる');
    FB.STAGES.forEach(([name, sec]) => assert.equal(T[name], sec, 'CSS 版の時刻表も同じ: ' + name));
    const fs = Array.from(FB.STAGES, (s) => s[1]);
    assert.deepEqual(fs, fs.slice().sort((a, b) => a - b));
});

test('b) 落ちて3回弾む: 1.0 秒に落ち始め、着地は 1.38 / 1.7 / 1.88 秒。弾みは大 → 中 → 小。2.0 秒にぴたりと止まる（それまで玉は画面の上で、見えない）', () => {
    const o0 = M.capsule(0.5, 6, 1), o1 = M.capsule(1.2, 6, 1);
    assert.equal(o0.visible, false, '落ち始める前は見えない');
    assert.equal(o1.visible, true);
    assert.ok(o1.hh < 6 && o1.hh > 0);
    [T.land, T.bounce2, T.bounce3].forEach((x) => assert.ok(M.capsule(x, 6, 1).hh < 1e-9, '着地: ' + x));
    const peak = (a, b) => Math.max(...range(a, b, 0.005).map((t) => M.fallHeight(t, 6)));
    const hops = [peak(T.land, T.bounce2), peak(T.bounce2, T.bounce3), peak(T.bounce3, T.shake)];
    assert.ok(hops[0] > 0.5 && hops[0] > 2 * hops[1] && hops[1] > 2 * hops[2] && hops[2] > 0.05, hops.join(' '));
    const rest = M.capsule(T.shake, 6, 1);
    assert.equal(rest.hh, 0); assert.ok(Math.abs(rest.rz) < 1e-6 && Math.abs(rest.rx) < 1e-6 && Math.abs(rest.ry) < 1e-6 && Math.abs(rest.x) < 1e-6, '2.0 秒には回転も横ずれも収まっている');
    assert.ok(Math.abs(rest.sx - 1) < 1e-9 && Math.abs(rest.sy - 1) < 1e-9);
});

test('c) 揺れの3段: 段ごとに強く速くなる（ガタ…、ガタ…、ガタガタガタッ）。変わり目で一瞬止まり、フェイントの直前は 0 に収まる', () => {
    const seg = M.STAGES.map((s) => {
        const ts = range(s.a, s.b, 0.002), rz = ts.map((t) => M.shakeAt(t).rz);
        let cross = 0; for (let i = 1; i < rz.length; i++) if (rz[i - 1] * rz[i] < 0) cross++;
        return { amp: Math.max(...rz.map(Math.abs)), cross };
    });
    assert.ok(seg[0].amp > 0.05 && seg[0].amp < seg[1].amp, '強くなる: ' + JSON.stringify(seg));
    assert.ok(seg[0].cross < seg[1].cross && seg[1].cross < seg[2].cross, '速くなる: ' + JSON.stringify(seg));
    assert.ok(seg[2].cross >= 8, '最後はガタガタガタッ（細かく）');
    [T.shake, T.shake2, T.shake3, T.feint].forEach((x) => assert.ok(M.shakeAt(x).gate < 0.01, '変わり目・終わりで一瞬止まる: ' + x));
    const e = M.capsule(T.feint - 0.0005, 6, 1);
    assert.ok(Math.abs(e.rz) < 0.01 && Math.abs(e.x) < 0.01 && Math.abs(e.ry) < 0.01, '段の終わりで、フェイントの静止へつながる');
});

test('d) 合わせ目の光: 段ごとに強くなり、フェイントで小さくなり、溜めで一気に最大へ。開いたら閃光（1 → 0）。ちらつくのは揺れの間だけ', () => {
    const mx = (a, b) => Math.max(...range(a, b, 0.004).map(M.lightAt));
    const s = [mx(T.shake, T.shake2), mx(T.shake2, T.shake3), mx(T.shake3, T.feint)];
    assert.ok(s[0] > 0.2 && s[0] < s[1] - 0.1 && s[1] < s[2] - 0.1, '段ごとに強くなる: ' + s.join(' '));
    assert.ok(Math.max(...range(T.feint + 0.12, T.tilt, 0.01).map(M.lightAt)) < 0.15, 'フェイントの間は小さい');
    assert.ok(M.lightAt(T.open - 0.002) > 0.97, '開封の直前に最大');
    assert.ok(M.lightAt(T.swell) < 0.3 && M.lightAt(T.open - 0.1) > 0.7, '溜めの後半で一気に上がる');
    assert.equal(M.lightAt(0.5), 0); assert.equal(M.lightAt(T.open + 0.1), 0);
    assert.ok(M.flashAt(T.open) > 0.99 && M.flashAt(T.open + 1.01) === 0 && M.flashAt(T.open - 0.01) === 0);
    const flat = range(T.feint + 0.12, T.tilt - 0.02, 0.0123).map(M.lightAt);
    assert.ok(Math.max(...flat) - Math.min(...flat) < 0.01, 'フェイントはちらつかない');
});

test('e) フェイント（4.0〜4.5）: 玉は完全に止まり、カメラ・光も動かさない。0.06 秒で止まり、4.5 でコトッと傾き始める', () => {
    const base = M.capsule(T.feint + 0.06, 6, 1);
    range(T.feint + 0.06, T.tilt - 0.0001, 0.01).forEach((t) => {
        const o = M.capsule(t, 6, 1);
        ['x', 'y', 'rx', 'ry', 'rz', 'sx', 'sy', 'hh'].forEach((k) => assert.equal(o[k], base[k], k + ' @' + t));
        assert.equal(M.stillAt(t), 1, 'still @' + t);
    });
    assert.equal(M.stillAt(T.feint - 0.05), 0); assert.equal(M.stillAt(T.tilt + 0.1), 0);
    const cam = range(T.feint + 0.01, T.tilt, 0.05).map(M.camK);
    assert.equal(Math.max(...cam) - Math.min(...cam), 0, 'カメラも止まる');
});

test('f) 溜め: コトッと1回だけ小さく傾く → ぐっとふくらむ（縦にのびる。入りに少しつぶれる）→ 開封の瞬間に姿勢が飛ばず、0.14 秒でふくらみから戻る', () => {
    const tilt = range(T.tilt, T.swell, 0.004).map(M.tiltAt);
    assert.ok(Math.max(...tilt) > 0.08 && Math.max(...tilt) < 0.2, '小さく傾く: ' + Math.max(...tilt));
    assert.ok(tilt.every((v) => v >= -1e-9) && Math.abs(M.tiltAt(T.swell)) < 1e-6, '1回だけ傾いて戻る（反対側へは振れない）');
    assert.ok(M.swellAt(T.swell + 0.09) < 0, '入りに少しつぶれる（力ため）');
    const sw = M.capsule(T.open - 0.001, 6, 1);
    assert.ok(sw.sy > 1.12 && sw.sx < 0.97, `縦にのびる: sx=${sw.sx} sy=${sw.sy}`);
    const after = M.capsule(T.open + 0.001, 6, 1);
    ['sx', 'sy', 'y', 'rz'].forEach((k) => assert.ok(Math.abs(after[k] - sw[k]) < 0.01, '開封の瞬間に飛ばない: ' + k));
    assert.ok(Math.abs(M.capsule(T.open + 0.2, 6, 1).sy - 1) < 1e-3 && M.capsule(T.open + 0.2, 6, 1).y === 0, '0.14 秒で戻る');
    // 底は床につけたまま（ふくらんでも、つぶれても）
    [T.land + 0.035, T.swell + 0.09, T.open - 0.001].forEach((t) => { const o = M.capsule(t, 6, 1); assert.ok(Math.abs(o.y - o.sy * 1 + 1 - o.hh) < 1e-9, '底の高さ @' + t); });
});

test('g) カメラ: 揺れの段ごとに少しずつ寄る。0.84 より近づかない（細い画面で玉が切れない）。玉は常に見えている範囲に収まる（幅・高さ）', () => {
    const k = (t) => M.camK(t);
    [[T.shake, T.shake2], [T.shake2, T.shake3], [T.shake3, T.feint]].forEach(([a, b]) => assert.ok(k(b) < k(a) - 0.02, `寄る ${a}→${b}`));
    range(0, 7, 0.01).forEach((t) => assert.ok(k(t) >= 0.84 - 1e-9 && k(t) <= 1 + 1e-9, 'camK @' + t + '=' + k(t)));
    assert.equal(k(0), 1); assert.equal(k(7), 1);
    // 細い画面は幅（NEED_W = 2.8）、横長は高さ（NEED_H = 3.5）で距離が決まる。玉の外形（半径1・横ずれ・ふくらみ・バウンドの高さ）がその内側に収まる
    range(T.land, T.open, 0.004).forEach((t) => { // 落ちてくる途中（画面の上から）は見えなくてよい。着地から先が画面に収まる
        const o = M.capsule(t, 6, 1), kc = k(t);
        assert.ok(o.sx + Math.abs(o.x) + 0.05 <= 1.4 * kc + 1e-9 || t < T.shake, `幅 @${t}: ${o.sx + Math.abs(o.x)} <= ${1.4 * kc}`);
        const top = o.y + o.sy, bottom = o.y - o.sy; // 中心 y と半径（縦 sy）
        assert.ok(top <= -0.12 + 1.75 * kc + 0.02 && bottom >= -0.12 - 1.75 * kc, `高さ @${t}: ${bottom}〜${top}`);
    });
});

test('h) 奥の小さな玉: 5〜8個。上下2色の簡単な球で、あなたの色のほかに数色。第1幕でころころ転がり、1.0 秒から静かに沈んで 2.0 秒までに全部消える。細い画面でもはみ出さない', () => {
    assert.ok(CR.N >= 5 && CR.N <= 8, 'N=' + CR.N);
    const W = makePopWorld({});
    const cols = [];
    W.sb.THREE.InstancedMesh.prototype.setColorAt = function (i, c) { (this.cols = this.cols || []).push(c.h); cols.push(c.h); };
    const crowd = CR.build(W.sb.THREE, null, '#ff4558', W.sb.StagePopMedal.mixHex);
    assert.equal(crowd.group.children.length, 2, '上下2つの InstancedMesh（ジオメトリは共用）');
    assert.equal(crowd.group.children[0].count, CR.N);
    assert.equal(crowd.group.children[0].cols[0], '#ff4558', 'あなたの色');
    assert.ok(new Set(crowd.group.children[0].cols).size >= 5, '数色混ぜる');
    for (const half of [1.4, 1.9]) {
        const view = { half, dist: 8 };
        for (let i = 0; i < CR.N; i++) {
            let moved = 0, prev = null;
            range(0, 1.0, 0.02).forEach((t) => {
                const p = CR.pose(i, t, view);
                assert.ok((Math.abs(p.x) + p.s) * view.dist / (view.dist + 3) <= half + 1e-9, `横にはみ出さない i=${i} t=${t}`);
                assert.ok(p.s > 0 && p.z < -2, '第1幕は見えていて、玉より奥');
                if (prev !== null) moved += Math.abs(p.x - prev);
                prev = p.x;
            });
            assert.ok(moved > 0.15, '転がって揺れる: ' + moved);
            let last = Infinity;
            range(CR.SINK_FROM, 2.0, 0.02).forEach((t) => { const p = CR.pose(i, t, view); assert.ok(p.s <= last + 1e-9, '沈みながら小さくなる'); last = p.s; });
            assert.equal(CR.pose(i, 2.0, view).s, 0, '2.0 秒までに消える');
            assert.ok(CR.pose(i, 0.99, view).s > 0.9 * CR.pose(i, 0, view).s, '1.0 秒までは沈まない');
        }
    }
    crowd.update(0.5, { half: 1.5, dist: 8 }); assert.equal(crowd.group.visible, true);
    crowd.update(2.0, { half: 1.5, dist: 8 }); assert.equal(crowd.group.visible, false, '消えたら描かない');
});

test('i) 暗さ・スポットライト: 最初は少し暗く、ガチャン（0.7 秒）で明るくなってスポットライトがつく。玉が弾み終わるころに暗さは 0', () => {
    assert.equal(M.dimAt(0), 1); assert.ok(M.dimAt(T.gachan - 0.1) === 1);
    assert.ok(M.dimAt(T.gachan + 0.001) < 0.4 && M.dimAt(T.gachan + 0.001) > 0.2);
    assert.equal(M.dimAt(1.9), 0); assert.equal(M.dimAt(5), 0);
    assert.equal(M.spotAt(T.gachan - 0.1), 0); assert.ok(M.spotAt(T.gachan + 0.001) > 0.9);
    assert.equal(M.spotAt(T.shake + 0.3), 0, '揺れが始まるころには消える');
});

test('j) 場面: 第1幕は奥の玉と暗い膜があり玉は見えない。落ちたあと奥の玉は消え、暗い膜も 0。開封の前に表の面は描かれない。通しで流して全部 dispose（共用の部品を二重に dispose しない）', async () => {
    const W = record(makePopWorld({}));
    const s = start(W);
    await until(W, () => W.c.render >= 3, true);
    const cap = capRoot(W), crowd = crowdGroup(W), dim = dimMesh(W), spot = spotSprite(W), front = cap.children[4].children[3];
    assert.ok(cap && crowd && dim && spot, '部品が場面にある');
    assert.equal(crowd.children.every((k) => k.count === 7), true);
    await until(W, () => secs(W, s) >= 0.5, true);
    assert.equal(cap.visible, false, '第1幕は玉が見えない'); assert.equal(crowd.visible, true);
    assert.ok(dim.material.opacity > 0.3 && dim.material.opacity <= 0.45, '少し暗い: ' + dim.material.opacity);
    assert.equal(spot.material.opacity, 0);
    await until(W, () => secs(W, s) >= 0.9, true);
    assert.ok(dim.material.opacity < 0.16 && spot.material.opacity > 0.3, 'ガチャンのあと明るく: ' + dim.material.opacity + ' ' + spot.material.opacity);
    const seen = [];
    while (secs(W, s) < 5.0) { await step(W, 16, true); seen.push([secs(W, s), cap.visible, crowd.visible, dim.visible, front.visible]); }
    seen.filter((q) => q[0] >= 1.1 && q[0] < 1.9).forEach((q) => assert.equal(q[1], true, '落ちている間は玉が見える'));
    seen.filter((q) => q[0] > 2.05).forEach((q) => { assert.equal(q[2], false, '奥の玉は消えている @' + q[0]); assert.equal(q[3], false, '暗い膜も消えている @' + q[0]); });
    seen.filter((q) => q[0] < T.open).forEach((q) => assert.equal(q[4], false, '開封前は表の面を描かない @' + q[0]));
    assert.equal(front.visible, true, '開封で表が出る');
    await until(W, () => s.out.done, true, 9000);
    assert.ok(s.out.ok);
    assertCleaned(W, '通し');
    assert.equal(undisposed(W), 0);
    assert.ok(W.c.tracked.every((x) => x.disposed === 1), '共用の Geometry・Material・Texture も 1 回だけ dispose される: ' + W.c.tracked.filter((x) => x.disposed !== 1).length);
    assert.equal(W.c.inst, 4);
});

test('k) 奥の玉・暗い膜・スポットライトは途中の abort でも全部 dispose される（第1幕・落下・揺れ・フェイント・開封後）', async () => {
    for (const at of [0.5, 1.5, 3.0, 4.3, 5.5]) {
        const W = record(makePopWorld({}));
        const s = start(W);
        await until(W, () => W.c.render >= 1 && secs(W, s) >= at, true);
        s.ac.abort(); await flush(); await step(W, 600, true);
        assertCleaned(W, 'abort@' + at);
        assert.equal(undisposed(W), 0, 'abort@' + at);
        assert.ok(W.c.tracked.every((x) => x.disposed === 1), 'abort@' + at + ' 二重 dispose なし');
        assert.equal(W.c.inst, 4);
    }
});

// ---------- 音（実の controller + pop.js + 3D の上で、鳴った音と時刻を記録する） ----------
async function playRecorded(frame) {
    const A = makePopApp({});
    const snd = [];
    A.sb.StageAudio.play = (n, o) => { snd.push({ n, o: o || {}, t: (A.w.t - t0) / 1000 }); return true; };
    const t0 = A.w.t;
    const o = A.run();
    if (frame) await frame(A);
    return { A, o, snd, t0 };
}

test('l) 音: ガリ、ガリ、ガチャン → 落下の3回のポン（だんだん小さく）→ 揺れ3段 → フェイントは無音 → コトッ → 上がる音 → ポンッ → ファンファーレ。うるさくしない', async () => {
    const { A, o, snd } = await playRecorded((X) => until(X, () => !!X.holdBtn(), true, 9000));
    assert.ok(o.done === false && !!A.holdBtn());
    const names = snd.map((x) => x.n);
    assert.deepEqual(names, ['crank', 'crank', 'gachan', 'pon', 'pon', 'pon', 'shake', 'picopico', 'shake', 'picopico', 'shake', 'picopico', 'koto', 'swell', 'pon', 'fanfare']);
    const at = (n, i) => snd.filter((x) => x.n === n)[i || 0].t;
    assert.ok(Math.abs(at('crank', 0) - 0) < 0.12 && Math.abs(at('crank', 1) - 0.35) < 0.12 && Math.abs(at('gachan') - 0.7) < 0.12, 'ガリ・ガリ・ガチャン');
    const vols = snd.filter((x) => x.n === 'pon').slice(0, 3).map((x) => x.o.vol === undefined ? 1 : x.o.vol);
    assert.ok(vols[0] > vols[1] && vols[1] > vols[2], '弾むたびに小さく: ' + vols);
    assert.equal(snd.filter((x) => x.t > T.feint + 0.05 && x.t < T.tilt - 0.05).length, 0, 'フェイントの間は無音');
    assert.ok(snd.filter((x) => x.t >= T.feint - 0.001 && x.t < T.tilt - 0.001).length === 0);
    assert.ok(at('koto') >= T.tilt - 0.05 && at('swell') >= T.swell - 0.05 && at('swell') < T.open, 'コトッ → 上がる音は開封の前');
    assert.ok(Math.abs(at('pon', 3) - T.open) < 0.12 && at('fanfare') > at('pon', 3) && at('fanfare') - T.open < 0.4, '開封のポン → ファンファーレ');
    assert.ok(snd.filter((x) => x.t < T.open - 0.01 && x.n === 'fanfare').length === 0, 'ファンファーレは開封より前に鳴らない');
    A.app.skip(); await until(A, () => o.done, true, 1000);
});

test('m) 音: フレームが一気に飛んでも、見せ場（ガチャン・開封のポン・ファンファーレ）は必ず鳴る。ほかは最新の1つだけ（二重に鳴らさない）', async () => {
    const { A, o, snd } = await playRecorded(async (X) => { await until(X, () => X.c.render === 1, false); X.w.t += 5200; await step(X, 0, true); });
    assert.deepEqual(snd.map((x) => x.n), ['crank', 'gachan', 'pon', 'fanfare'], '飛ばしても見せ場だけは鳴る');
    A.app.skip(); await until(A, () => o.done, true, 1000);
    const B = await playRecorded(async (X) => { await until(X, () => X.c.render === 1, false); X.w.t += 3000; await step(X, 0, true); });
    assert.deepEqual(B.snd.map((x) => x.n), ['crank', 'gachan', 'shake', 'picopico'], '3.0 秒まで飛ぶと、ガチャン + 最新（揺れの1段目）だけ');
    B.A.app.skip(); await until(B.A, () => B.o.done, true, 1000);
});

// ---------- CSS 版 ----------
test('n) CSS 版: 同じ流れの簡易版（落ちる → 3段の揺れ → 止まる → コトッ → ふくらむ → 開く）。景品（結果）は開封まで aria-hidden で、開いたあとに初めて外れる', async () => {
    const C = makeCssWorld();
    const log = [], hid = [];
    const origEl = C.E.el;
    C.E.el = (tag, cls, text) => {
        const e = origEl(tag, cls, text);
        if (cls === 'pp-wrap') {
            const add = e.classList.add;
            e.classList.add = (...k) => { k.forEach((x) => { log.push(x); hid.push([x, e.children[1] && e.children[1].attrs['aria-hidden']]); }); add(...k); };
        }
        return e;
    };
    let begun = 0;
    const ctx = C.mkCtx(new AbortController().signal, () => { begun++; });
    const done = new Promise((r) => C.sb.StageThemes.get('pop').play(ctx).then(r, r));
    for (let i = 0; i < 300 && !begun; i++) await new Promise((r) => setTimeout(r, 2));
    await flush();
    assert.equal(begun, 1);
    assert.deepEqual(log.filter((x) => /^is-/.test(x)), ['is-drop', 'is-shake1', 'is-shake2', 'is-shake3', 'is-feint', 'is-tilt', 'is-swell', 'is-open', 'is-prize', 'is-hold']);
    hid.filter(([k]) => /^is-/.test(k)).forEach(([k, v]) => { if (!['is-prize', 'is-hold'].includes(k)) assert.equal(v, 'true', '開封まで aria-hidden: ' + k); });
    const wrap = ctx.stageEl.children[0], prize = wrap.children[1];
    assert.equal(prize.attrs['aria-hidden'], undefined, '開いたあとは外れる');
    const nm = ctx.calls.filter((x) => !/^burst/.test(x));
    assert.ok(ctx.calls.indexOf('burst:star') > ctx.calls.indexOf('swell'), '紙吹雪は開封のあと');
    assert.ok(!ctx.calls.slice(0, ctx.calls.indexOf('swell')).some((x) => /fanfare|burst/.test(x)), '開封の前に景品の音・紙吹雪は出ない');
    assert.equal(nm.indexOf('koto') < nm.indexOf('swell'), true);
    assert.equal(wrap.children[0].children[0].children.length, 3, '玉 = 上半分・下半分・合わせ目の光');
    assert.match(wrap.style.props['--light'], /^#[0-9a-f]{6}$/, '光の色は玉の色に寄せた色');
    await C.fire('click', { target: { closest: () => null } }); // 猶予の前なので進まない
    C.sb.performance.now = () => 1e9; await C.fire('click', { target: { closest: () => null } });
    await done;
});

test('o) CSS 版: 残り時間が少ないとき（時間を縮める）も、同じ順番で流れる。--pp-k で動きも速くなり、景品はやはり開封のあと', async () => {
    const C = makeCssWorld();
    const log = [];
    const origEl = C.E.el;
    C.E.el = (tag, cls, text) => { const e = origEl(tag, cls, text); if (cls === 'pp-wrap') { const add = e.classList.add; e.classList.add = (...k) => { log.push(...k); add(...k); }; } return e; };
    const ac = new AbortController();
    let begun = 0;
    const ctx = C.mkCtx(ac.signal, () => { begun++; });
    const p = FB.playCss(ctx, 3500);
    for (let i = 0; i < 300 && !begun; i++) await new Promise((r) => setTimeout(r, 2));
    assert.equal(begun, 1);
    assert.deepEqual(log.filter((x) => /^is-/.test(x)).slice(0, 9), ['is-drop', 'is-shake1', 'is-shake2', 'is-shake3', 'is-feint', 'is-tilt', 'is-swell', 'is-open', 'is-prize']);
    const k = Number(ctx.stageEl.children[0].style.props['--pp-k']);
    assert.ok(k > 0.4 && k < 0.6, 'k=' + k);
    ac.abort(); await p.catch(() => {});
});

// ---------- 静的な検査 ----------
test('p) 静的: 新しいファイルは 500 行以内・innerHTML や外部通信なし。THREE は読み込み時に触らない。加算合成・ワイヤーフレーム・リングは使わない。ポップの音は pop の区画にある', () => {
    ['js/stage/themes/pop-3d-motion.js', 'js/stage/themes/pop-3d-crowd.js', 'js/stage/themes/pop-3d.js', 'js/stage/themes/pop.js', 'tests/stage-pop-acts.test.js'].forEach((f) => {
        const s = read(f);
        assert.ok(s.split('\n').length <= 500, f + ' は 500 行以内');
        if (/^js\//.test(f)) assert.equal(/innerHTML|fetch\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\//.test(s), false, f + ' に innerHTML や外部通信がある');
        if (/^js\//.test(f)) assert.equal(/AdditiveBlending|wireframe|RingGeometry/.test(s), false, f + ' に加算合成・ワイヤーフレーム・リングがある');
    });
    ['js/stage/themes/pop-3d-motion.js', 'js/stage/themes/pop-3d-crowd.js'].forEach((f) => {
        const w = { console }; w.globalThis = w; require('vm').createContext(w);
        require('vm').runInContext(read(f), w); // THREE も DOM も無くても読み込める
    });
    const snd = read('js/stage/stage-sounds.js');
    const a = snd.indexOf('// ---- pop:'), b = snd.indexOf('// ---- chrono:');
    assert.ok(a > 0 && b > a);
    const sect = snd.slice(a, b);
    ['shake', 'pon', 'picopico', 'fanfare', 'crank', 'gachan', 'koto', 'swell'].forEach((n) => assert.ok(sect.includes("def('" + n + "'"), n + ' は pop の区画'));
});

// ---------- フェイントの静けさ（音の長さ・場面の止まり） ----------
const vm = require('vm');
const vec = (o) => [o.x, o.y, o.z].map((n) => Math.round(n * 1e6) / 1e6);

test('q) 音のレシピの長さ: 揺れ（shake・picopico）は次の段・フェイント（4.0）までに鳴り終わり、コトッ（koto）は 4.5 から、上がる音（swell）は 4.7 から開封（4.95）までに収まる。フェイントの 4.0〜4.5 に鳴っている音は無い', async () => {
    const rec = {};
    const sb = { console, StageAudio: { defineSound(n, f) { rec[n] = f; } } }; sb.globalThis = sb;
    vm.createContext(sb); vm.runInContext(read('js/stage/stage-sounds.js'), sb);
    const end = (n, o) => { const e = []; rec[n]({ tone: (x) => e.push((x.at || 0) + (x.dur || 0.3)), noise: (x) => e.push((x.at || 0) + (x.dur || 0.1)), now: () => 0 }, o || {}); return Math.max(...e); };
    const { A, o, snd } = await playRecorded((X) => until(X, () => !!X.holdBtn(), true, 9000)); // 実際に鳴る音（回数つき）を拾う
    const pl = (n) => snd.filter((x) => x.n === n);
    const starts = [T.shake, T.shake2, T.shake3], limits = [T.shake2, T.shake3, T.feint];
    assert.equal(pl('shake').length, 3); assert.equal(pl('picopico').length, 3);
    ['shake', 'picopico'].forEach((n) => pl(n).forEach((x, i) => assert.ok(starts[i] + end(n, x.o) <= limits[i] + 1e-9, `${n} ${i + 1} 段目が ${(starts[i] + end(n, x.o)).toFixed(3)} 秒まで鳴る（${limits[i]} まで）`)));
    assert.ok(starts[2] + end('shake', pl('shake')[2].o) <= T.feint && starts[2] + end('picopico', pl('picopico')[2].o) <= T.feint, '最後の揺れもフェイントの前に終わる');
    assert.ok(T.tilt + end('koto') <= T.swell + 1e-9, 'koto は上がる音の前に終わる ' + (T.tilt + end('koto')));
    assert.ok(T.swell + end('swell') <= T.open + 1e-9, 'swell は開封（4.95）までに収まる ' + (T.swell + end('swell')));
    A.app.skip(); await until(A, () => o.done, true, 1000);
});

test('r) フェイント（4.06〜4.49）の場面は止まっている: カメラ・動くライト・玉（cap.root）の位置も向きも大きさも、描くたびに同じ。直前は動き、コトッのあとは動く', async () => {
    const W = makePopWorld({});
    const s = start(W);
    await until(W, () => W.c.render >= 3, true);
    const cap = capRoot(W);
    const snap = () => {
        const lights = W.c.scene.children.filter((k) => k.intensity !== undefined);
        return JSON.stringify({ c: vec(W.c.cam.position), l: lights.map((k) => vec(k.position)), // 位置だけ（合わせ目の光の強さは 4.12 まで小さくなる最中。test d で見る）
 p: [cap.position, cap.rotation, cap.scale].map(vec) });
    };
    await until(W, () => secs(W, s) >= 3.85, true); const before = snap();
    await until(W, () => secs(W, s) >= 4.06, true); const a = snap();
    assert.notEqual(before, a, '直前は動いている');
    let n = 0;
    while (secs(W, s) < 4.49) { await step(W, 16, true); assert.equal(snap(), a, 'フレーム ' + (++n) + ' @' + secs(W, s).toFixed(3)); }
    assert.ok(n >= 20, 'フレーム数 ' + n);
    await until(W, () => secs(W, s) >= 4.8, true);
    assert.notEqual(snap(), a, 'コトッ・ふくらみで動き出す');
    s.ac.abort(); await flush(); await step(W, 50, true);
});
