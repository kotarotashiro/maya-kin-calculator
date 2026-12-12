/**
 * 星巡りの刻の3D演出: 中輪の上の「20の紋章」の目印と、内輪の上の「13の音」の目盛り。
 * 目印は赤・白・青・黄の順のくり返し（紋章1が赤）。光がルーレットのように走り、だんだん遅くなって、あなたの紋章で止まって灯る。
 * 目盛りは1つずつ灯っていき、あなたの音の数で止まる（最後の1つが脈打つ）。紋章の名前も音の名前も出さない（色と数だけ）。
 * 番号は result.key（KIN 番号の文字）から求める: 紋章 = ((kin-1) % 20) + 1、音 = ((kin-1) % 13) + 1。数でなければ null（止まらずに一周して消える）。
 * 計算は THREE も DOM も触らない純粋な関数。build だけが THREE を使う（chrono-3d.js から呼ぶ）。光は通常合成のやわらかいスプライト。
 */
(function (root) {
    'use strict';

    const CREST_N = 20, TONE_N = 13, LAPS = 1;
    const R0 = 2.1, R1 = 3.3;      // 秒。ルーレットが走る間（第2幕）
    const K0 = 3.5, KSPAN = 0.95;  // 秒。目盛りが灯っていく間（第3幕）
    const PLACE_CREST = 1.95, PLACE_TONE = 3.35; // 秒。目印・目盛りが「置かれる」時刻（1つずつ少しずつずらして出てくる）
    const TRAIL = 0.15;            // 光の尾が消える速さ（秒）
    const HUES = [0xe0463c, 0xf4f1e8, 0x4a7fe0, 0xf0c93c]; // 赤・白・青・黄
    const TONE_HUE = 0xf2dfa8, NAVY = 0x141a30;
    const R_CREST = 1.18, R_TONE = 0.98;   // 中輪・内輪の半径（chrono-3d-parts.js の RADII と同じ）

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);
    const smooth = (k) => { k = c01(k); return k * k * (3 - 2 * k); };
    const mix = (a, b, k) => { // 0xRRGGBB どうしを混ぜる
        const ch = (s) => { const x = (a >> s) & 255, y = (b >> s) & 255; return Math.round(x + (y - x) * k); };
        return (ch(16) << 16) | (ch(8) << 8) | ch(0);
    };

    // ---- 番号 ----
    function kinOf(key) {
        const s = String(key == null ? '' : key);
        if (!/^\d{1,3}$/.test(s)) return null;
        const n = Number(s);
        return n >= 1 && n <= 260 ? n : null;
    }
    /** 紋章の番号（1〜20）。KIN 番号でなければ null */
    function crestOf(key) { const n = kinOf(key); return n === null ? null : ((n - 1) % 20) + 1; }
    /** 音の番号（1〜13）。KIN 番号でなければ null */
    function toneOf(key) { const n = kinOf(key); return n === null ? null : ((n - 1) % 13) + 1; }
    /** 目印の色（0 始まりの位置 → 赤・白・青・黄のくり返し） */
    const hueOf = (i) => HUES[i % 4];

    // ---- 第2幕: ルーレット ----
    // 光の位置 p（目印の個数で数える連続値）は、R0 から進み始め、はじめ速く・だんだん遅くなって、R0 + 95% の時間で total に着いて止まる（floor(p) % 20 の目印にいる）。
    // 止まる直前はゆっくり這うように次の目印へ入る（最後に一気に跳ばない）。止まってから 3.4 秒の「カチッ」までは、灯ったまま
    const EASE = 2.4, LAND = 0.95, EASE_A = 1 - Math.pow(1 - LAND, EASE);
    const roulTotal = (idx0) => CREST_N * LAPS + idx0;
    const landAt = () => R0 + LAND * (R1 - R0); // 光が止まる時刻
    function roulPos(t, idx0) {
        const u = c01((t - R0) / (R1 - R0)), tot = roulTotal(idx0);
        return Math.min(tot, tot * (1 - Math.pow(1 - u, EASE)) / EASE_A);
    }
    /** 光が位置 k（目印 k 個ぶん）に着く時刻 */
    function timeAtPos(k, idx0) {
        const tot = roulTotal(idx0);
        if (k <= 0) return R0;
        if (k >= tot) return landAt();
        return R0 + (R1 - R0) * (1 - Math.pow(1 - k * EASE_A / tot, 1 / EASE));
    }
    /** 光が目印を1つ渡るごとの時刻（音の刻みに使う）。idx0 = あなたの紋章の位置（0〜19）。最後が止まる時刻 */
    function crossTimes(idx0) {
        const a = [], tot = roulTotal(idx0 || 0);
        for (let k = 1; k <= tot; k++) a.push(timeAtPos(k, idx0 || 0));
        return a;
    }
    /**
     * 20 個の目印の明るさ（0〜1）。idx0 = あなたの紋章の位置（0〜19。null は止まらずに一周して消える）。
     * 光がいる目印は 1、離れたあとは尾を引いて消える。止まったら、あなたの紋章だけが 1 のまま残る
     */
    function crestLevels(t, idx0, out) {
        const arr = out || new Array(CREST_N).fill(0);
        const valid = idx0 !== null && idx0 !== undefined, target = valid ? idx0 : 0;
        const cur = Math.floor(roulPos(t, target) + 1e-9);
        for (let m = 0; m < CREST_N; m++) {
            if (t < R0) { arr[m] = 0; continue; }
            const kLast = cur - ((((cur - m) % CREST_N) + CREST_N) % CREST_N); // m 番目の目印に最後に着いた位置
            if (kLast < 0) { arr[m] = 0; continue; }
            const here = kLast === cur;
            if (here && (valid || t < landAt())) { arr[m] = 1; continue; }
            const left = here ? landAt() : timeAtPos(kLast + 1, target); // 光が離れた時刻（止まらない場合は、止まる予定だった時刻から消えていく）
            const tail = Math.exp(-Math.max(0, t - left) / TRAIL);
            arr[m] = tail < 0.004 ? 0 : tail; // 尾が見えなくなったら 0（溜めの間に、見えない値が動き続けないように）
        }
        return arr;
    }
    /** 止まった瞬間のひと呼吸（あなたの紋章を大きく灯して、すぐ落ち着く）。止まる前は 0。止まらない場合も同じ時刻で終わる */
    const crestPulse = (t) => (t < landAt() ? 0 : Math.exp(-(t - landAt()) * 6));

    // ---- 第3幕: 目盛り ----
    /** n 個の目盛りが灯る時刻。はじめは詰めて、だんだん間をあける（最後の1つは K0 + KSPAN） */
    function tickTimes(n) {
        const a = [];
        for (let i = 0; i < n; i++) a.push(K0 + (n > 1 ? KSPAN * Math.pow(i / (n - 1), 1.5) : 0));
        return a;
    }
    /** 13 個の目盛りの明るさ（0〜1）。n = あなたの音の数（1〜13。null は全部を順に灯して、すぐ消える） */
    function toneLevels(t, n, out) {
        const arr = out || new Array(TONE_N).fill(0);
        const valid = n !== null && n !== undefined, cnt = valid ? n : TONE_N;
        const ts = tickTimes(cnt).map((x) => (valid ? x : K0 + (x - K0) * 0.7)); // 止まらない場合は少し詰めて、4.6 秒の「カチッ」までに消える
        for (let i = 0; i < TONE_N; i++) {
            if (i >= cnt || t < ts[i]) { arr[i] = 0; continue; }
            const a = smooth((t - ts[i]) / 0.07);
            const v = valid ? a : a * Math.exp(-(t - ts[i]) / 0.12);
            arr[i] = v < 0.004 ? 0 : v;
        }
        return arr;
    }
    /** 最後の1つの脈打ち（1 = ふつう、少し大きくなって戻るのをくり返し、次第に落ち着く）。灯る前は 1 */
    function tonePulse(t, n) {
        if (n === null || n === undefined) return 1;
        const tau = t - tickTimes(n)[n - 1];
        return tau < 0 ? 1 : 1 + 0.5 * Math.max(0, Math.sin(tau * 9)) * Math.exp(-tau * 0.35);
    }

    // ---- 場面の部品 ----
    /**
     * 目印の1組（n 個）を作る。各目印 = 暗めの色つきの小さな玉（または目盛りの棒）+ 灯りの芯（スプライト）+ やわらかい光（スプライト）。
     * 灯りは opacity だけで出し入れする（材質の色は変えない）。戻り値 = { group, apply(t, levels, pulseIdx, pulseAmt) }
     */
    function buildSet(THREE, glow, n, radius, kind, place, litIdx, litHue) {
        const group = new THREE.Group(), items = [];
        const geo = kind === 'crest' ? new THREE.SphereGeometry(0.05, 12, 10) : new THREE.BoxGeometry(0.03, 0.15, 0.04);
        for (let i = 0; i < n; i++) {
            const a = Math.PI / 2 - i * (Math.PI * 2) / n; // 頂点から時計回り
            const hue = kind === 'crest' ? hueOf(i) : TONE_HUE;
            const lit = i === litIdx && litHue !== undefined ? litHue : hue; // あなたの紋章は、紋章の色（result.accent）で灯る
            const px = Math.cos(a) * radius, py = Math.sin(a) * radius;
            const base = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: mix(hue, NAVY, kind === 'crest' ? 0.5 : 0.3), toneMapped: false }));
            base.position.set(px, py, 0);
            if (kind === 'tone') base.rotation.z = a - Math.PI / 2; // 長い辺を中心から外へ向ける
            const mk = () => new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: lit, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
            const halo = mk(), core = mk();
            halo.position.set(px, py, 0.02); core.position.set(px, py, 0.03);
            group.add(base, core, halo);
            items.push({ base, core, halo, at: place + i * (kind === 'crest' ? 0.012 : 0.015) });
        }
        const size = kind === 'crest' ? [0.18, 0.46] : [0.12, 0.26];
        function apply(t, levels, pulseIdx, pulseAmt) {
            for (let i = 0; i < n; i++) {
                const it = items[i], k = c01((t - it.at) / 0.18), pop = k < 1 ? 1 - Math.pow(1 - k, 3) : 1;
                const vis = k > 0;
                it.base.visible = it.core.visible = it.halo.visible = vis;
                if (!vis) continue;
                const lv = levels[i] || 0, pl = i === pulseIdx ? pulseAmt : 1;
                it.base.scale.setScalar(pop * (1 + 0.25 * lv));
                it.core.material.opacity = lv;
                it.halo.material.opacity = 0.8 * lv;
                it.core.scale.set(size[0] * pop * pl * (0.8 + 0.4 * lv), size[0] * pop * pl * (0.8 + 0.4 * lv), 1);
                it.halo.scale.set(size[1] * pop * pl * (0.7 + 0.3 * lv), size[1] * pop * pl * (0.7 + 0.3 * lv), 1);
            }
        }
        return { group, apply, count: n };
    }
    /**
     * 中輪の20の目印と、内輪の13の目盛りを作る。{ crest, tone } それぞれ { group, apply }。group を各リングの pivot に入れる。
     * crestIdx = あなたの紋章の位置（0〜19。なければ null）、accentHue = その灯りの色（0xRRGGBB）
     */
    function build(THREE, glow, crestIdx, accentHue) {
        return {
            crest: buildSet(THREE, glow, CREST_N, R_CREST, 'crest', PLACE_CREST, crestIdx === null ? -1 : crestIdx, accentHue),
            tone: buildSet(THREE, glow, TONE_N, R_TONE, 'tone', PLACE_TONE, -1, undefined)
        };
    }

    root.StageChronoMarks = {
        CREST_N, TONE_N, R0, R1, K0, KSPAN, HUES, kinOf, crestOf, toneOf, hueOf,
        roulPos, timeAtPos, landAt, crossTimes, crestLevels, crestPulse, tickTimes, toneLevels, tonePulse, build
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
