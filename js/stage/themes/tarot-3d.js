/**
 * 星灯りタロット: Three.js の3D演出（場面・動き・後始末）。
 * 指揮とフォールバックは tarot.js。ここは「3Dで流す」ことだけを受け持つ。
 * カードの絵づくりは tarot-3d-face.js（StageTarotFace）。読み込み時に THREE も DOM も触らない（isSupported / play の中でだけ触る）。
 * 総時間 4600ms は performance.now() 基準（フレームが落ちても終わる時刻は変わらない）。
 * 飾りは2つだけ: 金粉（奥の細かい粒＋手前のやわらかい大粒）と、反転の瞬間に背後へ広がる金色の残光。
 * opts.onHold が渡されたときは、4600ms で閉じずに「タップして鑑定結果を見る」の待機に入る（tarot-3d-hold.js）。
 * 待機中もカードは静かに浮遊し、ポインターに合わせてごくわずかに傾く。抜けるときは 450ms でフェードアウト。
 */
(function (root) {
    'use strict';

    const DURATION = 4600;
    const T = { gather: 1.2, flip: 2.1, burst: 2.4, linger: 3.1, shimmer: 3.55 }; // 秒
    const CARD_W = 2.0, CARD_H = 3.0, CARD_D = 0.045;
    const FIT_H = 0.72, FIT_W = 0.78; // 演出エリアに対するカードの高さ・幅の割合の上限
    const FOV = 38;
    const PALETTE = [0xf6e3a8, 0xe8c872, 0xd9b25f, 0xfff0c4, 0xf1d489]; // 金系だけ
    const TILT_MAX = 0.095; // 待機中の傾きの最大（ラジアン。約5.4度）
    const IDLE_S = 30;      // 待機がこれより長く続いたら、描画を間引く（4フレームに1回。勝手には進めない）

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);
    const lerp = (a, b, k) => a + (b - a) * k;
    const smooth = (k) => { k = c01(k); return k * k * (3 - 2 * k); };
    const outCubic = (k) => 1 - Math.pow(1 - c01(k), 3);
    const inOutCubic = (k) => { k = c01(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
    const outBack = (k, s) => { k = c01(k); const c3 = s + 1; return 1 + c3 * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2); };
    const rand = (a, b) => a + Math.random() * (b - a);
    /** [[秒, 値], ...] を滑らかにつなぐ */
    function keyf(kf, t) {
        if (t <= kf[0][0]) return kf[0][1];
        for (let i = 1; i < kf.length; i++) {
            if (t <= kf[i][0]) return lerp(kf[i - 1][1], kf[i][1], smooth((t - kf[i - 1][0]) / (kf[i][0] - kf[i - 1][0])));
        }
        return kf[kf.length - 1][1];
    }

    function abortError() {
        const E = root.StageEffects;
        if (E && typeof E.abortError === 'function') return E.abortError();
        const e = new Error('aborted'); e.name = 'AbortError'; return e;
    }

    let glProbe = null; // 文脈が取れるかの結果（true のときだけ覚える）
    function isSupported() {
        try {
            if (!root.THREE || !root.StageTarotTextures || !root.StageTarotFace || !root.document) return false;
            if (glProbe) return true;
            const c = root.document.createElement('canvas');
            const o = { failIfMajorPerformanceCaveat: true }; // ソフトウェア描画の端末は軽い演出に回す
            const gl = c.getContext('webgl2', o) || c.getContext('webgl', o);
            if (!gl) return false;
            const lose = gl.getExtension && gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext(); // 調べただけの文脈はすぐ手放す
            glProbe = true;
            return true;
        } catch (e) { return false; }
    }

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

    /** 金属の小口に映り込ませる、小さな擬似スタジオ環境 */
    function makeEnv(THREE, renderer, extras) {
        const s = new THREE.Scene();
        s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0b1030, side: THREE.BackSide })));
        [[0xffe2a0, 6, [4, 3, 5]], [0xb9a8ff, 3, [-5, 2, -3]], [0xffffff, 4, [0, 6, 2]], [0xffd98a, 3, [-4, -3, 4]]].forEach((d) => {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(d[0]).multiplyScalar(d[1]), side: THREE.DoubleSide }));
            m.position.set(d[2][0], d[2][1], d[2][2]); m.lookAt(0, 0, 0); s.add(m);
        });
        const pm = new THREE.PMREMGenerator(renderer);
        const rt = pm.fromScene(s, 0.04);
        pm.dispose(); disposeTree(s);
        extras.push(rt);
        return rt.texture;
    }

    function play(opts) {
        const { stageEl, result, signal, onPhase } = opts;
        return new Promise((resolve, reject) => {
            const THREE = root.THREE, doc = root.document, F = root.StageTarotFace;
            const tex = root.StageTarotTextures;
            const extras = []; // dispose() を持つ GPU 側の物（render target など）
            const flat = [];   // 自分で作った 2D canvas（後始末で 0x0 にする）
            const startedAt = performance.now(); // 経過時間はずっとこれ基準（準備に使った時間も差し引かれる）
            const tick = () => new Promise((r) => setTimeout(r, 0)); // 重い段の間に挟む。入力（スキップ）を受け付けるため
            let renderer = null, scene = null, camera = null, raf = 0, safety = 0, disposed = false, settled = false, canvas = null, compiling = null;
            // 待機（タップして結果へ）。onHold があるときだけ。無ければ従来どおり 4600ms で終わる
            const wantHold = typeof opts.onHold === 'function' && !!root.StageTarotHold;
            let holding = false, holdCtl = null, holdT0 = 0, leaveTimer = 0;
            const tilt = { x: 0, y: 0 }, tiltS = { x: 0, y: 0 }; // 目標の傾き / なめらかに追従した傾き（-1〜1）

            function beginHold() {
                if (holding || settled || disposed) return;
                holding = true;
                holdT0 = (performance.now() - startedAt) / 1000;
                try { opts.onHold(); } catch (e) { /* 通知の失敗で止めない */ }
                try {
                    holdCtl = root.StageTarotHold.create({ container: stageEl, signal, onTilt: (x, y) => { tilt.x = x; tilt.y = y; } });
                    holdCtl.promise.then((how) => { if (how !== 'abort' && !settled) leave(); });
                } catch (e) { finish(); } // 待機の部品が作れなければ、固まらずに結果へ進む（onHold は通知済みで、5秒の打ち切りは外れている）
            }
            function leave() { // カードをふわっと消してから終わる
                const ms = root.StageTarotHold.LEAVE_MS;
                if (canvas) { canvas.style.transition = 'opacity ' + ms + 'ms ease'; canvas.style.opacity = '0'; }
                leaveTimer = setTimeout(() => finish(), ms);
            }

            function onResize() {
                if (disposed || !renderer) return;
                layout();
                try { renderer.render(scene, camera); } catch (e) { /* 次のフレームで描く */ } // setSize で消えた絵をすぐ戻す
            }
            function dispose() {
                if (disposed) return;
                disposed = true;
                if (raf) root.cancelAnimationFrame(raf);
                clearTimeout(safety); clearTimeout(leaveTimer);
                if (holdCtl) holdCtl.dispose();
                root.removeEventListener('resize', onResize);
                root.removeEventListener('orientationchange', onResize);
                signal.removeEventListener('abort', onAbort);
                try { if (canvas) canvas.removeEventListener('webglcontextlost', onLost); } catch (e) { /* noop */ }
                flat.forEach((c) => { c.width = c.height = 0; });
                if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
                const r = renderer, sc = scene;
                scene = null; renderer = null;
                const freeGpu = () => {
                    try { if (sc) disposeTree(sc); } catch (e) { /* 後始末の失敗で止めない */ }
                    extras.forEach((x) => { try { x.dispose(); } catch (e) { /* noop */ } });
                    try { if (r) { r.dispose(); r.forceContextLoss(); } } catch (e) { /* noop */ }
                };
                if (!compiling) { freeGpu(); return; }
                // compileAsync の確認が走っている間に Material を捨てると、その確認が例外を出す。終わるまで（最長500ms）待つ
                let done = false;
                const go = () => { if (!done) { done = true; freeGpu(); } };
                compiling.then(go, go); setTimeout(go, 500);
            }
            function finish(err) {
                if (settled) return;
                settled = true;
                dispose();
                if (err) reject(err); else resolve();
            }
            function onAbort() { finish(abortError()); }
            function onLost(e) { if (e && e.preventDefault) e.preventDefault(); finish(new Error('webglcontextlost')); }
            let layout = () => {};

            if (signal.aborted) { finish(abortError()); return; }
            signal.addEventListener('abort', onAbort, { once: true });
            // 保険: 最初の await より前に張る。準備が長引いても、rAF が止まっても、約 DURATION で終わらせる
            // （待機ありのときは、場面ができていれば終わらせずに待機へ。できていなければ従来どおり終わる）
            safety = setTimeout(() => { if (wantHold && renderer && scene) beginHold(); else finish(); }, Math.max(0, DURATION + 30 - (performance.now() - startedAt)));

            (async () => {
                // 裏面の画像だけ待ってすぐ始める。表面は裏で作り、反転までに差し替える
                const backP = F.loadImage(tex.back, signal);
                const frontP = F.loadImage(tex.front, signal).catch(() => null); // 読めなければ紙色の地に文字だけ描く
                const fontsP = F.loadFonts(result);
                const backImg = await backP;
                if (settled) return;

                canvas = doc.createElement('canvas');
                canvas.className = 'tr3d-canvas';
                canvas.setAttribute('aria-hidden', 'true');
                stageEl.appendChild(canvas);
                renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
                renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
                renderer.setClearColor(0x000000, 0);
                renderer.toneMapping = THREE.ACESFilmicToneMapping;
                renderer.toneMappingExposure = 1.1;
                renderer.outputColorSpace = THREE.SRGBColorSpace;
                canvas.addEventListener('webglcontextlost', onLost);
                scene = new THREE.Scene();
                camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
                const tanH = Math.tan(FOV * Math.PI / 360);
                let camDist = 9, aspect = 1;
                layout = function () {
                    const r = stageEl.getBoundingClientRect();
                    const ws = Math.max(1, r.width || stageEl.clientWidth || 360), hs = Math.max(1, r.height || stageEl.clientHeight || 600);
                    // 縁で粒が切れて見えないよう、演出エリアより少し大きく描く。ただし画面（viewport）の外へは出さない
                    // （はみ出すとページの高さが伸びて、縦スクロールが出てしまう）
                    const vh = doc.documentElement.clientHeight || root.innerHeight || (hs + 160);
                    const ext = Math.max(0, Math.min(80, r.top || 0, vh - (r.bottom || hs)));
                    const W = Math.max(ws, doc.documentElement.clientWidth || root.innerWidth || ws), H = hs + 2 * ext;
                    renderer.setSize(W, H, false);
                    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
                    const needH = Math.max(CARD_H / FIT_H, (CARD_W / FIT_W) * (hs / ws));
                    camDist = (needH * (H / hs)) / (2 * tanH);
                    aspect = W / H;
                    camera.aspect = aspect; camera.updateProjectionMatrix();
                };
                layout();
                root.addEventListener('resize', onResize);
                root.addEventListener('orientationchange', onResize);

                // ---- 光 ----
                scene.add(new THREE.AmbientLight(0x8a90c8, 0.45));
                const gold = new THREE.PointLight(0xffd98a, 38, 0, 2);
                const rim = new THREE.PointLight(0x9fa4ff, 70, 0, 2);
                rim.position.set(-3.5, 3, -2.5);
                scene.add(gold, rim);
                await tick(); // 段ごとに入力を受け付ける（スキップ）。abort なら finish 済みなので抜ける
                if (settled) return;

                // ---- カード（厚み＋金の小口） ----
                let env = null;
                try { env = makeEnv(THREE, renderer, extras); } catch (e) { env = null; }
                await tick();
                if (settled) return;
                const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
                const mk = (c, m, r, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, metalness: m, roughness: r, envMap: env, transparent: true, opacity: 0 }, o));
                const side = mk(0xe8c872, 0.85, 0.25, { envMapIntensity: 1.3, emissive: 0x4a3508 });
                const backTex = new THREE.Texture(backImg);
                backTex.colorSpace = THREE.SRGBColorSpace; backTex.anisotropy = aniso; backTex.needsUpdate = true;
                const backMat = mk(0xffffff, 0.3, 0.4, { map: backTex, envMapIntensity: 0.6, emissive: 0xffffff, emissiveMap: backTex, emissiveIntensity: 0.3 });
                // 表面の絵ができるまでは仮の紙色。最初から map を持たせ、差し替えで再コンパイルが起きないようにする
                const frontPh = F.solidTexture(F.PAPER, flat);
                const frontMat = mk(0xffffff, 0.1, 0.65, { map: frontPh, envMapIntensity: 0.35, emissive: 0xffffff, emissiveMap: frontPh, emissiveIntensity: 0.1 }); // 明るい紙: 少しマットに
                const card = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, CARD_H, CARD_D), [side, side, side, side, backMat, frontMat]);
                const pivot = new THREE.Group();
                pivot.add(card);
                scene.add(pivot);
                const mats = [side, backMat, frontMat];

                // 光沢の筋（表面＝カードの -Z 側のすぐ手前。カードと同じ大きさなのではみ出さない）
                const streakTex = F.streakTexture(flat);
                const streak = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W, CARD_H), new THREE.MeshBasicMaterial({ map: streakTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
                streak.position.z = -(CARD_D / 2 + 0.003);
                streak.rotation.y = Math.PI;
                card.add(streak);

                // ---- 金粉（奥の細かい粒 + 手前のやわらかい大粒）。ゆっくり漂い、溜めの間だけ中心へ少し寄る ----
                const small = (doc.documentElement.clientWidth || 400) < 520 || (root.navigator && root.navigator.hardwareConcurrency <= 4);
                const dotTex = F.glowTexture([[0, 'rgba(255,240,200,1)'], [0.3, 'rgba(255,224,150,.6)'], [0.65, 'rgba(255,214,130,.1)'], [1, 'rgba(255,214,130,0)']], flat);
                const pal = PALETTE.map((h) => new THREE.Color(h));
                function makeDust(n, zMin, zMax, size, opacity, outward) {
                    const items = [];
                    for (let i = 0; i < n; i++) {
                        // 手前の大粒はカードの真ん中を避け、周りに散らす（結果の文字に重ならないように）
                        const side = outward && Math.random() < 0.75 ? (Math.random() < 0.5 ? -1 : 1) * rand(0.55, 1.1) : rand(-1.1, 1.1);
                        items.push({ nx: side, ny: rand(-1.05, 1.05), z: rand(zMin, zMax), s: Math.random(), ph: rand(0, 6.28), b: 0.25 + 0.75 * Math.pow(Math.random(), 1.4), c: pal[(Math.random() * pal.length) | 0] });
                    }
                    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
                    const geo = new THREE.BufferGeometry();
                    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
                    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
                    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: dotTex, vertexColors: true, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
                    pts.frustumCulled = false; pts.renderOrder = 2;
                    scene.add(pts);
                    return { items, pos, col, geo, n };
                }
                const dustFar = makeDust(small ? 70 : 130, -13, -2, 0.1, 1, false);
                const dustNear = makeDust(small ? 10 : 18, 0.6, 2.2, 0.26, 0.5, true);
                function stepDust(L, t, G, fade, tanA) {
                    for (let i = 0; i < L.n; i++) {
                        const q = L.items[i], dist = camDist - q.z, pull = 1 - 0.2 * G;
                        L.pos[i * 3] = (q.nx * dist * tanA + Math.sin(t * (0.1 + q.s * 0.12) + q.ph) * 0.35) * pull;
                        L.pos[i * 3 + 1] = (q.ny * dist * tanH + Math.sin(t * (0.08 + q.s * 0.1) + q.ph * 1.7) * 0.28) * pull;
                        L.pos[i * 3 + 2] = q.z;
                        const k = q.b * (0.55 + 0.45 * Math.sin(t * (0.8 + q.s * 1.6) + q.ph * 3)) * (1 + 0.6 * c01(G)) * fade;
                        L.col[i * 3] = q.c.r * k; L.col[i * 3 + 1] = q.c.g * k; L.col[i * 3 + 2] = q.c.b * k;
                    }
                    L.geo.attributes.position.needsUpdate = true;
                    L.geo.attributes.color.needsUpdate = true;
                }

                // 反転の瞬間のごく控えめな金の火花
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

                // 反転の瞬間だけ、カードの背後にふわっと広がる金色の残光。中心から外へ単調に消える（輪の形にならない）。
                // 大きさは見えている範囲の内側に収める（canvas の端で切れない）
                // 濃さは中心から外へ (1-r²)^2.5 でなめらかに 0 へ（縁に向かって傾きが滑らかに消えるので、輪郭も明るい帯もできない）
                const glowStops = Array.from({ length: 21 }, (_, i) => { const r = i / 20; return [r, 'rgba(255,200,100,' + Math.pow(1 - r * r, 2.5).toFixed(3) + ')']; });
                const glow = new THREE.Sprite(new THREE.SpriteMaterial({
                    map: F.glowTexture(glowStops, flat), toneMapped: false, // 色を金のまま保つ（灰色っぽくならない）
                    // 加算ではなく通常の合成: 加算だと canvas の alpha が a の2乗になり、薄い所が 8bit で 0 に落ちて、輪郭がくっきり「切れて」見える
                    transparent: true, depthWrite: false, opacity: 0
                }));
                glow.position.z = -0.25; glow.renderOrder = 1;
                scene.add(glow);
                await tick();
                if (settled) return;
                // 反転の瞬間に初めて出るものも先にコンパイルしておく（ここでは全部 visible）。待っている間も入力を受け付ける
                compiling = (typeof renderer.compileAsync === 'function' ? renderer.compileAsync(scene, camera) : Promise.resolve(renderer.compile(scene, camera))).then(() => {}, () => {});
                await compiling;
                compiling = null;
                if (settled) return;

                // ---- 表面（文字入り）を裏で作って差し替える ----
                Promise.all([frontP, fontsP]).then((r) => {
                    if (disposed) return;
                    const t = new THREE.CanvasTexture(F.drawFront(r[0], result, flat));
                    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
                    renderer.initTexture(t); // GPU への転送を反転の前に済ませる
                    frontMat.map = t; frontMat.emissiveMap = t;
                    frontPh.dispose();
                }).catch((e) => { if (!disposed && !(e && e.name === 'AbortError')) console.warn('[stage] tarot front texture failed', e); });

                // ---- 毎フレーム ----
                const phases = [[0, 'descend'], [T.gather, 'gather'], [T.flip, 'flip'], [T.linger, 'linger'], [T.shimmer, 'shimmer']];
                let pi = 0, lastT = 0;
                const camK = [[0, 1.1], [T.gather, 1.05], [T.flip, 0.92], [T.burst, 0.92], [T.linger, 1.05], [DURATION / 1000, 1.0]];

                function update(t) {
                    const dt = Math.max(0, t - lastT); lastT = t;
                    // フレームが飛んで複数の phase を一度に越えたときも全部通知する。最後の1つだけ latest=true（音は latest だけ鳴らす）
                    const fired = [];
                    while (pi < phases.length && t >= phases[pi][0]) { fired.push(phases[pi][1]); pi++; }
                    fired.forEach((name, i) => { if (onPhase) { try { onPhase(name, i === fired.length - 1); } catch (e) { /* 音の失敗で止めない */ } } });
                    // カードの姿勢
                    const fade = c01(t / 0.5);
                    mats.forEach((m) => { m.opacity = fade; if (fade >= 1 && m.transparent) m.transparent = false; });
                    const d = outCubic(t / T.gather);
                    const g = inOutCubic((t - T.gather) / (T.flip - T.gather));
                    const p = c01((t - T.flip) / (T.linger - T.flip));
                    const l = Math.max(0, t - T.linger);
                    // 待機中: ポインターへの傾き（なめらかに追従）と、呼吸するような微浮遊。kh は待機に入ってからの立ち上がり
                    const kh = holding ? c01((t - holdT0) / 0.8) : 0;
                    if (holding) { const a = Math.min(1, dt * 4.5); tiltS.x += (tilt.x - tiltS.x) * a; tiltS.y += (tilt.y - tiltS.y) * a; }
                    const ryA = -0.36 + 0.04 * Math.sin(Math.min(t, T.gather) * 1.3);
                    let px = 0, py = Math.sin(t * 1.5) * 0.07 * (1 - c01(l)), pz = -5.5 * (1 - d) - 0.5 * g;
                    let rx = -0.2 * (1 - g) - 0.05 * g, ry = lerp(ryA, -0.1, g), rz = 0.1 * (1 - g);
                    if (t >= T.gather && t < T.flip) { const j = 0.014 * g * (0.4 + Math.sin(t * 9) * 0.1); px = Math.sin(t * 83) * j; py += Math.cos(t * 71) * j; }
                    if (t >= T.flip) {
                        const u = p * 0.65 + smooth(p) * 0.35;
                        ry = lerp(-0.1, Math.PI, outBack(u, 1.8));
                        rz = Math.sin(Math.PI * p) * 0.22 * (1 - 0.3 * p);
                        rx = -0.05 * (1 - p);
                        pz = lerp(-0.5, 0, outCubic(p));
                    }
                    if (l > 0) { const k = c01(l / 0.5); ry = Math.PI + Math.sin(l * 2.4) * 0.045 * k; rx = Math.sin(l * 1.9) * 0.02 * k; rz = 0; pz = Math.sin(l * 2.2) * 0.05 * k; }
                    if (holding) { py += Math.sin(t * 1.1) * 0.065 * kh; ry += tiltS.x * TILT_MAX * kh; rx += tiltS.y * TILT_MAX * kh; }
                    pivot.position.set(px, py, pz);
                    pivot.rotation.set(rx, ry, rz);
                    pivot.scale.setScalar(1 + (l > 0 ? Math.sin(l * 2.2) * 0.006 : 0));
                    // カメラ
                    camera.position.set(Math.sin(t * 0.5) * 0.18, 0.05 + Math.cos(t * 0.4) * 0.05, camDist * keyf(camK, t));
                    camera.lookAt(0, 0, 0);
                    // 光
                    const flash = Math.max(0, 1 - Math.abs(t - 2.55) / 0.45);
                    gold.position.set(
                        Math.sin(t * 1.9) * 2.4 * (1 - kh) + tiltS.x * 2.6 * kh,
                        (0.2 + Math.cos(t * 1.4) * 1.6) * (1 - kh) + (0.4 - tiltS.y * 2) * kh, 2.4);
                    gold.intensity = 38 * (1 + 1.6 * flash);
                    // 金粉: 吸い込み(G:0→1) → 戻る(G:1→-0.12)。待機中も t は進み続けるので、ゆっくり漂い続ける
                    const G = t < T.burst ? inOutCubic((t - T.gather) / (T.flip - T.gather)) : lerp(1, -0.12, outCubic((t - T.burst) / 0.55));
                    const tanA = tanH * aspect;
                    stepDust(dustFar, t, G, fade, tanA);
                    stepDust(dustNear, t, G, fade, tanA);
                    // 反転の瞬間の火花と残光
                    const ba = t - T.burst;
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
                        const dz = Math.max(0.5, camera.position.z + 0.25); // カメラから残光までの距離
                        const visH = 2 * tanH * dz, visW = visH * aspect;   // その奥行きで見えている範囲
                        const sc = lerp(0.62, 1, k);
                        // カードの周りに広がるが、見えている範囲の 94% を越えない（端で消えきるので切れない）
                        glow.scale.set(Math.min(0.94 * visW, CARD_W * 2.3 * sc), Math.min(0.94 * visH, CARD_H * 1.9 * sc), 1);
                        glow.material.opacity = 1.0 * smooth(ba / 0.12) * Math.pow(c01(1 - (ba - 0.12) / 2.1), 1.6);
                    }
                    // 光沢の筋（余韻の終盤に1回）
                    const s = c01((t - T.shimmer) / 0.8);
                    if (holding) { // 待機中: 金の光沢がポインターに追従する（静かなときは、ゆっくり行き来する）
                        streakTex.offset.x = Math.max(-0.7, Math.min(0.7, -tiltS.x * 0.5 + 0.25 * Math.sin(t * 0.45)));
                        streak.material.opacity = kh * (0.14 + 0.32 * Math.min(1, Math.hypot(tiltS.x, tiltS.y)));
                    } else {
                        streakTex.offset.x = 0.8 - 1.6 * s;
                        streak.material.opacity = (t >= T.shimmer && s < 1) ? 0.5 * Math.sin(Math.PI * s) : 0;
                    }
                }

                let idleN = 0;
                function frame() {
                    raf = 0;
                    if (disposed) return;
                    const t = (performance.now() - startedAt) / 1000;
                    if (wantHold && !holding && t * 1000 >= DURATION) beginHold(); // 姿勢は途切れさせず、待機へ続ける
                    if (disposed) return; // beginHold が失敗して終えたとき
                    if (holding && t - holdT0 > IDLE_S && (++idleN & 3)) { raf = root.requestAnimationFrame(frame); return; } // 長い待機: 4フレームに1回だけ描く
                    try {
                        update(holding ? t : Math.min(t, DURATION / 1000)); // 待機中は t を止めない（浮遊・金粉が動き続ける）
                        renderer.render(scene, camera);
                    } catch (e) { finish(e); return; }
                    if (!holding && t * 1000 >= DURATION) { finish(); return; }
                    raf = root.requestAnimationFrame(frame);
                }
                frame();
            })().catch((e) => finish(e));
        });
    }

    root.StageTarot3D = { isSupported, play, DURATION };
})(typeof globalThis !== 'undefined' ? globalThis : this);
