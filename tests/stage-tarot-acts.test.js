/**
 * 星灯りタロット: 約7秒の3幕の中身のテスト（外部接続なし）。
 * 第1幕 切る（裏向きの5枚が扇形に浮かび、ゆっくり入れ替わる）→ 選ぶ（1枚が前へ・4枚は沈んで消える）→ 第2幕 満ちる（金粉が渦を巻き、裏の模様が下から灯る）→
 * 溜め（4.6〜4.95。すべて静止・無音）→ 第3幕 めくる（表が初めて見える）→ 余韻 → 待機。
 * 計算は THREE 無しの純粋な関数（tarot-3d-motion.js）を直接、場面は tests/helpers/tarot-world.js の偽の世界で、CSS 版は偽の ctx で見る。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { makeWorld, makeApp, step, start, assertCleaned, flush, read } = require('./helpers/tarot-world');

const loadIn = (files, extra) => { const sb = Object.assign({ console }, extra || {}); sb.globalThis = sb; vm.createContext(sb); files.forEach((f) => vm.runInContext(read(f), sb, { filename: f })); return sb; };
const M = loadIn(['js/stage/themes/tarot-3d-motion.js']).StageTarotMotion;
const T = M.T;
const round = (o) => JSON.stringify(o, (k, v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v));

test('a) 時刻表: 順番どおり・溜めは 0.3〜0.4 秒・めくるのは溜めのあと・待機は 7.0 秒・DURATION は 7000', () => {
    const seq = ['pick', 'gather', 'hush', 'flip', 'burst', 'linger', 'shimmer', 'hold'];
    for (let i = 1; i < seq.length; i++) assert.ok(T[seq[i]] > T[seq[i - 1]], seq[i]);
    assert.equal(M.DURATION, 7000);
    assert.equal(T.hold, 7.0);
    assert.ok(T.flip - T.hush >= 0.3 && T.flip - T.hush <= 0.4, '溜め ' + (T.flip - T.hush));
    assert.equal(T.flip, 4.95);
    assert.ok(Math.abs(T.pick - 2.2) <= 0.2 && Math.abs(T.gather - 3.0) <= 0.2 && Math.abs(T.hush - 4.6) <= 0.2 && Math.abs(T.linger - 6.0) <= 0.2);
});

test('b) 溜め（4.6〜4.95）: 主役・カメラ・金粉の時計・渦・光の帯・金の縁・震えが全部止まる。直前は動き、めくり始めると動き出す', () => {
    const snap = (t) => round([M.mainPose(t, 0.6), M.camPose(t, 1.3), M.clockOf(t), M.swirl(t), M.pull(t), M.sweep(t), M.tremor(t), M.edge(t), M.still(t)]);
    const a = snap(T.hush);
    for (let t = T.hush; t < T.flip; t += 0.005) assert.equal(snap(t), a, 't=' + t.toFixed(3));
    assert.equal(M.tremor(T.hush), 0);
    assert.equal(M.tremor(T.hush - 0.01) > 0, true, '震えは直前まで続き、溜めで即座に止まる');
    assert.notEqual(snap(4.3), snap(4.5), '直前は動いている');
    assert.notEqual(snap(T.flip + 0.1), a, 'めくり始めると動く');
    assert.equal(M.still(T.hush), 1); assert.equal(M.still(T.flip), 1); assert.equal(M.still(2.0), 0); assert.equal(M.still(T.flip + 0.3), 0);
});

test('c) 表は溜めのあとまで向かない: めくる（4.95）より前は主役の向き ry が ±0.25 以内（裏面が正面）。めくったあと表（π）で止まる', () => {
    for (let t = 0; t < T.flip; t += 0.01) { const p = M.mainPose(t, 0.6); assert.ok(Math.abs(p.ry) < 0.25 && Math.abs(p.rx) < 0.3, `t=${t.toFixed(2)} ry=${p.ry}`); }
    for (let t = T.flip + 0.05; t < 5.3; t += 0.01) assert.ok(M.mainPose(t, 0.6).ry > -0.1, '回り始めたら表へ向かって回る');
    for (let t = T.linger; t <= 7.5; t += 0.02) assert.ok(Math.abs(M.mainPose(t, 0.6).ry - Math.PI) < 0.06, 't=' + t.toFixed(2));
});

test('d) 飾りの4枚: 現れて、選ぶ瞬間（2.2）から闇へ沈み、3.0 までに完全に消えて、そのあと戻らない。5枚は別々の席', () => {
    assert.equal(JSON.stringify(M.DECOYS), '[0,1,3,4]'); assert.equal(M.MAIN, 2);
    assert.equal(M.decoyOpacity(0), 0);
    for (let t = 0.7; t <= T.pick; t += 0.05) assert.equal(M.decoyOpacity(t), 1, 't=' + t);
    let prev = 1;
    for (let t = T.pick; t <= T.pick + 0.9; t += 0.01) { const o = M.decoyOpacity(t); assert.ok(o <= prev + 1e-12, '単調に消える'); prev = o; }
    for (let t = T.gather; t <= 7.5; t += 0.05) assert.equal(M.decoyOpacity(t), 0, 't=' + t);
    M.DECOYS.forEach((id) => { assert.ok(M.decoyPose(id, 3.0, 0.6).z < M.decoyPose(id, T.pick, 0.6).z - 2, '奥へ沈む'); });
    for (const t of [0, 2.0, 2.4]) {
        const slots = [0, 1, 2, 3, 4].map((id) => M.shuffleState(id, t).s).sort((x, y) => x - y);
        if (t === 0 || t === 2.0) assert.equal(JSON.stringify(slots.map((v) => Math.round(v))), '[0,1,2,3,4]', '5枚は別々の席 t=' + t);
        else for (let i = 1; i < 5; i++) assert.ok(slots[i] - slots[i - 1] > 0.05, `重ならない t=${t}`);
    }
});

test('e) 入れ替え: ゆっくり（1秒に最大 5 席分まで）・主役は途中で別の席へ動き、1.9 秒までに真ん中へ戻る。選ぶ瞬間（2.2）には全員が席に着いている', () => {
    let maxV = 0, away = 0;
    for (let id = 0; id < 5; id++) for (let t = 0; t < T.pick; t += 0.01) maxV = Math.max(maxV, Math.abs(M.shuffleState(id, t + 0.01).s - M.shuffleState(id, t).s) / 0.01);
    for (let t = 0; t < 2; t += 0.01) away = Math.max(away, Math.abs(M.shuffleState(M.MAIN, t).s - 2));
    assert.ok(maxV <= 5, 'ゆっくり ' + maxV);
    assert.ok(away >= 1.5, '主役も動く ' + away);
    for (let t = 1.9; t <= 7; t += 0.1) { assert.ok(Math.abs(M.shuffleState(M.MAIN, t).s - 2) < 1e-9); assert.ok(Math.abs(M.shuffleState(M.MAIN, t).lift) < 1e-9); }
    for (let id = 0; id < 5; id++) assert.equal(M.shuffleState(id, T.pick).s % 1, 0, '席に着いている');
});

test('f) 扇は画面に収まる: 細い画面ほど席の間隔を狭め、引きを足す。どの幅でも5枚が切れない', () => {
    const half = (dx) => { const xo = 2 * dx, a = Math.asin(xo / 5); return xo + Math.cos(a) + 1.5 * Math.sin(a) + 0.1; };
    let prev = null;
    for (const w of [2.0, 2.56, 2.78, 3.5, 5, 8, 12]) {
        const f = M.fitFan(w);
        assert.ok(f.dx >= 0.3 - 1e-9 && f.dx <= 0.95 + 1e-9 && f.k >= 1.12 - 1e-9, `w=${w} ${JSON.stringify(f)}`);
        assert.ok(half(f.dx) <= 0.5 * 0.94 * w * f.k + 1e-9, `収まる w=${w} half=${half(f.dx)} 見える=${0.5 * w * f.k}`);
        if (prev) { assert.ok(f.dx >= prev.dx - 1e-9, '広い画面ほど扇は広い'); assert.ok(f.k <= 1.5 + 1e-9 || f.dx === 0.3, '引きは上限 1.5 まで'); }
        prev = f;
    }
    assert.ok(M.fitFan(2.56).dx < 0.5, '細い画面は狭い扇');
    assert.equal(M.fitFan(12).dx, 0.95); assert.equal(M.fitFan(12).k, 1.12);
});

test('g) 満ちる: 金粉の吸い込み・渦・光の帯・震えは2段で強まり、4.6 に最大。めくったあと（5.25）に外へ散る', () => {
    assert.equal(M.pull(T.gather - 0.01), 0); assert.equal(M.pull(T.hush), 1);
    let prev = 0;
    for (let t = T.gather; t <= T.hush; t += 0.01) { const v = M.pull(t); assert.ok(v >= prev - 1e-12, '単調に強まる'); prev = v; }
    assert.ok(Math.abs(M.pull(3.8) - 0.4) < 0.05, '1段目で 4 割 ' + M.pull(3.8));
    assert.ok(M.pull(4.2) > 0.6 && M.pull(4.2) < 0.95);
    assert.ok(Math.abs(M.sweep(3.9) - 0.5) < 0.02 && M.sweep(T.gather) === 0 && M.sweep(T.hush) === 1, '裏の模様は下から 2 段で灯り切る');
    assert.ok(M.swirl(T.hush) - M.swirl(4.0) > (M.swirl(3.4) - M.swirl(3.0)) * 1.5, '渦は速くなる');
    assert.ok(M.swirl(T.hush) > 2.5, '渦を巻く（半周ほど）' + M.swirl(T.hush));
    assert.ok(M.tremor(4.5) > 2 * M.tremor(3.1) && M.tremor(3.1) > 0 && M.tremor(2.9) === 0, '震えが少しずつ強まる');
    assert.ok(M.pull(T.burst + 0.6) < 0, '外へ散る'); assert.ok(M.pull(T.burst) === 1);
    assert.equal(M.edge(2.2) < 0.01, true); assert.ok(M.edge(2.9) > 0.3 && M.edge(T.hush) === 1 && M.edge(T.flip + 0.5) === 0, '金の縁は選ぶ瞬間から灯り、めくる瞬間から消える');
    const s = M.swirl;
    assert.ok(s(T.hush) === s(T.flip - 0.001) && s(T.flip + 0.5) > s(T.flip), '渦は溜めで止まり、めくったあとゆるやかに続く');
});

test('h) カメラ: 引いた所から横へ流れ、選ぶ瞬間に寄り、満ちるあいだ寄り続け、溜めで静止。待機の距離で落ち着く', () => {
    const c0 = M.camPose(0, 1.4), cP = M.camPose(T.pick, 1.4), cG = M.camPose(T.gather, 1.4), cH = M.camPose(T.hush, 1.4);
    assert.ok(c0.k >= 1.12 && Math.abs(cP.x - c0.x) > 0.5, '横へ流れる');
    assert.ok(cP.k > cG.k && cG.k > cH.k, '寄っていく: ' + [cP.k, cG.k, cH.k]);
    assert.ok(Math.abs(M.camPose(7.0, 1.4).k - 1.0) < 1e-9 && M.camPose(9, 1.4).k === 1);
    assert.ok(M.camPose(7.0, 1.4).k >= 0.94, '待機で姿勢が飛ばない');
});

test('i) 姿勢はなめらか: 1フレーム（16ms）ごとの姿勢の変化が大きく飛ばない（0〜7.5 秒、待機へ入る 7.0 秒のまたぎも含む）', () => {
    const lim = { x: 0.1, y: 0.1, z: 0.15, rx: 0.1, ry: 0.5, rz: 0.1, sc: 0.01 };
    for (const dx of [0.35, 0.95]) {
        let prev = M.mainPose(0, dx);
        for (let t = 0.016; t <= 7.5; t += 0.016) {
            const p = M.mainPose(t, dx);
            Object.keys(lim).forEach((k) => assert.ok(Math.abs(p[k] - prev[k]) <= lim[k], `dx=${dx} t=${t.toFixed(3)} ${k} ${prev[k]} → ${p[k]}`));
            prev = p;
        }
    }
    let prevC = M.camPose(0, 1.4);
    for (let t = 0.016; t <= 7.5; t += 0.016) { const c = M.camPose(t, 1.4); ['k', 'x', 'y'].forEach((k) => assert.ok(Math.abs(c[k] - prevC[k]) < 0.05, `cam ${k} t=${t}`)); prevC = c; }
});

// ---------- 場面（偽の THREE）----------
const runTo = async (W, s, sec) => { while ((W.w.t - s.t0) / 1000 < sec) await step(W, 16, true); };
const parts = (W) => { const pivot = W.c.groups[0], deck = W.c.groups[1]; return { pivot, deck, card: pivot.children[0], front: pivot.children[0].material[5], sc: W.c.scene, cam: W.c.cam }; };
const vec = (o) => [o.x, o.y, o.z].map((n) => Math.round(n * 1e6) / 1e6);

test('j) 表は溜めのあとまで描かれない: めくる（4.95）より前は表の材質が非表示。飾りの4枚は裏面だけで、表の材質も文字の絵も持たず、主役とジオメトリを共用する', async () => {
    const W = makeWorld({});
    const s = start(W);
    await runTo(W, s, 0.5);
    const P = parts(W);
    assert.equal(P.deck.children.length, 4, '飾りは4枚');
    P.deck.children.forEach((m) => {
        assert.equal(m.material.length, 6);
        assert.ok(!m.material.includes(P.front), '主役の表の材質を使わない');
        const maps = m.material.map((x) => x.map).filter(Boolean);
        assert.equal(maps.length, 1, '絵を持つのは裏面だけ');
        assert.equal(m.material[5].map, undefined, '奥（-Z）の面は表面ではなく金の小口');
        assert.equal(m.geometry, P.card.geometry, 'ジオメトリは共用');
    });
    for (const sec of [1.0, 2.0, 3.0, 4.0, 4.58, 4.7, 4.9]) { await runTo(W, s, sec); assert.equal(P.front.visible, false, '表は見えない t=' + sec); }
    await runTo(W, s, T.flip + 0.1);
    assert.equal(P.front.visible, true, 'めくり始めたら表が見える');
    s.ac.abort(); await flush(); await step(W, 50, false);
});

test('k) 飾りの4枚: 溜めまでは見えていて、選ぶ以降（3.0 から）は全部見えない。濃さも 0', async () => {
    const W = makeWorld({});
    const s = start(W);
    await runTo(W, s, 2.0);
    const P = parts(W);
    assert.ok(P.deck.children.every((m) => m.visible), '扇のあいだは4枚とも見える');
    assert.equal(P.deck.children[0].material[4].opacity, 1);
    await runTo(W, s, 2.5);
    assert.ok(P.deck.children.some((m) => m.visible) && P.deck.children[0].material[4].opacity < 1, '沈んでいる途中');
    for (const sec of [3.1, 4.0, 5.0, 6.0]) { await runTo(W, s, sec); assert.ok(P.deck.children.every((m) => !m.visible), '見えない t=' + sec); assert.equal(P.deck.children[0].material[4].opacity, 0); }
    s.ac.abort(); await flush(); await step(W, 50, false);
});

test('l) 溜め（4.6〜4.95）の場面は止まっている: 主役・カメラ・光・金粉の位置も色も、描くたびに同じ。めくり始めると動く', async () => {
    const W = makeWorld({});
    const s = start(W);
    const snap = () => {
        const P = parts(W), lights = P.sc.children.filter((k) => k.intensity !== undefined);
        const pts = P.sc.children.filter((k) => k.visible && k.geometry && k.geometry.attributes && k.geometry.attributes.position && k.geometry.attributes.position.array.length > 30);
        return JSON.stringify({
            p: [P.pivot.position, P.pivot.rotation, P.pivot.scale].map(vec), c: vec(P.cam.position), l: lights.map((k) => [k.intensity].concat(vec(k.position))),
            d: pts.map((k) => Array.from(k.geometry.attributes.position.array).concat(Array.from(k.geometry.attributes.color.array)).map((n) => Math.round(n * 1e5) / 1e5)), sz: pts.map((k) => k.material.size)
        });
    };
    await runTo(W, s, 4.3); const before = snap();
    await runTo(W, s, 4.66); const a = snap();
    assert.notEqual(before, a, '直前は動いている');
    let n = 0;
    while ((W.w.t - s.t0) / 1000 < 4.93) { await step(W, 16, true); assert.equal(snap(), a, 'フレーム ' + (++n)); }
    assert.ok(n >= 10);
    await runTo(W, s, 5.3);
    assert.notEqual(snap(), a, 'めくり始めると動く');
    s.ac.abort(); await flush(); await step(W, 50, false);
});

test('m) 5枚が細い画面でも切れない: 320・360・390 幅（演出エリア幅＝画面幅）ほか全部で、0〜7.5 秒の全フレーム、見えているカードの8つの角（3D 回転 rx/ry/rz と奥行き・拡大を含む）が画面の内側（主役は縁から 3%・飾りは 1% 以内に入れない）', async () => {
    const tanH = Math.tan(19 * Math.PI / 180);
    const rot = (r, v) => { // three の Euler 'XYZ' と同じ: z → y → x の順に回す
        let [x, y, z] = v, c = Math.cos(r.z), s = Math.sin(r.z); [x, y] = [x * c - y * s, x * s + y * c];
        c = Math.cos(r.y); s = Math.sin(r.y); [x, z] = [x * c + z * s, -x * s + z * c];
        c = Math.cos(r.x); s = Math.sin(r.x); [y, z] = [y * c - z * s, y * s + z * c];
        return [x, y, z];
    };
    let worst = 0;
    for (const [ws, hs, vw] of [[320, 568, 320], [360, 640, 360], [390, 844, 390], [300, 450, 320], [350, 600, 390], [360, 520, 360], [440, 600, 1280]]) {
        const W = makeWorld({});
        W.stageEl.getBoundingClientRect = () => ({ width: ws, height: hs });
        W.stageEl.clientWidth = ws; W.stageEl.clientHeight = hs;
        W.sb.document.documentElement.clientWidth = vw; W.sb.innerWidth = vw;
        const s = start(W, { onHold: () => {} }); // 待機へ続けて 7.5 秒まで見る
        let seen = 0, wc = 0;
        while ((W.w.t - s.t0) / 1000 < 7.5) {
            await step(W, 16, true);
            const t = (W.w.t - s.t0) / 1000;
            if (!W.c.cam || !W.c.groups || W.c.groups.length < 2) continue; // まだ準備中
            const P = parts(W);
            const C = P.cam.position, asp = P.cam.aspect;
            const f = [-C.x, -C.y, -C.z], fl = Math.hypot(...f), fw = f.map((v) => v / fl);                 // 前
            const r0 = [-fw[2], 0, fw[0]], rl = Math.hypot(...r0), r = r0.map((v) => v / rl);               // 右 = 前 x 上(0,1,0)
            const u = [r[1] * fw[2] - r[2] * fw[1], r[2] * fw[0] - r[0] * fw[2], r[0] * fw[1] - r[1] * fw[0]];
            const cards = [P.pivot].concat(P.deck.children).filter((k) => k.visible !== false && (k === P.pivot || k.material[4].opacity > 0.02));
            if (t > 0.6 && t < 2.1) assert.equal(cards.length, 5);
            cards.forEach((k) => {
                const sc = k.scale.x || 1;
                for (const lx of [-1, 1]) for (const ly of [-1.5, 1.5]) for (const lz of [-0.0225, 0.0225]) {
                    const q = rot(k.rotation, [lx * sc, ly * sc, lz * sc]);
                    const v = [k.position.x + q[0] - C.x, k.position.y + q[1] - C.y, k.position.z + q[2] - C.z];
                    const zc = v[0] * fw[0] + v[1] * fw[1] + v[2] * fw[2];
                    const nx = (v[0] * r[0] + v[1] * r[1] + v[2] * r[2]) / zc / (tanH * asp), ny = (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / zc / tanH;
                    const m = Math.max(Math.abs(nx), Math.abs(ny)); wc = Math.max(wc, m);
                    assert.ok(m <= (k === P.pivot ? 0.97 : 0.99), `${ws}x${hs}/${vw} t=${t.toFixed(2)} 角が縁に近すぎる/外: ${nx.toFixed(3)},${ny.toFixed(3)}`);
                }
            });
            seen++;
        }
        assert.ok(seen > 400, '全フレームを見ている ' + seen);
        worst = Math.max(worst, wc);
        s.ac.abort(); await flush(); await step(W, 50, false);
    }
    assert.ok(worst > 0.8, 'テストが働いている（最大 ' + worst.toFixed(3) + '）');
});

test('n) 後始末: 飾りの4枚・光の板・金粉まで含め、作った Geometry・Material・Texture は全部ちょうど1回だけ dispose される（共用の物も二重にしない）。通しでも途中の abort でも', async () => {
    const trackWorld = (W) => {
        const TH = W.sb.THREE, all = [];
        const track = (Base) => class extends Base { constructor(...a) { super(...a); all.push(this); } dispose() { this.n = (this.n || 0) + 1; super.dispose(); } };
        ['BoxGeometry', 'PlaneGeometry', 'SphereGeometry', 'BufferGeometry', 'MeshStandardMaterial', 'MeshBasicMaterial', 'PointsMaterial', 'SpriteMaterial'].forEach((k) => { TH[k] = track(TH[k]); });
        TH.Texture = TH.CanvasTexture = track(TH.Texture);
        return all;
    };
    for (const abortAt of [null, 0.4, 2.5, 4.8, 5.5]) {
        const W = makeWorld({});
        const all = trackWorld(W);
        const s = start(W);
        if (abortAt === null) { await runTo(W, s, 7.2); await step(W, 100, true); assert.ok(s.out.ok, '通し'); } else { await runTo(W, s, abortAt); s.ac.abort(); await flush(); await step(W, 600, true); }
        assertCleaned(W, 'abort=' + abortAt);
        const bad = all.filter((o) => o.n !== 1);
        assert.equal(bad.length, 0, `abort=${abortAt}: dispose が1回でない物 ${bad.length} / ${all.length} 個（n=${bad.slice(0, 4).map((o) => o.n)}）`);
        if (abortAt !== 0.4) assert.ok(all.length > 20, '部品が作られている: ' + all.length);
    }
});

test('o) 待機に入る瞬間（7.0 秒）に姿勢が飛ばない。待機に入っても、描画後の姿勢は表（π）のまま', async () => {
    const W = makeWorld({});
    let begun = 0;
    const s = start(W, { onHold: () => { begun++; } });
    await runTo(W, s, 6.9);
    const P = parts(W), poses = [];
    for (let n = 0; !begun && n < 200; n++) { await step(W, 16, true); poses.push([P.pivot.position.x, P.pivot.position.y, P.pivot.position.z, P.pivot.rotation.x, P.pivot.rotation.y, P.pivot.rotation.z, P.cam.position.x, P.cam.position.y, P.cam.position.z]); }
    for (let i = 0; i < 20; i++) { await step(W, 16, true); poses.push([P.pivot.position.x, P.pivot.position.y, P.pivot.position.z, P.pivot.rotation.x, P.pivot.rotation.y, P.pivot.rotation.z, P.cam.position.x, P.cam.position.y, P.cam.position.z]); }
    for (let i = 1; i < poses.length; i++) poses[i].forEach((v, k) => assert.ok(Math.abs(v - poses[i - 1][k]) < 0.05, `フレーム ${i} 要素 ${k}: ${poses[i - 1][k]} → ${v}`));
    assert.ok(Math.abs(P.pivot.rotation.y - Math.PI) < 0.2);
    assert.equal(begun, 1, '待機に入った（回数の上限内で）');
    s.ac.abort(); await flush();
});

// ---------- 音と字幕（実の controller + tarot.js + 3D の上で）----------
const recordApp = (opts) => {
    const A = makeApp(opts || {});
    const plays = [], t0 = A.w.t;
    A.sb.StageAudio.play = (n, o) => { plays.push({ t: (A.w.t - t0) / 1000, n, o }); return true; };
    const caption = () => A.stageEl.children.find((k) => /tr3d-caption/.test(k.className));
    return { A, plays, t0, caption };
};
const at = (plays, n, f) => plays.filter((p) => p.n === n && (!f || f(p.o || {})));

test('p) 音: 切る（riffle）→ 選ぶ（ベル 784・2.2 秒）→ 満ちる（harprise・3.0 秒）→ 溜めは無音（4.6〜4.95）→ めくる（和音・4.95 秒）→ 余韻（ベル 1318・6.2 秒）。字幕は「あなた」が主語で、溜めで消える', async () => {
    const R = recordApp();
    const o = R.A.run();
    const caps = [];
    for (let i = 0; i < 1100 && !R.A.holdBtn(); i++) {
        await step(R.A, 8, true);
        const c = R.caption(); if (c) { const k = c.textContent + (c.classes && c.classes.has('is-hide') ? '[hide]' : ''); if (caps[caps.length - 1] !== k) caps.push(k); }
    }
    assert.ok(R.A.holdBtn(), '待機に入る');
    const P = R.plays, near = (arr, sec, tol) => arr.length >= 1 && Math.abs(arr[0].t - sec) <= (tol || 0.1);
    assert.ok(near(at(P, 'riffle'), 0, 0.15), 'riffle ' + JSON.stringify(at(P, 'riffle')));
    assert.ok(near(at(P, 'bell', (x) => x.freq === 784), T.pick), 'ベル784');
    assert.ok(near(at(P, 'harprise'), T.gather), 'harprise');
    assert.ok(near(at(P, 'bellchord'), T.flip), '和音');
    assert.ok(near(at(P, 'bell', (x) => x.freq === 1318), T.shimmer), 'ベル1318');
    assert.equal(P.filter((p) => p.t > T.hush + 0.05 && p.t < T.flip - 0.05).length, 0, '溜めは無音');
    assert.equal(at(P, 'harp').length, 0);
    assert.equal(P.filter((p) => p.t > 2.0 && p.t < T.gather - 0.1 && p.n !== 'bell').length, 0, '選ぶ瞬間はベル1音だけ');
    assert.deepEqual(caps, ['あなたの一枚を、星が選んでいます', 'あなたの一枚が、決まりました', 'あなたの星が、満ちていきます', 'あなたの星が、満ちていきます[hide]']);
    caps.slice(0, 3).forEach((c) => assert.ok(c.startsWith('あなた'), '主語は「あなた」: ' + c));
    assert.equal(o.done, false);
    R.A.app.skip(); await step(R.A, 100, true);
});

test('q) 音: フレームが飛んでも、見せ場（選ぶ瞬間のベル・めくる瞬間の和音）は必ず鳴る。それ以外は最新の phase だけ鳴らし、溜めの phase は鳴らさない', async () => {
    const R = recordApp();
    R.A.run();
    for (let i = 0; i < 200 && !R.plays.length; i++) await step(R.A, 8, true);
    R.A.w.t += 3040; await step(R.A, 0, true); // 選ぶ・満ちるを一度に越える（満ちるは予定の 0.05 秒遅れ程度＝鳴らす）
    assert.equal(at(R.plays, 'bell', (x) => x.freq === 784).length, 1, '選ぶ瞬間のベルは latest でなくても鳴る');
    assert.equal(at(R.plays, 'harprise').length, 1, '最新の phase の音は鳴る');
    R.A.w.t += 1930; await step(R.A, 0, true); // 溜め・めくるを一度に越える（4.95 を過ぎた所）
    assert.equal(at(R.plays, 'bellchord').length, 1, 'めくる瞬間の和音は必ず鳴る');
    assert.equal(at(R.plays, 'sparkle').length, 1);
    const c = R.caption();
    assert.ok(c.classes.has('is-hide'), '溜めを越えたら字幕は消えている');
    R.A.app.skip(); await step(R.A, 100, true);
});

test('r) 音のレシピ: 満ちる音（harprise）は 1.6 秒、切る音は 2.0 秒、選ぶベルは 2.4 秒までに消え、溜め（4.6 秒）に食い込まない。tarot.js が鳴らす音は全部定義済みで、名前の重複も無い', () => {
    const rec = {};
    const sb = loadIn(['js/stage/stage-sounds.js'], { StageAudio: { defineSound(n, f) { rec[n] = f; } } });
    assert.ok(sb);
    const run = (n, o) => { const tones = []; rec[n]({ tone: (x) => tones.push({ at: x.at || 0, dur: x.dur || 0.3, gain: x.gain }), noise: (x) => tones.push({ at: x.at || 0, dur: x.dur || 0.1 }), now: () => 0 }, o || {}); return tones; };
    const end = (n, o) => Math.max(...run(n, o).map((x) => x.at + x.dur));
    assert.ok(end('harprise') <= 1.6 + 1e-9, 'harprise ' + end('harprise'));
    assert.ok(end('riffle') <= 2.0, 'riffle ' + end('riffle'));
    assert.ok(end('bell', { freq: 784 }) <= T.hush - T.pick, 'ベルは溜めまでに消える ' + end('bell', { freq: 784 }));
    assert.ok(Math.max(...run('harprise').map((x) => x.gain || 0)) <= 0.13 && Math.max(...run('bellchord').map((x) => x.gain || 0)) <= 0.12, '静かに');
    const src = read('js/stage/stage-sounds.js'), tarot = read('js/stage/themes/tarot.js');
    const names = [...tarot.matchAll(/audio\.play\('([a-z]+)'/g)].map((m) => m[1]);
    assert.ok(names.length >= 6);
    names.forEach((n) => assert.equal((src.match(new RegExp("def\\('" + n + "'", 'g')) || []).length, 1, `${n} は1回だけ定義される`));
});

test('q2) 音: フレームが大きく飛んで満ちる音（harprise・1.6 秒）が予定より 0.1 秒以上遅れて鳴りそうなときは鳴らさない（溜め 4.6〜4.95 の無音に食い込むため）。選ぶ瞬間のベルと和音は鳴る。字幕は反映する', async () => {
    const R = recordApp();
    R.A.run();
    for (let i = 0; i < 200 && !R.plays.length; i++) await step(R.A, 8, true);
    R.A.w.t += 3400; await step(R.A, 0, true); // 満ちるが 0.4 秒遅れ（3.4 秒で気づく）
    assert.equal(at(R.plays, 'harprise').length, 0, '遅れたら満ちる音は鳴らさない');
    assert.equal(at(R.plays, 'bell', (x) => x.freq === 784).length, 1, '選ぶ瞬間のベルは鳴る');
    assert.equal(R.caption().textContent, 'あなたの星が、満ちていきます', '字幕は反映する');
    R.A.w.t += 1600; await step(R.A, 0, true);
    assert.equal(at(R.plays, 'bellchord').length, 1, 'めくる瞬間の和音は鳴る');
    assert.equal(R.plays.filter((p) => p.t > T.hush + 0.001 && p.t < T.flip - 0.05).length, 0, '溜めのあいだは何も鳴らない');
    R.A.app.skip(); await step(R.A, 100, true);
});

// ---------- CSS 版（WebGL が無いとき）----------
function cssRun(usedMs, holdBegin) {
    const ev = [], attrs = {};
    const base = loadIn(['js/stage/stage-contract.js', 'js/stage/stage-effects.js']).StageEffects;
    const mkEl = (tag) => {
        const el = {
            tag, className: '', textContent: '', style: { setProperty() {} }, children: [], clientWidth: 200, attrs: {},
            classList: { add(...c) { el.className += ' ' + c.join(' '); c.forEach((x) => ev.push([el.tag + ':' + el.className.trim().split(' ')[0], '+' + x, Object.assign({}, el.attrs)])); }, remove(...c) { c.forEach((x) => ev.push([el.className.trim().split(' ')[0], '-' + x])); } },
            setAttribute(k, v) { el.attrs[k] = v; }, append(...k) { el.children.push(...k); }, appendChild(k) { el.children.push(k); return k; }, set innerHTML(v) { el._html = v; }
        };
        return el;
    };
    const made = [];
    const E = Object.assign({}, base, {
        el: (tag, cls, text) => { const e = mkEl(tag); e.className = cls || ''; if (text !== undefined) e.textContent = text; e.role = cls; made.push(e); return e; },
        timeline: (sig) => ({ at: () => Promise.resolve(), elapsed: () => 0 })
    });
    const ctx = {
        stageEl: mkEl('div'), signal: new AbortController().signal, result: { badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音' }, effects: E,
        audio: { play: (n, o) => { ev.push(['audio', n, o]); return true; } },
        fx: { burst: () => ev.push(['burst']), ambient: (o) => ev.push(['ambient', o ? 'on' : 'off']), size: () => ({ w: 0, h: 0 }), destroy() {} }
    };
    if (holdBegin) ctx.holdBegin = holdBegin;
    const sb = loadIn(['js/stage/stage-contract.js', 'js/stage/stage-effects.js', 'js/stage/themes/tarot.js'], {});
    return { ev, made, ctx, run: () => sb.StageTarotFallback.playCss(ctx, usedMs || 0) };
}
const idx = (ev, pred) => ev.findIndex(pred);

test('s) CSS 版も同じ3幕: 5枚（飾りの4枚は裏面だけ）→ 選ぶ → 満ちる → 溜め（無音・字幕が消える・粒を止める）→ めくる。表は反転まで aria-hidden で、反転と同時に外れる', async () => {
    const C = cssRun(0);
    await C.run();
    const ev = C.ev, role = (r) => C.made.filter((e) => e.role === r);
    assert.equal(role('tr-dcard tr-d-l2').length + role('tr-dcard tr-d-l1').length + role('tr-dcard tr-d-r1').length + role('tr-dcard tr-d-r2').length, 4, '飾りは4枚');
    C.made.filter((e) => /^tr-dcard/.test(e.role || '')).forEach((d) => { assert.equal(d.attrs['aria-hidden'], 'true'); assert.equal(d.children.length, 0, '結果の文字を持たない'); });
    const front = role('tr-face tr-front')[0];
    const flip = idx(ev, (e) => e[1] === '+is-flip');
    assert.ok(flip > 0);
    assert.equal(front.attrs['aria-hidden'], 'false', '反転のあと表が読める');
    assert.ok(ev.slice(0, flip).every((e) => e[0] !== 'audio' || e[1] !== 'bellchord'), '和音は反転から');
    const seq = ['riffle', 'bell', 'harprise', 'bellchord', 'sparkle'].map((n) => idx(ev, (e) => e[0] === 'audio' && e[1] === n));
    seq.push(ev.map((e) => e[0] === 'audio' && e[1] === 'bell').lastIndexOf(true)); // 余韻のベルは最後
    assert.ok(seq.every((i, k) => i >= 0 && (k === 0 || i > seq[k - 1])), '音の順 ' + seq);
    const pick = idx(ev, (e) => e[1] === '+is-pick'), gather = idx(ev, (e) => e[1] === '+is-gather'), hush = idx(ev, (e) => e[1] === '+is-hush');
    assert.ok(pick > 0 && pick < gather && gather < hush && hush < flip, '段の順 ' + [pick, gather, hush, flip]);
    assert.equal(ev.slice(hush, flip).filter((e) => e[0] === 'audio' || e[0] === 'burst').length, 0, '溜めは無音・粒も出さない');
    assert.ok(ev.slice(hush, flip).some((e) => e[0] === 'ambient' && e[1] === 'off'), '溜めで環境粒子を止める');
    assert.ok(role('tr-caption')[0].className.includes('is-hide'), '字幕は溜めで消える');
    const unhush = idx(ev, (e) => e[1] === '-is-hush');
    assert.ok(unhush > hush && unhush < flip, '溜めの解除はめくる直前（反転と同じ瞬間）');
});

test('t) CSS 版: 残りが少ないとき（使った時間が長い）は、反転済みのカードをそのまま見せる。表は見えるようにし、和音を鳴らす。待機に入れる', async () => {
    let held = 0;
    const C = cssRun(6900, () => { held++; });
    C.ctx.signal.addEventListener && 0;
    const p = C.run();
    await Promise.race([p, new Promise((r) => setTimeout(r, 50))]);
    const front = C.made.find((e) => e.role === 'tr-face tr-front');
    assert.equal(front.attrs['aria-hidden'], 'false');
    assert.ok(C.ev.some((e) => e[0] === 'audio' && e[1] === 'bellchord'));
});

test('u) CSS: 飾りの4枚・光の帯・震え・溜めの停止の規則がある。細い画面（480px 以下）は扇を狭める。表面（.tr-front）は飾りに無い', () => {
    const css = read('css/stage/theme-tarot.css');
    ['.tr-dcard {', '@keyframes trShuffle', '.tr-wrap.is-pick .tr-dcard', '.tr-back::after', '@keyframes trTremble', '.tr-wrap.is-hush .tr-card, .tr-wrap.is-hush .tr-dcard { animation-play-state: paused; }', '.tr-card.is-edge .tr-face'].forEach((k) => assert.ok(css.includes(k), k));
    assert.match(css, /@media \(max-width: 480px\) \{ \.tr-d-l2 \{ --fa: -7deg;/);
    // 飾りの外側の角が、画面（幅 W）の半分を越えない: 回転の中心はカードの上端から縦の 1.35 倍の下（カード幅 w、縦は 5/3 w）。静止・揺れ・沈むとき（角度 x 倍・0.93 倍）すべて
    const wide = Number(/\.tr-d-r2 \{ --fa: ([\d.]+)deg; \}/.exec(css)[1]), narrow = Number(/max-width: 480px\) \{.*?\.tr-d-r2 \{ --fa: ([\d.]+)deg; \}/.exec(css)[1]);
    const pk = /--fa, 0deg\) \* ([\d.]+)\)\) translateY\(34px\) scale\(([\d.]+)\)/.exec(css), mult = Number(pk[1]), shrink = Number(pk[2]);
    for (let W = 320; W <= 1000; W += 5) {
        const w = Math.min(0.58 * W, 232), a = (W <= 480 ? narrow : wide) * Math.PI / 180;
        const ext = (ang, sc) => sc * (0.5 * Math.cos(ang) + 2.25 * Math.sin(ang)) * w;
        assert.ok(ext(a, 1) <= 0.5 * W, `静止 W=${W} ${ext(a, 1).toFixed(1)} > ${0.5 * W}`);
        assert.ok(ext(a * mult, shrink) <= 0.5 * W, `沈むとき W=${W} ${ext(a * mult, shrink).toFixed(1)} > ${0.5 * W}`);
    }
    assert.equal(/\.tr-dcard[^{]*\.tr-front|\.tr-front[^{]*\.tr-dcard/.test(css), false);
    const js = read('js/stage/themes/tarot.js');
    assert.ok(/front\.setAttribute\('aria-hidden', 'true'\)/.test(js) && /const reveal = \(\) => \{ front\.setAttribute\('aria-hidden', 'false'\)/.test(js));
});
