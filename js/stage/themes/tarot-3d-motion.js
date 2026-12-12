/**
 * 星灯りタロットの3D演出: 動きの設計（約7秒の3幕）。時刻 t（秒）から姿勢・明るさを返す、THREE も DOM も触らない純粋な関数だけ。
 * tarot-3d.js が毎フレームこれを呼んで場面に当てはめる（テストもここを直接見る）。
 * 流れ: 第1幕 切る（0〜2.2。裏向きの5枚が扇形に浮かび、ゆっくり左右に入れ替わる）→ 選ぶ（2.2〜3.0。真ん中の1枚が前へ出て、残りは闇へ沈む）→
 *       第2幕 満ちる（3.0〜4.6。金粉が渦を巻いて吸い込まれ、裏の模様が下から上へ灯る）→ 溜め（4.6〜4.95。すべて静止・無音）→
 *       第3幕 めくる（4.95〜6.0。表が初めて見える。5.25 に金の残光）→ 余韻（6.0〜7.0）→ 待機。
 */
(function (root) {
    'use strict';

    const T = { pick: 2.2, gather: 3.0, hush: 4.6, flip: 4.95, burst: 5.25, linger: 6.0, shimmer: 6.2, hold: 7.0 }; // 秒
    const DURATION = 7000; // ms
    const CARD_W = 2.0, CARD_H = 3.0;
    const MAIN = 2;                 // 主役のカード（扇の真ん中）。ほかの4枚（DECOYS）は裏面だけの飾り
    const DECOYS = [0, 1, 3, 4];
    const R = 5;                    // 扇の半径（大きいほどゆるい扇）
    const DX_MAX = 0.95, DX_MIN = 0.3, K_MIN = 1.12, K_CAP = 1.5, FAN_FILL = 0.94;
    const PERM = [[0, 1, 2, 3, 4], [0, 2, 1, 4, 3], [2, 0, 4, 1, 3], [4, 1, 2, 0, 3]]; // 入れ替えの段ごとの「席ごとのカード」。最後は主役が真ん中へ戻る
    const WIN = [[0.2, 0.8], [0.7, 1.3], [1.2, 1.9]]; // 入れ替えの時間（秒）。1回0.6秒＝ゆっくり
    const SINK_DELAY = { 0: 0.1, 1: 0, 3: 0.04, 4: 0.12 }; // 飾りが沈み始めるずれ（秒）
    const SINK_S = 0.7;
    const FRONT_Z = 0.4;            // 選ばれた1枚が前へ出る距離

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);
    const lerp = (a, b, k) => a + (b - a) * k;
    const smooth = (k) => { k = c01(k); return k * k * (3 - 2 * k); };
    const outCubic = (k) => 1 - Math.pow(1 - c01(k), 3);
    const outBack = (k, s) => { k = c01(k); const c3 = s + 1; return 1 + c3 * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2); };
    /** [[秒, 値], ...] を滑らかにつなぐ（各区間はなめらかに出て、なめらかに止まる） */
    function keyf(kf, t) {
        if (t <= kf[0][0]) return kf[0][1];
        for (let i = 1; i < kf.length; i++) {
            if (t <= kf[i][0]) return lerp(kf[i - 1][1], kf[i][1], smooth((t - kf[i - 1][0]) / (kf[i][0] - kf[i - 1][0])));
        }
        return kf[kf.length - 1][1];
    }

    // ---- 溜め・時計 ----
    /** 溜めの深さ（0〜1）。4.35〜4.6 で静まり、4.6〜4.95 は 1（すべて静止）、めくり始めから 0.25 秒で動きが戻る */
    function still(t) { return smooth((t - (T.hush - 0.25)) / 0.25) * (1 - smooth((t - T.flip) / 0.25)); }
    /** ゆらぎ・金粉の時計。溜めのあいだだけ止まる（再開しても姿勢は飛ばない） */
    function clockOf(t) { return t < T.hush ? t : (t < T.flip ? T.hush : t - (T.flip - T.hush)); }

    // ---- 扇と入れ替え ----
    /** 席 s（0〜4。連続値。2 が真ん中）の姿勢。dx = 席の間隔 */
    function fanPose(s, dx) {
        const x = (s - 2) * dx, a = Math.asin(clamp(x / R, -0.9, 0.9));
        return { x, y: R * (Math.cos(a) - 1), rz: -a, z: -0.12 * (s - 2) * (s - 2) };
    }
    /** card（0〜4）の、いまの席（連続値）と、すれ違いで手前（+）・奥（-）へ出る量 */
    function shuffleState(card, t) {
        let s = PERM[0].indexOf(card), lift = 0;
        for (let k = 0; k < WIN.length; k++) {
            const d = PERM[k + 1].indexOf(card) - PERM[k].indexOf(card);
            if (!d) continue;
            const u = c01((t - WIN[k][0]) / (WIN[k][1] - WIN[k][0]));
            s += d * smooth(u); lift += Math.sign(d) * Math.sin(Math.PI * u);
        }
        return { s, lift };
    }
    /** はじめの現れ方: 奥から手前へ滑り出し、0.6 秒でふっと現れる */
    const appear = (t) => c01(t / 0.6);
    const zIn = (t) => -2.5 * (1 - outCubic(t / 0.9));

    /** 飾りのカードの共通の濃さ（現れる → 選ぶ瞬間から闇へ沈んで 0）。0 のあいだは見えない */
    function decoyOpacity(t) { return appear(t) * (1 - smooth((t - T.pick - 0.04) / SINK_S)); }
    /** 飾りのカード（0・1・3・4）の姿勢。選ぶ瞬間から少しずつ外へ広がりながら奥へ沈む */
    function decoyPose(card, t, dx) {
        const st = shuffleState(card, t), f = fanPose(st.s, dx);
        const sink = smooth((t - T.pick - SINK_DELAY[card]) / SINK_S);
        const live = 1 - still(t);
        return {
            x: f.x * (1 + 0.1 * sink), y: f.y + 0.12 * st.lift - 0.5 * sink, z: f.z + 0.5 * st.lift - 3.2 * sink + zIn(t),
            rx: -0.08 - 0.12 * sink, ry: 0.05 * Math.sin(t * 1.1 + card) * live, rz: f.rz * (1 + 0.2 * sink),
            opacity: decoyOpacity(t)
        };
    }

    // ---- 満ちる（第2幕）----
    /** 金粉の吸い込みの強さ（-0.12〜1）。2段で強まり（3.0〜 / 3.9〜）、溜めのあいだは 1 のまま。めくったあと 5.25 から外へ散る */
    function pull(t) {
        if (t < T.burst) return 0.4 * smooth((t - T.gather) / 0.7) + 0.6 * smooth((t - 3.9) / 0.7);
        return lerp(1, -0.12, outCubic((t - T.burst) / 0.55));
    }
    /** 金粉の渦の回転量（ラジアン）。強まるにつれ速くなり、溜めのあいだは止まり、めくったあとはゆるやかに */
    function swirl(t) {
        const S1 = (u) => 0.18 * u + (u > T.gather ? 4.5 * 1.6 * Math.pow(c01((u - T.gather) / 1.6), 3) / 3 : 0);
        if (t <= T.hush) return S1(t);
        if (t < T.flip) return S1(T.hush);
        const d = t - T.flip;
        return S1(T.hush) + 0.18 * d + 1.2 * 0.5 * (1 - Math.exp(-d / 0.5));
    }
    /** 裏の模様が下から上へ灯っていく度合い（0〜1）。2段（3.0〜 / 3.9〜）で 4.6 に全部灯る */
    function sweep(t) { return 0.5 * smooth((t - T.gather) / 0.9) + 0.5 * smooth((t - 3.9) / 0.7); }
    /** 金の縁のほのかな灯り（0〜1）。選ぶ瞬間から灯り、満ちるにつれ強まり、めくる瞬間から消える */
    function edge(t) { return (0.5 * smooth((t - 2.3) / 0.7) + 0.5 * smooth((t - 3.9) / 0.7)) * (1 - smooth((t - T.flip) / 0.35)); }
    /** 満ちるあいだの小さな震え（ワールド単位）。3.0 から少しずつ強まり、溜め（4.6）で即座に止まる */
    function tremor(t) {
        return (0.004 + 0.018 * pull(t)) * smooth((t - T.gather) / 0.3) * (1 - smooth((t - (T.hush - 0.04)) / 0.04));
    }

    // ---- 主役のカード ----
    /** 主役の姿勢（ポインター追従・待機の浮遊は呼び出し側が足す）。dx = 扇の席の間隔 */
    function mainPose(t, dx) {
        const live = 1 - still(t);
        const st = shuffleState(MAIN, t), f = fanPose(st.s, dx);
        const e = smooth((t - T.pick) / (T.gather - T.pick));  // 前へ出る
        const g = smooth((t - T.pick) / (T.hush - T.pick));    // 満ちていく
        const l = Math.max(0, t - T.linger);
        let x = f.x, y = f.y + 0.12 * st.lift + Math.sin(t * 1.5) * 0.07 * live * (1 - c01(l));
        let z = f.z + 0.5 * st.lift + zIn(t) + FRONT_Z * e;
        let rx = lerp(-0.08, -0.05, g), ry = lerp(0.07 * Math.sin(t * 1.3) * live * (1 - e), -0.1, g), rz = f.rz;
        if (t >= T.gather && t < T.hush) { const j = tremor(t); x += Math.sin(t * 83) * j; y += Math.cos(t * 71) * j; }
        if (t >= T.flip) {
            const p = c01((t - T.flip) / (T.linger - T.flip));
            const u = p * 0.65 + smooth(p) * 0.35;
            ry = lerp(-0.1, Math.PI, outBack(u, 1.4)); // 回りすぎ・傾きは控えめ。細い画面でも角が縁を越えない（テスト m）
            rz = Math.sin(Math.PI * p) * 0.14 * (1 - 0.3 * p);
            rx = -0.05 * (1 - p);
            z = lerp(FRONT_Z, 0, outCubic(p));
        }
        let sc = 1;
        if (l > 0) { const k = c01(l / 0.5); ry = Math.PI + Math.sin(l * 2.4) * 0.045 * k; rx = Math.sin(l * 1.9) * 0.02 * k; rz = 0; z = Math.sin(l * 2.2) * 0.05 * k; sc = 1 + Math.sin(l * 2.2) * 0.006; }
        return { x, y, z, rx, ry, rz, sc };
    }

    // ---- カメラ ----
    /** やや引いた所から始まり、ゆっくり横へ流れ、選ぶ瞬間にぐっと寄り、満ちるあいだ静かに寄り続け、溜めで静止、めくる瞬間にほんの少し引き（表が縁で切れない）、ゆっくり待機の距離へ。fanK = 扇が収まる引き */
    function camPose(t, fanK) {
        const live = 1 - still(t);
        return {
            k: keyf([[0, fanK], [T.pick, fanK * 0.98], [T.gather, 1.04], [T.hush, 0.96], [T.flip, 0.96], [T.burst, 1.0], [6.4, 1.04], [T.hold, 1.0]], t),
            x: keyf([[0, -0.7], [T.pick, 0.35], [T.gather, 0], [T.hold, 0]], t) + Math.sin(t * 0.5) * 0.12 * live,
            y: keyf([[0, 0.55], [T.pick, 0.3], [T.gather, 0.05], [T.hold, 0.05]], t) + Math.cos(t * 0.4) * 0.05 * live
        };
    }

    /** 扇の席の間隔 dx と、扇が収まる引き k。visW1 = 演出エリアの幅（引き 1 のとき、カードの奥行きで見える範囲＝ワールド単位）。細い画面は扇を狭め、引きを足す */
    function fitFan(visW1) {
        const half = (dx) => { const xo = 2 * dx, a = Math.asin(clamp(xo / R, -0.9, 0.9)); return xo + 0.5 * CARD_W * Math.cos(a) + 0.5 * CARD_H * Math.sin(a) + 0.1; };
        const need = (dx) => half(dx) / (0.5 * FAN_FILL * Math.max(0.5, visW1));
        for (let dx = DX_MAX; dx >= DX_MIN - 1e-9; dx -= 0.05) { const k = need(dx); if (k <= K_CAP) return { dx, k: Math.max(K_MIN, k) }; }
        return { dx: DX_MIN, k: Math.max(K_MIN, need(DX_MIN)) };
    }

    root.StageTarotMotion = {
        T, DURATION, MAIN, DECOYS, PERM, WIN, FRONT_Z, still, clockOf, fanPose, shuffleState, appear, zIn, decoyOpacity, decoyPose,
        pull, swirl, sweep, edge, tremor, mainPose, camPose, fitFan, keyf, smooth, outCubic, c01, lerp, clamp
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
