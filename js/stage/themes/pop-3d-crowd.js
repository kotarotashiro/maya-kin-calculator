/**
 * ポップガチャの3D演出: 奥の小さな玉（第1幕の「機械の中の気配」）。pop-3d.js から使う。
 * 7個の簡単な球（上＝淡い半透明、下＝色つき。上下2つの InstancedMesh でジオメトリは共用）が、暗い中でころころ転がって揺れる。
 * あなたの玉が落ちてくる 1.0 秒から静かに沈み、2.0 秒までに全部消える。結果の文字・メダルは持たない（ネタバレなし）。
 * 読み込み時に THREE も DOM も触らない。座標は pose()（純粋な関数）で決め、update() が行列に入れるだけ。
 */
(function (root) {
    'use strict';

    const TAU = Math.PI * 2;
    const PALETTE = ['#ff5c77', '#ffc928', '#38b6ff', '#7ddc6a', '#b08cff', '#ff9a52'];
    const Z = -3;            // 玉の奥行き（あなたの玉より奥。暗い膜（z=-2）のさらに奥）
    const SINK_FROM = 1.0;   // 沈み始める時刻（あなたの玉が落ち始める）。1 個ずつ SINK_STEP ずらす
    const SINK_STEP = 0.06, SINK_DUR = 0.6;
    // 配置（画面に見える範囲の半分を 1 としたときの位置。x, y）と半径、転がる速さ・位相。下の段 4 つ、上の段 3 つ
    const SPEC = [
        { x: -0.66, y: -0.50, r: 0.17, w: 1.9, ph: 0.3 }, { x: -0.24, y: -0.58, r: 0.15, w: 2.4, ph: 1.7 },
        { x: 0.26, y: -0.52, r: 0.17, w: 2.1, ph: 2.9 }, { x: 0.68, y: -0.56, r: 0.15, w: 2.6, ph: 4.2 },
        { x: -0.48, y: -0.14, r: 0.16, w: 2.2, ph: 5.1 }, { x: 0.04, y: -0.18, r: 0.18, w: 1.7, ph: 0.9 },
        { x: 0.52, y: -0.12, r: 0.16, w: 2.5, ph: 3.6 }
    ];
    const N = SPEC.length;
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    const smooth = (k) => { k = clamp01(k); return k * k * (3 - 2 * k); };

    /**
     * i 番目の玉の t 秒目の状態（view = { half: 画面に見える範囲の半分（ワールド単位）, dist: カメラの距離 }）。
     * 戻り値: { x, y, z, s（大きさ。0 なら見えない）, rz（転がり）, rx } 。1.0 秒から沈み、SINK_FROM + SINK_STEP * i + SINK_DUR で scale 0
     */
    function pose(i, t, view) {
        const q = SPEC[i], k = (view.dist + Math.abs(Z)) / view.dist, H = view.half * k; // z=-3 で見かけが縮む分を戻す
        const roll = 0.08 * Math.sin(TAU * q.w * 0.45 * t + q.ph);                         // 左右へころころ（見かけの幅の 8% ぶん）
        const hop = 0.04 * Math.abs(Math.sin(TAU * q.w * 0.8 * t + q.ph * 1.7));          // ぽこぽこ小さく跳ねる
        const sink = smooth((t - SINK_FROM - SINK_STEP * i) / SINK_DUR);
        const x = (q.x + roll) * H, rad = q.r * H;
        return {
            x, y: (q.y + hop) * H - sink * 0.5 * H, z: Z, s: rad * (1 - sink), // 沈みながら小さくなって消える
            rz: -(roll * H) / Math.max(0.01, rad), rx: 0.4 * Math.sin(t * 1.3 + q.ph)       // 転がった距離ぶん回る
        };
    }

    /** 作る: { group, update(t, view), count } 。dispose は pop-3d.js が scene ごと（disposeTree）まとめて 1 回だけ。accentHex = あなたの玉の色（1 個だけ混ぜる） */
    function build(THREE, env, accentHex, mixHex) {
        const group = new THREE.Group(), dm = new THREE.Object3D();
        const bottomG = new THREE.SphereGeometry(1, 20, 12, 0, TAU, Math.PI / 2, Math.PI / 2);
        const topG = new THREE.SphereGeometry(1, 20, 12, 0, TAU, 0, Math.PI / 2);
        const bottomM = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0, envMap: env, envMapIntensity: 0.5 });
        const topM = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0, transparent: true, opacity: 0.7, depthWrite: false, envMap: env, envMapIntensity: 0.8 });
        const bottom = new THREE.InstancedMesh(bottomG, bottomM, N), top = new THREE.InstancedMesh(topG, topM, N);
        const colors = [accentHex].concat(PALETTE).slice(0, N);
        colors.forEach((hex, i) => {
            bottom.setColorAt(i, new THREE.Color(hex));
            top.setColorAt(i, new THREE.Color(mixHex(hex, '#ffffff', 0.62)));
        });
        bottom.frustumCulled = false; top.frustumCulled = false; top.renderOrder = 1;
        group.add(bottom, top);
        group.position.z = 0;
        function update(t, view) {
            const alive = t < SINK_FROM + SINK_STEP * (N - 1) + SINK_DUR + 0.02;
            group.visible = alive;
            if (!alive) return;
            for (let i = 0; i < N; i++) {
                const p = pose(i, t, view);
                dm.position.set(p.x, p.y, p.z);
                dm.rotation.set(p.rx, 0, p.rz);
                dm.scale.setScalar(Math.max(0.0001, p.s));
                dm.updateMatrix();
                bottom.setMatrixAt(i, dm.matrix); top.setMatrixAt(i, dm.matrix);
            }
            bottom.instanceMatrix.needsUpdate = true; top.instanceMatrix.needsUpdate = true;
        }
        return { group, update, count: N };
    }

    root.StagePop3DCrowd = { build, pose, N, SINK_FROM, SINK_STEP, SINK_DUR, Z };
})(typeof globalThis !== 'undefined' ? globalThis : this);
