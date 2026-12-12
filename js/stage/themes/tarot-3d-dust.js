/**
 * 星灯りタロットの3D演出: 金粉（奥の細かい粒＋手前のやわらかい大粒）・めくる瞬間の火花・金色の残光。
 * 金粉は、満ちるあいだ（3.0〜4.6 秒）に渦を巻いてカードのまわりへ吸い込まれ、溜め（4.6〜4.95）は一歩も動かず、
 * めくったあと（5.25）に外へ散る。動きの量は tarot-3d-motion.js（pull・swirl・clockOf）が決める。
 * 飾りは金系の粒だけ。広く薄い残光は通常合成（加算だと canvas の alpha が 2 乗になり、薄い所が 8bit で 0 に落ちて縁が切れる）。
 * 読み込み時に THREE も DOM も触らない。作った Geometry / Material / Texture は scene に入れるので、後始末は場面の traverse が受け持つ。
 */
(function (root) {
    'use strict';

    const PALETTE = [0xf6e3a8, 0xe8c872, 0xd9b25f, 0xfff0c4, 0xf1d489]; // 金系だけ
    const CARD_W = 2.0, CARD_H = 3.0;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);
    const lerp = (a, b, k) => a + (b - a) * k;
    const smooth = (k) => { k = c01(k); return k * k * (3 - 2 * k); };
    const outCubic = (k) => 1 - Math.pow(1 - c01(k), 3);
    const rand = (a, b) => a + Math.random() * (b - a);

    /** o = { THREE, scene, F（StageTarotFace）, flat（2D canvas の記録）, small（軽くする） } */
    function create(o) {
        const { THREE, scene, F, flat, small } = o;
        const M = root.StageTarotMotion;
        const dotTex = F.glowTexture([[0, 'rgba(255,240,200,1)'], [0.3, 'rgba(255,224,150,.6)'], [0.65, 'rgba(255,214,130,.1)'], [1, 'rgba(255,214,130,0)']], flat);
        const pal = PALETTE.map((h) => new THREE.Color(h));

        /** 粒の層。near = 手前の大粒（カードの真ん中を避け、左右の周りに散らす。結果の文字・裏の模様に重ならないように） */
        function makeLayer(n, zMin, zMax, size, opacity, near) {
            const items = [];
            for (let i = 0; i < n; i++) {
                const nx = near ? (Math.random() < 0.5 ? -1 : 1) * rand(0.55, 1.1) : rand(-1.1, 1.1);
                items.push({
                    nx, ny: rand(-1.05, 1.05), z: rand(zMin, zMax), s: Math.random(), ph: rand(0, 6.28), w: rand(0.6, 1.5), rt: rand(1.02, 1.38), zr: near ? rand(0.4, 1.0) : rand(-0.3, 0.9),
                    b: 0.25 + 0.75 * Math.pow(Math.random(), 1.4), c: pal[(Math.random() * pal.length) | 0]
                });
            }
            const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
            const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: dotTex, vertexColors: true, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
            pts.frustumCulled = false; pts.renderOrder = 2;
            scene.add(pts);
            return { items, pos, col, geo, n, pts, size };
        }
        const far = makeLayer(small ? 80 : 150, -13, -2, 0.1, 1, false);
        const nearL = makeLayer(small ? 10 : 18, 0.6, 2.2, 0.26, 0.5, true);

        /** v = { td（ゆらぎの時計）, pull, swirl, fade, camDist, tanH, tanA } */
        function stepLayer(L, v) {
            for (let i = 0; i < L.n; i++) {
                const q = L.items[i], dist = v.camDist - q.z, calm = 1 - 0.7 * c01(v.pull);
                // 画面の割合で置いた位置（ゆらぎ付き）を、カードの大きさで測った（楕円の）極座標にして、渦を巻きながら周りの輪へ寄せる
                const ux = (q.nx * dist * v.tanA + Math.sin(v.td * (0.1 + q.s * 0.12) + q.ph) * 0.35 * calm) / (CARD_W / 2);
                const uy = (q.ny * dist * v.tanH + Math.sin(v.td * (0.08 + q.s * 0.1) + q.ph * 1.7) * 0.28 * calm) / (CARD_H / 2);
                const rho = Math.hypot(ux, uy) + 1e-6, phi = Math.atan2(uy, ux) + q.w * v.swirl;
                const r = lerp(rho, Math.min(rho, q.rt), v.pull);
                L.pos[i * 3] = Math.cos(phi) * r * (CARD_W / 2);
                L.pos[i * 3 + 1] = Math.sin(phi) * r * (CARD_H / 2);
                L.pos[i * 3 + 2] = lerp(q.z, q.zr, c01(v.pull)); // 吸い込まれるほど、カードのまわり（奥行きもカードの近く）に集まる
                const k = q.b * (0.55 + 0.45 * Math.sin(v.td * (0.8 + q.s * 1.6) + q.ph * 3)) * (1 + 0.9 * c01(v.pull)) * v.fade;
                L.col[i * 3] = q.c.r * k; L.col[i * 3 + 1] = q.c.g * k; L.col[i * 3 + 2] = q.c.b * k;
            }
            L.geo.attributes.position.needsUpdate = true;
            L.geo.attributes.color.needsUpdate = true;
        }

        // めくる瞬間のごく控えめな金の火花
        const NB = small ? 26 : 40;
        const bpos = new Float32Array(NB * 3), bcol = new Float32Array(NB * 3), bvel = [];
        for (let i = 0; i < NB; i++) {
            const a = rand(0, Math.PI * 2), sp = rand(1.5, 6);
            bvel.push([Math.cos(a) * sp, Math.sin(a) * sp, rand(-0.5, 1.2)]);
            const c = pal[(Math.random() * pal.length) | 0]; bcol.set([c.r, c.g, c.b], i * 3);
        }
        const burstGeo = new THREE.BufferGeometry();
        burstGeo.setAttribute('position', new THREE.BufferAttribute(bpos, 3));
        burstGeo.setAttribute('color', new THREE.BufferAttribute(bcol, 3));
        const burst = new THREE.Points(burstGeo, new THREE.PointsMaterial({ size: 0.12, map: dotTex, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
        burst.frustumCulled = false; burst.renderOrder = 3;
        scene.add(burst);

        // めくる瞬間だけ、カードの背後にふわっと広がる金色の残光。中心から外へ (1-r²)^2.5 でなめらかに 0 へ（輪の形にも明るい帯にもならない）
        const glowStops = Array.from({ length: 21 }, (_, i) => { const r = i / 20; return [r, 'rgba(255,200,100,' + Math.pow(1 - r * r, 2.5).toFixed(3) + ')']; });
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: F.glowTexture(glowStops, flat), toneMapped: false, transparent: true, depthWrite: false, opacity: 0 }));
        glow.position.z = -0.25; glow.renderOrder = 1;
        scene.add(glow);

        /** 金粉を1フレーム進める */
        function stepDust(t, fade, camDist, tanH, aspect) {
            const v = { td: M.clockOf(t), pull: M.pull(t), swirl: M.swirl(t), fade, camDist, tanH, tanA: tanH * aspect };
            stepLayer(far, v); stepLayer(nearL, v);
            const grow = 1 + 0.9 * c01(v.pull); // 吸い込まれるほど、粒もひとまわり大きく光る
            far.pts.material.size = far.size * grow; nearL.pts.material.size = nearL.size * (1 + 0.4 * c01(v.pull));
        }
        /** 火花と残光を1フレーム進める（めくる瞬間 = M.T.burst から）。camZ = カメラの z */
        function stepBurst(t, camZ, tanH, aspect) {
            const ba = t - M.T.burst;
            burst.visible = ba > 0 && ba < 1.4;
            if (burst.visible) {
                const e = (1 - Math.exp(-2.2 * ba)) / 2.2;
                for (let i = 0; i < NB; i++) { bpos[i * 3] = bvel[i][0] * e; bpos[i * 3 + 1] = bvel[i][1] * e; bpos[i * 3 + 2] = 0.2 + bvel[i][2] * e; }
                burstGeo.attributes.position.needsUpdate = true;
                burst.material.opacity = 0.8 * Math.pow(c01(1 - ba / 1.3), 1.4);
            }
            glow.visible = ba > 0 && ba < 2.3;
            if (glow.visible) {
                const k = outCubic(ba / 1.1);
                const dz = Math.max(0.5, camZ + 0.25);            // カメラから残光までの距離
                const visH = 2 * tanH * dz, visW = visH * aspect; // その奥行きで見えている範囲
                const sc = lerp(0.62, 1, k);
                // カードの周りに広がるが、見えている範囲の 94% を越えない（端で消えきるので切れない）
                glow.scale.set(Math.min(0.94 * visW, CARD_W * 2.3 * sc), Math.min(0.94 * visH, CARD_H * 1.9 * sc), 1);
                glow.material.opacity = 1.0 * smooth(ba / 0.12) * Math.pow(c01(1 - (ba - 0.12) / 2.1), 1.6);
            }
        }
        return { stepDust, stepBurst, far, near: nearL, burst, glow };
    }

    root.StageTarotDust = { create, PALETTE };
})(typeof globalThis !== 'undefined' ? globalThis : this);
