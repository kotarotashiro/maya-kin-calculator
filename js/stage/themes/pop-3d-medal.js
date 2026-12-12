/**
 * ポップガチャの3D演出: 絵づくりと部品（メダルの文字入りテクスチャ・カプセル・メダル・紙吹雪と星・環境マップ・影）。
 * pop-3d.js から使う（tarot-3d-face.js と同じ役割）。読み込み時に THREE も DOM も触らない（関数の中でだけ触る）。
 * 作った 2D canvas は reg（配列）に入れて返す。後始末で 0x0 にして GPU/メモリを早く手放す。
 * 結果の文字は Canvas の fillText だけで描く（HTML は作らない）。
 */
(function (root) {
    'use strict';

    const INDIGO = '#2b2e4a';
    const GOLD = '#e5b94c';
    const FONT = '"Zen Maru Gothic","M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Yu Gothic","Meiryo",sans-serif';
    const CAP_R = 1, MEDAL_R = 0.9, MEDAL_T = 0.16;
    const PEARL = { hex: '#ebe5f5', pill: GOLD, ink: INDIGO, pearl: true };
    const BASE = { red: '#ff4558', yellow: '#ffbb1c', blue: '#1ea7f2' }; // コーラルレッド・サンフラワーイエロー・スカイブルー
    const SPARKS = [0xff5c77, 0xffc928, 0x38b6ff, 0x7ddc6a, 0xb08cff, 0xff9a52];

    function abortError() {
        const E = root.StageEffects;
        if (E && typeof E.abortError === 'function') return E.abortError();
        const e = new Error('aborted'); e.name = 'AbortError'; return e;
    }

    // ---- 色 ----
    const parseHex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    function rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
        let h = 0, s = 0;
        if (d > 0) {
            s = d / (1 - Math.abs(2 * l - 1));
            h = mx === r ? ((g - b) / d + 6) % 6 : (mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
            h *= 60;
        }
        return [h, s, l];
    }
    function hslToHex(h, s, l) {
        const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
        const t = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.min(5, Math.floor(h / 60))];
        return '#' + t.map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
    }
    function mixHex(a, b, k) {
        const p = parseHex(a), q = parseHex(b);
        return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('');
    }
    const lum = (hex) => { const c = parseHex(hex); return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; };

    /** 紋章の色（result.accent）→ ガチャ玉の色。彩度の低い色（白・灰）はパールホワイト＋金の縁 */
    function candyColor(accent) {
        const rgb = parseHex(accent);
        if (!rgb) return PEARL;
        const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]), h = hsl[0];
        if (hsl[1] < 0.22) return PEARL;
        let hex;
        if (h < 22 || h >= 338) hex = BASE.red;
        else if (h >= 38 && h < 70) hex = BASE.yellow;
        else if (h >= 190 && h < 255) hex = BASE.blue;
        else hex = hslToHex(h, 0.8, 0.6);
        return { hex, pill: hex, ink: lum(hex) > 0.6 ? INDIGO : '#ffffff', pearl: false };
    }

    /** 合わせ目・背後の光の色: 玉の色（result.accent 系）を、暖かい白へ半分ほど寄せた色（玉と同じ色のままだと、玉の上で光が見えない）。パールは金 */
    function lightColor(cc) { return cc.pearl ? '#ffd36a' : mixHex(cc.hex, '#fff0b8', 0.55); }

    // ---- 画像・フォント ----
    function loadImage(uri, signal) {
        return new Promise((resolve, reject) => {
            if (signal.aborted) { reject(abortError()); return; }
            const img = new root.Image();
            const onAbort = () => reject(abortError());
            signal.addEventListener('abort', onAbort, { once: true });
            const done = (fn, v) => { signal.removeEventListener('abort', onAbort); fn(v); };
            img.onerror = () => done(reject, new Error('texture image failed'));
            img.onload = () => done(resolve, img);
            img.src = uri;
            if (typeof img.decode === 'function') img.decode().then(() => done(resolve, img), () => { /* onerror/onload に任せる */ });
        });
    }

    function loadFonts(result) {
        const d = root.document;
        if (!d.fonts || typeof d.fonts.load !== 'function') return Promise.resolve();
        const txt = String(result.title) + String(result.subtitle) + String(result.badge);
        let timer = 0;
        const limit = new Promise((r) => { timer = setTimeout(r, 400); }); // 最長400ms。無ければ代替の丸ゴシックで描く
        const load = Promise.all([d.fonts.load('900 80px "Zen Maru Gothic"', txt), d.fonts.load('700 60px "Zen Maru Gothic"', txt)]).catch(() => {});
        return Promise.race([load, limit]).then(() => clearTimeout(timer));
    }

    /** 幅に収まる最大サイズ → 収まらなければ2行（noWrap なら縮めるだけ）→ それでもだめなら最小サイズ（描くとき maxWidth で締める） */
    function fitLines(g, text, family, maxW, maxSize, minSize, noWrap, weight) {
        const chars = Array.from(String(text)), wt = weight || 900;
        const w = (s, size) => { g.font = wt + ' ' + size + 'px ' + family; return g.measureText(s).width; };
        for (let s = maxSize; s >= minSize; s -= 2) if (w(String(text), s) <= maxW) return { size: s, lines: [String(text)] };
        if (!noWrap && chars.length > 1) {
            const mid = Math.ceil(chars.length / 2);
            const a = chars.slice(0, mid).join(''), b = chars.slice(mid).join('');
            for (let s = maxSize; s >= minSize * 0.8; s -= 2) if (Math.max(w(a, s), w(b, s)) <= maxW) return { size: s, lines: [a, b] };
        }
        return { size: minSize, lines: [String(text)] };
    }

    function newCanvas(w, h, reg) {
        const cv = root.document.createElement('canvas');
        cv.width = w; cv.height = h;
        if (reg) reg.push(cv);
        return cv;
    }

    /** 画像が読めなかったときの代わり: 金の縁とクリームの円 */
    function plainMedal(g, W) {
        g.fillStyle = '#fff6dc'; g.fillRect(0, 0, W, W);
        g.fillStyle = '#e8bd45'; g.beginPath(); g.arc(W / 2, W / 2, W * 0.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(W / 2, W / 2, W * 0.385, 0, Math.PI * 2); g.fill();
    }

    /** 表面: 金の縁のメダル画像の中央（クリームの円）に、バッジ・名前・音を描く。img が null なら代わりの絵の上に */
    function drawFront(img, result, cc, reg) {
        const W = 1024, cx = W / 2, cy = W / 2;
        const cv = newCanvas(W, W, reg), g = cv.getContext('2d');
        g.imageSmoothingQuality = 'high';
        if (img) g.drawImage(img, 0, 0, W, W); else plainMedal(g, W);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        const badge = fitLines(g, result.badge, FONT, 420, 64, 28, true);
        const title = fitLines(g, result.title, FONT, 600, 150, 56);
        const sub = fitLines(g, result.subtitle || '', FONT, 560, 54, 28, false, 700);
        const pillH = badge.size * 1.75, titleH = title.lines.length * title.size * 1.16, subH = sub.lines.length * sub.size * 1.2, gap = 38, dotsH = 16;
        let y = cy - (pillH + titleH + subH + dotsH + gap * 3) / 2;
        // バッジ: おもちゃのシールのような丸いラベル（下に少し厚み）
        g.font = '900 ' + badge.size + 'px ' + FONT;
        const pw = Math.min(480, g.measureText(badge.lines[0]).width + badge.size * 1.7), px = cx - pw / 2, r = pillH / 2;
        const pill = (yy) => { g.beginPath(); g.moveTo(px + r, yy); g.arcTo(px + pw, yy, px + pw, yy + pillH, r); g.arcTo(px + pw, yy + pillH, px, yy + pillH, r); g.arcTo(px, yy + pillH, px, yy, r); g.arcTo(px, yy, px + pw, yy, r); g.closePath(); };
        g.fillStyle = mixHex(cc.pill, INDIGO, 0.35); pill(y + 7); g.fill();
        g.fillStyle = cc.pill; pill(y); g.fill();
        g.fillStyle = cc.ink; g.fillText(badge.lines[0], cx, y + pillH / 2 + 2, pw - 20);
        y += pillH + gap;
        // 名前
        g.fillStyle = INDIGO; g.font = '900 ' + title.size + 'px ' + FONT;
        title.lines.forEach((ln, i) => g.fillText(ln, cx, y + title.size * 0.58 + i * title.size * 1.16, 600));
        y += titleH + gap;
        // 飾りの点
        [-1, 0, 1].forEach((k) => { g.fillStyle = k === 0 ? cc.pill : GOLD; g.beginPath(); g.arc(cx + k * 38, y + dotsH / 2, k === 0 ? 8 : 6, 0, Math.PI * 2); g.fill(); });
        y += dotsH + gap;
        // 音
        g.fillStyle = '#4a4e72'; g.font = '700 ' + sub.size + 'px ' + FONT;
        sub.lines.forEach((ln, i) => g.fillText(ln, cx, y + sub.size * 0.6 + i * sub.size * 1.2, 560));
        return cv;
    }

    /** 裏面: サテンゴールドに星 */
    function drawBack(reg) {
        const S = 512, c = S / 2;
        const cv = newCanvas(S, S, reg), g = cv.getContext('2d');
        const gr = g.createRadialGradient(S * 0.4, S * 0.36, 10, c, c, S * 0.55);
        gr.addColorStop(0, '#f8de88'); gr.addColorStop(0.6, GOLD); gr.addColorStop(1, '#c99a2e');
        g.fillStyle = gr; g.fillRect(0, 0, S, S);
        g.strokeStyle = 'rgba(120,80,10,.5)'; g.lineWidth = 6;
        g.beginPath(); g.arc(c, c, S * 0.4, 0, Math.PI * 2); g.stroke();
        g.fillStyle = 'rgba(255,244,200,.85)';
        for (let i = 0; i < 28; i++) { const a = i * Math.PI * 2 / 28; g.beginPath(); g.arc(c + Math.cos(a) * S * 0.455, c + Math.sin(a) * S * 0.455, 5, 0, Math.PI * 2); g.fill(); }
        g.beginPath();
        for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? S * 0.11 : S * 0.27; g[i ? 'lineTo' : 'moveTo'](c + Math.cos(a) * rr, c + Math.sin(a) * rr); }
        g.closePath(); g.fillStyle = '#fff1b8'; g.fill(); g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = '#b9871f'; g.stroke();
        return cv;
    }

    // ---- テクスチャ（光・影・光沢の筋）。中心から外へなめらかに 0 へ消える（縁で切れない） ----
    function canvasTexture(w, h, draw, reg) {
        const t = new root.THREE.CanvasTexture((() => { const cv = newCanvas(w, h, reg); draw(cv.getContext('2d')); return cv; })());
        t.colorSpace = root.THREE.SRGBColorSpace;
        return t;
    }
    function softTexture(rgb, peak, pow, reg) {
        return canvasTexture(128, 128, (g) => {
            const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
            for (let i = 0; i <= 20; i++) { const r = i / 20; gr.addColorStop(r, 'rgba(' + rgb + ',' + (peak * Math.pow(1 - r * r, pow)).toFixed(3) + ')'); }
            g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        }, reg);
    }
    const shadowTexture = (reg) => softTexture('40,32,72', 0.85, 1.7, reg);
    const glowTexture = (reg) => softTexture('255,255,255', 1, 2.2, reg); // 白。色は材質の color で付ける（玉の色に寄せる）
    function solidTexture(color, reg) { return canvasTexture(4, 4, (g) => { g.fillStyle = color; g.fillRect(0, 0, 4, 4); }, reg); }
    function streakTexture(reg) {
        return canvasTexture(256, 256, (g) => {
            g.translate(128, 128); g.rotate(0.5);
            const gr = g.createLinearGradient(-44, 0, 44, 0);
            gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = gr; g.fillRect(-44, -400, 88, 800);
        }, reg);
    }

    // ---- 後始末 ----
    function disposeTree(obj) {
        const seen = new Set(); // 共用している Geometry・Material・Texture を 2 回 dispose しない
        const once = (x) => { if (!x || typeof x.dispose !== 'function' || seen.has(x)) return; seen.add(x); x.dispose(); };
        obj.traverse((o) => {
            if (o.geometry && !o.isSprite) once(o.geometry);
            if (o.isInstancedMesh && typeof o.dispose === 'function') o.dispose();
            const m = o.material;
            if (!m) return;
            (Array.isArray(m) ? m : [m]).forEach((mm) => {
                ['map', 'emissiveMap', 'alphaMap', 'envMap'].forEach((k) => once(mm[k]));
                once(mm);
            });
        });
    }

    /** ツヤの映り込み用の、明るい擬似スタジオ（白いソフトボックス）。戻り値は envMap 用のテクスチャ */
    function makeEnv(THREE, renderer, extras) {
        const s = new THREE.Scene();
        s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), new THREE.MeshBasicMaterial({ color: 0x6c7490, side: THREE.BackSide })));
        [[0xffffff, 9, [0, 7, 3], 6, 3], [0xffffff, 6, [-7, 2, 4], 3, 5], [0xffe6c0, 4, [7, 1, 3], 2.5, 5], [0xd4ebff, 2.5, [0, -1, 8], 7, 1.5], [0xfff0d0, 3, [-3, -5, -4], 5, 2]].forEach((d) => {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(d[3], d[4]), new THREE.MeshBasicMaterial({ color: new THREE.Color(d[0]).multiplyScalar(d[1]), side: THREE.DoubleSide }));
            m.position.set(d[2][0], d[2][1], d[2][2]); m.lookAt(0, 0, 0); s.add(m);
        });
        const pm = new THREE.PMREMGenerator(renderer);
        const rt = pm.fromScene(s, 0.04);
        pm.dispose(); disposeTree(s);
        extras.push(rt);
        return rt.texture;
    }

    // ---- 部品 ----
    /** ガチャ玉: 上=半透明クリア（内と外の2枚）、下=ツヤのキャンディ樹脂、合わせ目=白いリム。leak=合わせ目の光、halo=背後のやわらかい光 */
    function buildCapsule(THREE, env, cc, glow) {
        const R = CAP_R, PI = Math.PI;
        const root3 = new THREE.Group(), top = new THREE.Group(), bot = new THREE.Group();
        const candy = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(cc.hex), roughness: 0.15, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMap: env, envMapIntensity: 0.8, side: THREE.DoubleSide });
        if (cc.pearl) candy.iridescence = 0.85; // パールの虹色の照り（クリーム色の背景に溶けないよう、ほんのり色味と陰影を足す）
        const tint = cc.pearl ? '#ffffff' : mixHex('#ffffff', cc.hex, 0.16);
        const glass = (side, op, ei) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(tint), roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: op, depthWrite: false, side, envMap: env, envMapIntensity: ei });
        const domeG = new THREE.SphereGeometry(R, 56, 28, 0, PI * 2, 0, PI / 2);
        const dIn = new THREE.Mesh(domeG, glass(THREE.BackSide, 0.3, 0.7)), dOut = new THREE.Mesh(domeG, glass(THREE.FrontSide, 0.42, 1.5));
        dIn.renderOrder = 2; dOut.renderOrder = 3;
        const rimMat = cc.pearl
            ? new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.75, roughness: 0.28, envMap: env, envMapIntensity: 1.2 })
            : new THREE.MeshStandardMaterial({ color: 0xfdfbf6, metalness: 0, roughness: 0.28, envMap: env, envMapIntensity: 0.8 });
        const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.985, 0.032, 16, 80), rimMat);
        rim.rotation.x = PI / 2;
        top.add(dIn, dOut, rim);
        bot.add(new THREE.Mesh(new THREE.SphereGeometry(R, 56, 28, 0, PI * 2, PI / 2, PI / 2), candy));
        const lc = new THREE.Color(lightColor(cc)); // 光は玉の色に寄せる（白い glow に色を掛ける）
        const leak = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5), new THREE.MeshBasicMaterial({ map: glow, color: lc, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        leak.position.z = R + 0.03; leak.renderOrder = 4;
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: lc, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        halo.position.z = -0.6; halo.renderOrder = 0;
        root3.add(halo, bot, top, leak);
        return { root: root3, top, bot, leak, halo };
    }

    /** 景品メダル: 厚みのある円盤。側面と縁はサテンゴールド、表は文字入りエナメル、裏は星。sheen=光沢の筋（通常合成の円） */
    function buildMedal(THREE, env, backTex, frontTex, streak) {
        const R = MEDAL_R, T = MEDAL_T, group = new THREE.Group();
        const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.75, roughness: 0.28, envMap: env, envMapIntensity: 1.2 });
        const side = new THREE.Mesh(new THREE.CylinderGeometry(R, R, T, 64, 1, true), gold);
        side.rotation.x = Math.PI / 2;
        const ring = new THREE.TorusGeometry(R, 0.035, 12, 64);
        const r1 = new THREE.Mesh(ring, gold), r2 = new THREE.Mesh(ring, gold);
        r1.position.z = T / 2; r2.position.z = -T / 2;
        const enamel = (map, ei) => // 表と裏は環境の映り込みを切る（明るい環境と強いライトが文字の黒を持ち上げて、色あせて見えるため。明るさは emissive で足して、クリーム色をはっきり出す）。ツヤは動くライトと光沢の筋で出す
             new THREE.MeshPhysicalMaterial({ map, color: 0xb8b8b8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: ei, roughness: 0.55, metalness: 0, envMapIntensity: 0, toneMapped: false });
        const frontMat = enamel(frontTex, 0.16), backMat = enamel(backTex, 0.16);
        const front = new THREE.Mesh(new THREE.CircleGeometry(R * 0.995, 64), frontMat);
        front.position.z = T / 2 + 0.004;
        const back = new THREE.Mesh(new THREE.CircleGeometry(R * 0.995, 64), backMat);
        back.position.z = -(T / 2 + 0.004); back.rotation.y = Math.PI;
        const sheen = new THREE.Mesh(new THREE.CircleGeometry(R * 0.99, 64), new THREE.MeshBasicMaterial({ map: streak, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        sheen.position.z = T / 2 + 0.01; sheen.renderOrder = 5;
        group.add(side, r1, r2, front, back, sheen);
        return { group, frontMat, front, sheen };
    }

    /** 紙吹雪（多色の小片）と小さな立体の星。InstancedMesh。update(τ) τ=弾けてからの秒数。弾けた位置は origin */
    function buildConfetti(THREE, small) {
        const nC = small ? 44 : 72, nS = small ? 10 : 16;
        const group = new THREE.Group(), dm = new THREE.Object3D(), origin = { x: 0, y: 0.2, z: 0.5 };
        const cm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.17, 0.1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), nC);
        const sh = new THREE.Shape();
        for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 0.07 : 0.16; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
        sh.closePath();
        const sm = new THREE.InstancedMesh(new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }), new THREE.MeshStandardMaterial({ metalness: 0.25, roughness: 0.32 }), nS);
        const rnd = (a, b) => a + Math.random() * (b - a);
        const mkItems = (n, mesh, spd, size) => Array.from({ length: n }, (_, i) => {
            mesh.setColorAt(i, new THREE.Color(SPARKS[i % SPARKS.length]));
            const a = rnd(0, Math.PI * 2), sp = rnd(spd[0], spd[1]);
            return { vx: Math.cos(a) * sp, vy: Math.abs(Math.sin(a)) * sp * 0.8 + 2.2, vz: rnd(-1.5, 1.4), w: [rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)], p: [rnd(0, 6), rnd(0, 6), rnd(0, 6)], life: rnd(1.8, 2.8), delay: rnd(0, 0.1), s: rnd(size[0], size[1]) * 0.85 };
        });
        const ci = mkItems(nC, cm, [2, 6.5], [0.8, 1.3]), si = mkItems(nS, sm, [1.8, 5], [0.7, 1.1]);
        const step = (mesh, items, tau) => {
            items.forEach((q, i) => {
                const u = tau - q.delay, k = 1.5;
                if (u < 0 || u > q.life) { dm.scale.setScalar(0); dm.position.set(0, -50, 0); } else {
                    const e = (1 - Math.exp(-k * u)) / k;
                    dm.position.set(origin.x + q.vx * e, origin.y + q.vy * e - 2 * u * u, origin.z + q.vz * e);
                    dm.rotation.set(q.p[0] + q.w[0] * u, q.p[1] + q.w[1] * u, q.p[2] + q.w[2] * u);
                    dm.scale.setScalar(q.s * Math.min(1, (q.life - u) / 0.35, u / 0.06 + 0.2));
                }
                dm.updateMatrix(); mesh.setMatrixAt(i, dm.matrix);
            });
            mesh.instanceMatrix.needsUpdate = true;
        };
        cm.frustumCulled = false; sm.frustumCulled = false;
        group.add(cm, sm);
        group.visible = false;
        return { group, origin, update(tau) { group.visible = tau > 0 && tau < 3; if (group.visible) { step(cm, ci, tau); step(sm, si, tau); } } };
    }

    root.StagePopMedal = {
        candyColor, lightColor, loadImage, loadFonts, fitLines, drawFront, drawBack, shadowTexture, glowTexture, solidTexture, streakTexture,
        disposeTree, makeEnv, buildCapsule, buildMedal, buildConfetti, mixHex, CAP_R, MEDAL_R, MEDAL_T, FONT
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
