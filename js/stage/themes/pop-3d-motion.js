/**
 * ポップガチャの3D演出: 動きの設計（約7秒の3幕）。時刻 t（秒）から姿勢・光・カメラを返す、THREE も DOM も触らない純粋な関数だけ。
 * pop-3d.js が毎フレームこれを呼んで場面に当てはめる（テストもここを直接見る）。
 * 流れ: 第1幕 回す（0〜1.0。ハンドル「ガリ、ガリ、ガチャン」→ 暗い中で奥の玉が転がり、ガチャンでスポットライト）→
 *       落ちる（1.0〜2.0。あなたの玉が落ちて3回弾む）→ 第2幕 揺れる（2.0〜4.0。3段で強く速く。合わせ目の光も強くなり、カメラが寄る）→
 *       フェイント（4.0〜4.5。ぴたっと止まる。無音）→ 溜め（4.5〜4.95。コトッと傾き、ぐっとふくらむ。光が最大へ）→
 *       第3幕 開く（4.95。ポンッ！ 表が初めて見える）→ 余韻（5.7〜7.0）→ 7.0 待機。
 */
(function (root) {
    'use strict';

    const T = {
        crank: 0, crank2: 0.35, gachan: 0.7,                    // 第1幕: ハンドル（ガリ、ガリ、ガチャン）
        drop: 1.0, land: 1.38, bounce2: 1.7, bounce3: 1.88,     // 落下と3回のバウンド（大・中・小）。着地の時刻
        shake: 2.0, shake2: 2.7, shake3: 3.3,                   // 第2幕: 揺れの3段
        feint: 4.0, tilt: 4.5, swell: 4.7,                      // フェイント（止まる）→ コトッ → ふくらむ
        open: 4.95, prize: 5.1, linger: 5.7, shimmer: 6.25,     // 第3幕: 開く → ファンファーレ → 余韻 → 光沢の筋
        hold: 7.0                                               // 待機へ
    };
    const DURATION = 7000; // ms
    /** フェーズ（[秒, 名前]。時刻順。hold は含めない。待機は pop-3d.js が別に扱う） */
    const PHASES = Object.keys(T).filter((k) => k !== 'hold').map((k) => [T[k], k]).sort((a, b) => a[0] - b[0]);
    const TAU = Math.PI * 2;
    const SWELL = 0.14;    // 溜めの縦のふくらみ（1 + これ）
    const STAGES = [       // 揺れの3段。f = 1秒あたりの揺れの回数、amp = 傾き（ラジアン）。段ごとに強く速く
        { a: T.shake, b: T.shake2, f: 1.45, amp: 0.16 },
        { a: T.shake2, b: T.shake3, f: 2.7, amp: 0.23 },
        { a: T.shake3, b: T.feint, f: 8.5, amp: 0.14 }
    ];

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);
    const lerp = (a, b, k) => a + (b - a) * k;
    const smooth = (k) => { k = c01(k); return k * k * (3 - 2 * k); };
    const outCubic = (k) => 1 - Math.pow(1 - c01(k), 3);
    const outBack = (k, s) => { k = c01(k); const c3 = s + 1; return 1 + c3 * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2); };
    const inOutCubic = (k) => { k = c01(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
    /** [[秒, 値], ...] を滑らかにつなぐ（各区間はなめらかに出て、なめらかに止まる） */
    function keyf(kf, t) {
        if (t <= kf[0][0]) return kf[0][1];
        for (let i = 1; i < kf.length; i++) {
            if (t <= kf[i][0]) return lerp(kf[i - 1][1], kf[i][1], smooth((t - kf[i - 1][0]) / (kf[i][0] - kf[i - 1][0])));
        }
        return kf[kf.length - 1][1];
    }
    const squash = (t, t0, amp) => { const u = (t - t0) / 0.07; return u > 0 && u < 1 ? amp * Math.sin(Math.PI * u) : 0; };

    /** 落下→3回バウンドの、玉の中心の高さ（床に置いたとき 0）。dropY = 落とし始めの高さ。大（0.62）→ 中（0.26）→ 小（0.09）。2.0 秒に止まる */
    function fallHeight(t, dropY) {
        if (t <= T.drop) return dropY;
        if (t < T.land) { const u = (t - T.drop) / (T.land - T.drop); return dropY * (1 - u * u); }
        const hop = (a, b, h) => { const u = (t - a) / (b - a); return h * 4 * u * (1 - u); };
        if (t < T.bounce2) return hop(T.land, T.bounce2, 0.62);
        if (t < T.bounce3) return hop(T.bounce2, T.bounce3, 0.26);
        if (t < T.shake) return hop(T.bounce3, T.shake, 0.09);
        return 0;
    }

    /** 揺れの3段。gate = その段の強さ（変わり目と終わりで 0。最後の段は終わり際に 0 へ。フェイントは完全に止まる） */
    function shakeAt(t) {
        const o = { rz: 0, x: 0, ry: 0, gate: 0 };
        if (t < T.shake || t >= T.feint) return o;
        const k = t >= T.shake3 ? 2 : (t >= T.shake2 ? 1 : 0), s = STAGES[k];
        const seg = (t - s.a) / (s.b - s.a);
        o.gate = k === 2 ? Math.min(1, seg * 5, (1 - seg) * 8) : Math.pow(Math.sin(Math.PI * seg), 0.6); // 段の変わり目では一瞬止まる（ガタ…ガタ…）
        const w = Math.sin(TAU * s.f * (t - s.a));
        o.rz = s.amp * o.gate * w; o.x = 0.06 * o.gate * w; o.ry = 0.1 * o.gate * Math.cos(TAU * s.f * (t - s.a));
        return o;
    }

    /** 溜めの縦のふくらみ（0〜SWELL。入りにほんの少しつぶれる＝力ため） */
    const swellAt = (t) => keyf([[T.swell, 0], [T.swell + 0.09, -0.03], [T.open, SWELL]], t);
    /** 「コトッ」と1回だけ小さく傾く（4.5〜4.7 秒） */
    const tiltAt = (t) => keyf([[T.tilt, 0], [T.tilt + 0.08, 0.11], [T.tilt + 0.2, 0]], t);

    /**
     * あなたの玉の姿勢。dropY = 落とし始めの高さ、R = 玉の半径。開封（T.open）のあとは姿勢 0・ふくらみから 0.14 秒で戻る（飛ばない）。
     * visible = 落ち始める前は false（画面の上にあって見えない）
     */
    function capsule(t, dropY, R) {
        const o = { x: 0, y: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, hh: 0, gate: 0, visible: t >= T.drop - 0.02 };
        let sy = 1, sx = 1;
        if (t >= T.open) {
            const e = outCubic((t - T.open) / 0.14), s = SWELL;
            sy = lerp(1 + s, 1, e); sx = lerp(1 - s * 0.35, 1, e);
        } else {
            const u = c01((t - T.drop) / 0.9), rem = (1 - u) * (1 - u); // 回転は落下とバウンドの間に速く、2.0 秒に向けて収まる
            o.rz = -2.8 * rem; o.rx = 0.7 * rem; o.ry = 1.5 * rem; o.x = 0.9 * rem;
            o.hh = fallHeight(t, dropY);
            const sq = Math.max(squash(t, T.land, 0.13), squash(t, T.bounce2, 0.08), squash(t, T.bounce3, 0.04));
            sy = 1 - sq; sx = 1 + sq * 0.7;
            const sh = shakeAt(t);
            o.rz += sh.rz + tiltAt(t); o.x += sh.x; o.ry += sh.ry; o.gate = sh.gate;
            if (t >= T.swell) {
                const s = swellAt(t);
                sy *= 1 + s; sx *= 1 - s * 0.35;
                o.rz += 0.012 * Math.sin(Math.PI * c01((t - T.swell) / (T.open - T.swell))) * Math.sin(t * 58); // 力ため（ごく小さな震え。開封の瞬間には 0 に収まる）
            }
        }
        o.sx = sx; o.sy = sy;
        o.y = o.hh + (sy - 1) * R; // つぶれても伸びても、底は床につけたまま
        return o;
    }

    /** 合わせ目からもれる光の強さ（0〜1）。揺れの段ごとに強くなる → フェイントで小さく → 溜めで一気に最大へ。揺れの間だけちらつく */
    function lightAt(t) {
        const base = keyf([[T.shake, 0], [2.45, 0.3], [T.shake2, 0.22], [3.1, 0.58], [T.shake3, 0.5], [3.7, 0.95], [T.feint, 1], [T.feint + 0.1, 0.08], [T.tilt, 0.08], [T.swell, 0.2], [T.open, 1]], t);
        const flick = 0.25 * smooth((T.feint + 0.05 - t) / 0.1) * (t >= T.shake ? 1 : 0); // 揺れの間だけ
        const s = Math.sin(t * 16);
        return t >= T.open ? 0 : base * (1 - flick * (1 - s * s));
    }
    /** 開封の閃光（0〜1。開いた瞬間が 1 で、1 秒で消える） */
    const flashAt = (t) => (t >= T.open ? Math.pow(c01(1 - (t - T.open) / 1.0), 1.5) : 0);

    /** カメラの寄り（1 = 基準の距離）。揺れの段ごとに少しずつ寄り、開封で少し引き、余韻でゆっくり戻る。0.84 より近づけない（細い画面で玉が切れない） */
    const camK = (t) => keyf([[0, 1], [T.shake, 1], [T.shake2, 0.955], [T.shake3, 0.905], [T.feint, 0.865], [T.tilt, 0.865], [T.open, 0.84], [T.open + 0.45, 0.88], [6.2, 0.97], [T.hold, 1]], t);
    /** 0〜1。フェイントの間は 1（カメラのゆらぎ・動くライトも止める。画面全体が「ぴたっ」と止まる） */
    const stillAt = (t) => smooth((t - T.feint) / 0.06) * (1 - smooth((t - T.tilt) / 0.06));
    /** 暗さ（1 = 少し暗い）。ガチャンで一気に明るくなり、玉が落ちるあいだにほどける */
    const dimAt = (t) => keyf([[0, 1], [T.gachan - 0.08, 1], [T.gachan, 0.3], [T.drop, 0.28], [1.9, 0]], t);
    /** スポットライト（0〜1）。ガチャンでつき、玉が弾み終わるころにやわらぐ */
    const spotAt = (t) => keyf([[T.gachan - 0.08, 0], [T.gachan, 1], [1.9, 0.6], [T.shake + 0.2, 0]], t);

    root.StagePop3DMotion = {
        T, PHASES, DURATION, STAGES, SWELL, fallHeight, shakeAt, swellAt, tiltAt, capsule, lightAt, flashAt, camK, stillAt, dimAt, spotAt,
        util: { clamp, c01, lerp, smooth, outCubic, outBack, inOutCubic, keyf }
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
