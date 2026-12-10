/**
 * 星巡りの刻の3D演出: 部品（星空・3重の真鍮リング・メダリオン・光の粒・環境マップ・時間の進み方）。
 * chrono-3d.js から使う。読み込み時に THREE も DOM も触らない（関数の中でだけ触る）。
 * 光はすべて通常合成のやわらかいスプライト（中心から外へなめらかに 0 へ消える。加算合成で縁がカクッと切れることはない）。
 * 作った 2D canvas は reg（配列）に入れて返す。後始末で 0x0 にして GPU/メモリを早く手放す。
 */
(function (root) {
    'use strict';

    const RADII = [1.38, 1.18, 0.98]; // 外輪（年）・中輪（20の紋章）・内輪（13の音）
    const MEDAL_R = 0.9, MEDAL_T = 0.14;
    const BRASS = 0xd6b26b, CHAMPAGNE = 0xf2dfa8, SILVER = 0xeef4ff;
    const TAU = Math.PI * 2;
    // 3重の輪の動き: gyro = 直径まわりに回る半回転の数（最後は正面を向く）、tilt = 最初の傾き（x）、orbit = 光の粒が軌道を回る周回数
    const RING_MOTION = [
        { gyro: 2, tilt: 1.05, spin: 1.5, orbit: 1, knobs: 4, tube: 0.022 },
        { gyro: -3, tilt: -0.62, spin: 2.2, orbit: 2, knobs: 20, tube: 0.02 },
        { gyro: 4, tilt: 0.85, spin: 3.0, orbit: 3, knobs: 13, tube: 0.018 }
    ];

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);

    // ---- 色 ----
    const parseHex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const lum = (rgb) => (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
    /** 紋章の色（result.accent）→ 中輪の光の粒の色。暗い色（黒KINなど）は白へ寄せて、背景に沈まないようにする */
    function beadColor(accent) {
        const rgb = parseHex(accent);
        if (!rgb) return CHAMPAGNE;
        const k = lum(rgb) < 0.45 ? 0.55 : 0.12; // 暗いほど強く白へ寄せる
        const c = rgb.map((v) => Math.round(v + (255 - v) * k));
        return (c[0] << 16) | (c[1] << 8) | c[2];
    }

    // ---- 時間の進み方: 0〜1.8 秒は加速、1.8〜3.0 秒は減速して 3.0 秒でぴたりと止まる（角速度 = sin(π u^1.357) の積分を 0〜1 にしたもの） ----
    const WARP_N = 240;
    let warpTable = null;
    function warpAt(u) {
        if (!warpTable) {
            warpTable = [0];
            for (let i = 1; i <= WARP_N; i++) {
                const a = (i - 0.5) / WARP_N;
                warpTable.push(warpTable[i - 1] + Math.sin(Math.PI * Math.pow(a, 1.357)));
            }
            const total = warpTable[WARP_N];
            warpTable = warpTable.map((v) => v / total);
        }
        const x = c01(u) * WARP_N, i = Math.min(WARP_N - 1, Math.floor(x));
        return warpTable[i] + (warpTable[i + 1] - warpTable[i]) * (x - i);
    }
    /** 3.0 秒より後のごくゆっくりした回転量（なめらかに立ち上がる）。t = 秒 */
    function postSpin(t) { return t <= 3 ? 0 : (t < 3.6 ? (t - 3) * (t - 3) / 1.2 : t - 3.3); }

    // ---- 2D canvas・テクスチャ ----
    function newCanvas(w, h, reg) {
        const cv = root.document.createElement('canvas');
        cv.width = w; cv.height = h;
        if (reg) reg.push(cv);
        return cv;
    }
    function canvasTexture(w, h, draw, reg) {
        const cv = newCanvas(w, h, reg);
        draw(cv.getContext('2d'));
        const t = new root.THREE.CanvasTexture(cv);
        t.colorSpace = root.THREE.SRGBColorSpace;
        return t;
    }
    /** 中心から外へなめらかに 0 へ消える丸い光。rgb = '255,244,214'、peak = 中心の濃さ、pow = 消え方 */
    function softTexture(rgb, peak, pow, reg) {
        return canvasTexture(128, 128, (g) => {
            const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
            for (let i = 0; i <= 20; i++) { const r = i / 20; gr.addColorStop(r, 'rgba(' + rgb + ',' + (peak * Math.pow(1 - r * r, pow)).toFixed(3) + ')'); }
            g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        }, reg);
    }
    const beadTexture = (reg) => softTexture('255,255,255', 1, 2.6, reg);   // 色は SpriteMaterial.color で付ける
    const veilTexture = (reg) => softTexture('255,246,222', 0.6, 2.4, reg); // 白金のやわらかい光（中心でも半透明。平らな円盤に見えないように）
    const starTexture = (reg) => softTexture('255,255,255', 1, 3.2, reg);   // 星粒（Points）の丸い芯
    function solidTexture(color, reg) { return canvasTexture(4, 4, (g) => { g.fillStyle = color; g.fillRect(0, 0, 4, 4); }, reg); }
    function streakTexture(reg) { // 光沢の筋（斜めの帯。中央だけ白く、両端はなめらかに消える）
        return canvasTexture(256, 256, (g) => {
            g.translate(128, 128); g.rotate(0.5);
            const gr = g.createLinearGradient(-50, 0, 50, 0);
            gr.addColorStop(0, 'rgba(255,244,214,0)'); gr.addColorStop(0.5, 'rgba(255,244,214,.9)'); gr.addColorStop(1, 'rgba(255,244,214,0)');
            g.fillStyle = gr; g.fillRect(-50, -400, 100, 800);
        }, reg);
    }

    // ---- 後始末 ----
    function disposeTree(obj) {
        obj.traverse((o) => {
            if (o.geometry && !o.isSprite) o.geometry.dispose();
            const m = o.material;
            if (!m) return;
            (Array.isArray(m) ? m : [m]).forEach((mm) => {
                ['map', 'emissiveMap', 'alphaMap', 'envMap'].forEach((k) => { if (mm[k] && mm[k].dispose) mm[k].dispose(); });
                mm.dispose();
            });
        });
    }

    /** 真鍮に映り込ませる、暗い天文台の擬似スタジオ（濃紺の空に暖色と白銀のソフトボックス）。戻り値は envMap 用のテクスチャ */
    function makeEnv(THREE, renderer, extras) {
        const s = new THREE.Scene();
        s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0a1030, side: THREE.BackSide })));
        [[0xfff0d2, 7, [0, 7, 3], 7, 3], [0xffe2a8, 5, [-7, 2, 4], 3, 5], [0xdce8ff, 4, [7, 1, 3], 2.5, 5], [0xfff6e4, 3, [0, -2, 8], 7, 1.5], [0xffd890, 3, [-3, -6, -3], 5, 2]].forEach((d) => {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(d[3], d[4]), new THREE.MeshBasicMaterial({ color: new THREE.Color(d[0]).multiplyScalar(d[1]), side: THREE.DoubleSide }));
            m.position.set(d[2][0], d[2][1], d[2][2]); m.lookAt(0, 0, 0); s.add(m);
        });
        const pm = new THREE.PMREMGenerator(renderer);
        let rt;
        try { rt = pm.fromScene(s, 0.04); } finally { pm.dispose(); disposeTree(s); } // 失敗しても一時の場面は残さない
        extras.push(rt);
        return rt.texture;
    }

    // ---- 部品 ----
    /** 星空: 奥行きのある細かい星粒と、少数の大きめの星。白銀とシャンパンゴールド。円錐状（奥ほど広く）に置く。回転は呼び出し側 */
    function buildStars(THREE, small, tex) {
        const group = new THREE.Group();
        const rnd = (a, b) => a + Math.random() * (b - a);
        const silver = new THREE.Color(SILVER), gold = new THREE.Color(CHAMPAGNE);
        const make = (n, size, bright) => {
            const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) {
                const z = rnd(-15, 2), rmax = (10 - z) * 0.5, r = Math.sqrt(Math.random()) * rmax, a = rnd(0, TAU);
                pos[i * 3] = Math.cos(a) * r * 1.8; pos[i * 3 + 1] = Math.sin(a) * r; pos[i * 3 + 2] = z;
                const c = Math.random() < 0.7 ? silver : gold, k = bright * rnd(0.45, 1);
                col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
            const mat = new THREE.PointsMaterial({ map: tex, size, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 1, depthWrite: false });
            const pts = new THREE.Points(geo, mat);
            pts.frustumCulled = false;
            group.add(pts);
            return mat;
        };
        const fine = make(small ? 360 : 640, 0.16, 0.9), big = make(small ? 22 : 44, 0.42, 1);
        return { group, fine, big };
    }

    /**
     * 3重の真鍮リング。各リングは pivot（回転の軸。Euler は ZXY: 直径まわりの回転 → 傾き → 画面の中での回転）に、
     * 細い輪（Torus）・小さな目盛りの玉・縁の細いレールを載せ、光の粒（bead = 色つきのやわらかい光 + 白い芯）を軌道に乗せる。
     * 戻り値 = { group, rings: [{ pivot, bead, r, m }] }
     */
    function buildRings(THREE, env, glow, accent) {
        const group = new THREE.Group(), rings = [];
        const beadCols = [CHAMPAGNE, beadColor(accent), SILVER];
        RADII.forEach((r, i) => {
            const m = RING_MOTION[i];
            const pivot = new THREE.Group();
            pivot.rotation.order = 'ZXY';
            const metal = new THREE.MeshStandardMaterial({ color: BRASS, metalness: 0.82, roughness: 0.26, envMap: env, envMapIntensity: 1.1 });
            pivot.add(new THREE.Mesh(new THREE.TorusGeometry(r, m.tube, 20, 160), metal));
            const rail = new THREE.Mesh(new THREE.TorusGeometry(r, 0.007, 10, 160), metal);
            rail.position.z = 0.055; pivot.add(rail);
            const knobG = new THREE.SphereGeometry(i === 0 ? 0.05 : 0.028, 12, 10);
            for (let k = 0; k < m.knobs; k++) {
                const a = k * TAU / m.knobs, kn = new THREE.Mesh(knobG, metal);
                kn.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); pivot.add(kn);
            }
            const bead = new THREE.Group();
            const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: beadCols[i], transparent: true, depthWrite: false, toneMapped: false }));
            halo.scale.set(0.34, 0.34, 1);
            const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }));
            core.scale.set(0.1, 0.1, 1);
            bead.add(halo, core); pivot.add(bead);
            group.add(pivot);
            rings.push({ pivot, bead, r, m });
        });
        return { group, rings };
    }

    /**
     * メダリオン: 厚みのある円盤（側面と縁はアンティーク真鍮）。表は文字入りの絵（frontTex）。
     * 材質はすべて transparent: true のまま opacity で出し入れする（途中で切り替えると再コンパイルが走るため）。
     * 戻り値 = { group, front, frontMat, brass, sheen, fadeMats }。fadeMats は出現のときに opacity をそろえて動かす材質
     */
    function buildMedal(THREE, env, frontTex, streak) {
        const R = MEDAL_R, T = MEDAL_T, group = new THREE.Group();
        const brass = new THREE.MeshStandardMaterial({ color: 0xc9a255, metalness: 0.8, roughness: 0.3, envMap: env, envMapIntensity: 1.1, transparent: true, opacity: 0 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, T, 72, 1, false), brass);
        body.rotation.x = Math.PI / 2;
        const ring = new THREE.TorusGeometry(R, 0.03, 12, 72);
        const r1 = new THREE.Mesh(ring, brass), r2 = new THREE.Mesh(ring, brass);
        r1.position.z = T / 2; r2.position.z = -T / 2;
        // 表は鏡面を持たない材質（Lambert）にして、濃紺が白く浮かないようにする。明るさは emissive で足して下絵の色（真鍮・濃紺）をそのまま出す。ツヤは動くライトと光沢の筋で足す
        const frontMat = new THREE.MeshLambertMaterial({ map: frontTex, color: 0xd0d0d0, emissive: 0xffffff, emissiveMap: frontTex, emissiveIntensity: 0.35, toneMapped: false, transparent: true, opacity: 0 });
        const front = new THREE.Mesh(new THREE.CircleGeometry(R * 0.995, 72), frontMat);
        front.position.z = T / 2 + 0.004;
        const sheen = new THREE.Mesh(new THREE.CircleGeometry(R * 0.99, 72), new THREE.MeshBasicMaterial({ map: streak, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        sheen.position.z = T / 2 + 0.01; sheen.renderOrder = 5;
        group.add(body, r1, r2, front, sheen);
        return { group, front, frontMat, brass, sheen, fadeMats: [brass, frontMat] };
    }

    /** 誕生の瞬間にふわっと広がる星屑（小さなやわらかい粒）。group の scale と material.opacity は呼び出し側 */
    function buildDust(THREE, tex) {
        const n = 56, pos = new Float32Array(n * 3), group = new THREE.Group();
        for (let i = 0; i < n; i++) {
            const a = Math.random() * TAU, r = 0.7 + Math.random() * 0.8;
            pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = Math.sin(a) * r; pos[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const mat = new THREE.PointsMaterial({ map: tex, color: 0xfff1c8, size: 0.13, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
        const pts = new THREE.Points(geo, mat);
        pts.frustumCulled = false;
        group.add(pts);
        group.visible = false;
        return { group, mat };
    }

    root.StageChronoParts = {
        warpAt, postSpin, beadColor, softTexture, beadTexture, veilTexture, starTexture, solidTexture, streakTexture,
        disposeTree, makeEnv, buildStars, buildRings, buildMedal, buildDust, newCanvas,
        RADII, MEDAL_R, MEDAL_T, RING_MOTION, TAU
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
