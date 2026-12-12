/**
 * 星巡りの刻の3D演出: 動きの設計（約7秒の3幕）。時刻 t（秒）から姿勢を返す、THREE も DOM も触らない純粋な関数だけ。
 * chrono-3d.js が毎フレームこれを呼んで場面に当てはめる（テストもここを直接見る）。
 * 流れ: 第1幕 年（0〜2.0。外輪がカチッと止まる）→ 第2幕 紋章（〜3.4。中輪がカチッ）→ 第3幕 音（〜4.6。内輪がカチッ）→
 *       揃う＋カメラが寄る（4.6〜）→ 溜め（4.85〜5.2。星空も光も止まる）→ 誕生（5.2〜）→ 余韻（6.0〜）→ 7.0 待機。
 * 時間の進み方（warp）は chrono-3d-parts.js の warpAt（加速 → 減速してぴたりと止まる）を、呼ぶときに使う。
 */
(function (root) {
    'use strict';

    const T = { year: 0, crest: 2.0, tone: 3.4, align: 4.6, hush: 4.85, birth: 5.2, glow: 6.0, hold: 7.0 }; // 秒
    const LOCK = [T.crest, T.tone, T.align];  // 外輪・中輪・内輪が「カチッ」と正面に収まる時刻
    const TUMBLE = [T.crest, 2.4, 3.5];       // 3Dでごろごろ回るのをやめる時刻（そのあと収まるまでは、ゆるく揺れるだけ）
    const TAU = Math.PI * 2;
    // gyro = 直径まわりに回る周回数（最後は正面。奇数ではなく整数周なので、必ず表を向く）、tilt = 最初の傾き（x）、spin = 画面の中で回る量（π 単位）、orbit = 光の粒の周回数
    const RING = [
        { gyro: 1, tilt: 1.05, spin: 1.5, orbit: 1 },
        { gyro: -2, tilt: -0.62, spin: 2.2, orbit: 2 },
        { gyro: 3, tilt: 0.85, spin: 3.0, orbit: 3 }
    ];
    const SWAY = 0.16;     // 収まる前のゆるい揺れ（ラジアン）
    const KICK = 0.03;     // カチッの小さな揺れ（ラジアン）
    const SHAKE = [0.022, 0.026, 0.034]; // カチッのときの画面の揺れ（ワールド単位。数 px）
    const HOLDK = 0.94;    // 待機のときのカメラの距離（1 = 基準）

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);
    const lerp = (a, b, k) => a + (b - a) * k;
    const smooth = (k) => { k = c01(k); return k * k * (3 - 2 * k); };
    const outCubic = (k) => 1 - Math.pow(1 - c01(k), 3);
    /** [[秒, 値], ...] を滑らかにつなぐ（各区間はなめらかに出て、なめらかに止まる） */
    function keyf(kf, t) {
        if (t <= kf[0][0]) return kf[0][1];
        for (let i = 1; i < kf.length; i++) {
            if (t <= kf[i][0]) return lerp(kf[i - 1][1], kf[i][1], smooth((t - kf[i - 1][0]) / (kf[i][0] - kf[i - 1][0])));
        }
        return kf[kf.length - 1][1];
    }
    function warp(u) {
        const P = root.StageChronoParts;
        return (P && typeof P.warpAt === 'function') ? P.warpAt(u) : smooth(u);
    }

    // ---- 3重のリング ----
    /** i = 0 外輪（年）/ 1 中輪（20の紋章）/ 2 内輪（13の音）。収まる時刻（LOCK[i]）には x=0・y=0（表向き）・z=0 になり、そのあとは動かない（外輪だけ余韻でゆっくり回る） */
    function ringPose(i, t) {
        const m = RING[i], L = LOCK[i], Ty = TUMBLE[i];
        const gy = warp(t / Ty), gz = warp(t / L);
        const conv = smooth((t - Ty * 0.4) / (Ty * 0.6));
        const wob = 1 + 0.14 * Math.sin(t * 1.9 + i * 2);
        const env = smooth((t - Ty) / 0.3) * (1 - smooth((t - (L - 0.4)) / 0.4)); // 転がり終えてから収まるまでの、ゆるい揺れ
        const tau = t - L;
        const kick = tau > 0 && tau < 0.24 ? KICK * Math.exp(-tau * 13) * Math.sin(tau * 46) * (1 - smooth((tau - 0.14) / 0.1)) : 0; // 0.24 秒で完全に消える（内輪の 4.6 秒でも、溜めの 4.85 秒には残さない）
        return {
            x: m.tilt * (1 - conv) * wob + SWAY * Math.sin(t * 3.1 + i) * env + 0, // + 0 は -0 を 0 にするため
            y: m.gyro * TAU * (gy - 1),
            z: m.spin * Math.PI * (gz - 1) + kick + (i === 0 ? outerDrift(t) : 0),
            bead: Math.PI / 2 + TAU * m.orbit * gz // 光の粒の角度（収まったら頂点）
        };
    }
    /** 収まった瞬間の小さな光（1 → 0）。0.25 秒で消える（溜めには残さない）。収まる前は 0 */
    function flash(i, t) { const tau = t - LOCK[i]; return tau < 0 || tau >= 0.25 ? 0 : 1 - smooth(tau / 0.25); }
    /** 余韻（6.0〜）の外輪のごくゆっくりした回転（ラジアン）。なめらかに立ち上がる */
    function outerDrift(t) {
        const v = 0.08;
        if (t <= T.glow) return 0;
        if (t < T.hold) return v * (t - T.glow) * (t - T.glow) / 2 / (T.hold - T.glow);
        return v * ((T.hold - T.glow) / 2 + (t - T.hold));
    }

    // ---- 星空 ----
    const SPEED = [[0, 0.25], [0.9, 1.15], [T.crest, 0.6], [T.tone, 0.34], [T.align, 0.3], [T.hush, 0], [T.birth, 0], [5.9, 0.08], [T.hold, 0.05]];
    const STEP = 0.01, ANG_N = 1200; // 12 秒ぶんを 0.01 秒きざみで足し上げた表
    let angTable = null;
    /** 星空の回転量（ラジアン。反時計回り）。溜め（4.85〜5.2）は一歩も動かない */
    function starAngle(t) {
        if (!angTable) {
            angTable = [0];
            for (let i = 1; i <= ANG_N; i++) angTable.push(angTable[i - 1] + keyf(SPEED, (i - 0.5) * STEP) * STEP);
        }
        if (t <= 0) return 0;
        const x = t / STEP;
        if (x >= ANG_N) return angTable[ANG_N] + 0.05 * (t - ANG_N * STEP);
        const i = Math.floor(x);
        return angTable[i] + (angTable[i + 1] - angTable[i]) * (x - i);
    }
    /** 星空の前後の位置。奥から手前へ流れてくる（ワープ感）。溜めの間は止まる */
    function starZ(t) { return keyf([[0, -4.2], [T.crest, -0.4], [T.hush, 1.2], [T.birth, 1.2], [T.hold, 1.7]], t); }
    /** 溜めの深さ（0〜1）。1 のあいだ、きらめきも止める */
    function hush(t) { return smooth((t - (T.align + 0.05)) / 0.2) * (1 - smooth((t - T.birth) / 0.3)); }

    // ---- カメラ ----
    /** 斜め上から少し引いて始まり、正面へ回り込んで（4.6〜4.85）ぐっと寄り、溜めのあいだ静止し、誕生のあとゆっくり待機の距離へ。pushK = 寄ったときの距離（画面に合わせて呼び出し側が決める） */
    function camPose(t, pushK) {
        return {
            k: keyf([[0, 1.16], [T.align, 1.08], [T.hush, pushK], [T.birth, pushK], [6.6, Math.max(pushK, HOLDK)]], t),
            el: keyf([[0, 0.3], [T.align, 0.12], [T.hush, 0], [T.hold, 0]], t),
            az: keyf([[0, -0.3], [T.align, -0.14], [T.hush, 0], [T.hold, 0]], t)
        };
    }
    /** 「カチッ」のときの、ほんの少しの画面の揺れ（ワールド単位）。3 回それぞれ 0.24 秒で消える（内輪の 4.6 秒でも、溜めの 4.85 秒には残さない） */
    function shake(t) {
        let x = 0, y = 0;
        LOCK.forEach((L, i) => {
            const tau = t - L;
            if (tau > 0 && tau < 0.24) { const a = SHAKE[i] * Math.exp(-tau * 14) * (1 - smooth((tau - 0.14) / 0.1)); x += a * Math.sin(tau * 80 + i); y += a * Math.cos(tau * 95); }
        });
        return { x, y };
    }

    root.StageChronoMotion = { T, LOCK, TUMBLE, RING, TAU, HOLDK, ringPose, flash, outerDrift, starAngle, starZ, hush, camPose, shake, keyf, smooth, outCubic, c01, lerp, clamp };
})(typeof globalThis !== 'undefined' ? globalThis : this);
