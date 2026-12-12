/**
 * 星巡りの刻: Three.js の3D演出（場面・動き・待機・後始末）。指揮・音・年号カウンター・フォールバックは chrono.js。
 * 部品は chrono-3d-parts.js（StageChronoParts）、20の目印・13の目盛りは chrono-3d-marks.js（StageChronoMarks）、
 * 時刻から姿勢を返す動きの設計は chrono-3d-motion.js（StageChronoMotion）、メダリオン表面の絵は chrono-3d-face.js（StageChronoFace）。
 * 読み込み時に THREE も DOM も触らない（isSupported / play の中でだけ触る）。
 * 総時間 7000ms は performance.now() 基準（フレームが落ちても終わる時刻は変わらない）。
 * 流れ（約7秒の3幕）: 0〜2.0 第1幕 年（斜め上から少し引いて、星空が流れ、3本のリングが交差して回る。2.0 に外輪がカチッと止まる）→
 *       2.0〜3.4 第2幕 紋章（中輪の20の目印を光が走り、あなたの紋章で止まって灯る。3.4 に中輪がカチッ）→
 *       3.4〜4.6 第3幕 音（内輪の13の目盛りが1つずつ灯り、あなたの音の数で止まる。4.6 に内輪がカチッ）→
 *       4.6〜4.85 3本が正面で重なり、カメラが正面へ回り込んでぐっと寄る → 4.85〜5.2 溜め（星空も光も止まる）→
 *       5.2 白金のやわらかい光の中からメダリオンが浮かぶ（それまで文字は一瞬も見えない）→ 6.0 動くライトが真鍮をなぞる → 7.0 待機。
 * opts.onHold が渡されたときは、7000ms で閉じずに「タップして鑑定結果を見る」の待機に入る（tarot-3d-hold.js を使い回す）。
 * opts.onTime(t) は毎フレーム、演出の経過秒を渡す（年号カウンターを動かす）。待機中もメダリオンと外輪は静かに浮遊し、ポインターに合わせて傾く。
 */
(function (root) {
    'use strict';

    const DURATION = 7000;
    const T = (root.StageChronoMotion && root.StageChronoMotion.T) || { year: 0, crest: 2.0, tone: 3.4, align: 4.6, hush: 4.85, birth: 5.2, glow: 6.0, hold: 7.0 }; // 秒
    const HOLD_LABEL = 'タップして鑑定結果を見る', HOLD_CLASS = 'ch-hold-btn';
    const FOV = 34;
    const NEED_W = 3.55, NEED_H = 4.0; // 演出エリアに最低これだけ（ワールド単位）映す。外輪の直径は約 2.8（余白を残し、カメラが寄ってもはみ出さないように）。細い画面は幅で、横長は高さで決まる
    const PUSH_MIN = 2.98;            // カメラが最も寄ったとき、演出エリアの狭いほうに映す幅（外輪の直径 約 2.86 より少し広く）
    const LOOK_Y = -0.3;               // 見る点を下げて絵を上へ寄せる（下に年号カウンターと待機ボタンの場所をあける）
    const TILT_X = 0.34, TILT_Y = 0.26; // 待機中の傾きの最大（ラジアン）
    const MAX_PIXELS = 2.5e6;          // canvas の画素数の上限
    const IDLE_S = 30;                 // 待機がこれより長く続いたら、描画を間引く（4フレームに1回。勝手には進めない）

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);
    const lerp = (a, b, k) => a + (b - a) * k;
    const smooth = (k) => { k = c01(k); return k * k * (3 - 2 * k); };
    const outCubic = (k) => 1 - Math.pow(1 - c01(k), 3);
    function abortError() {
        const E = root.StageEffects;
        if (E && typeof E.abortError === 'function') return E.abortError();
        const e = new Error('aborted'); e.name = 'AbortError'; return e;
    }

    let glProbe = null; // 文脈が取れるかの結果（true のときだけ覚える）
    function isSupported() {
        try {
            if (!root.THREE || !root.StageChronoTextures || !root.StageChronoParts || !root.StageChronoMarks || !root.StageChronoMotion || !root.StageChronoFace || !root.document) return false;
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

    function play(opts) {
        const { stageEl, result, signal, onPhase } = opts;
        return new Promise((resolve, reject) => {
            const THREE = root.THREE, doc = root.document, P = root.StageChronoParts, F = root.StageChronoFace, tex = root.StageChronoTextures, M = root.StageChronoMotion, MK = root.StageChronoMarks;
            const extras = []; // dispose() を持つ GPU 側の物（環境マップの render target など）
            const flat = [];   // 自分で作った 2D canvas（後始末で 0x0 にする）
            const startedAt = performance.now(); // 経過時間はずっとこれ基準（準備に使った時間も差し引かれる）
            const tick = () => new Promise((r) => setTimeout(r, 0)); // 重い段の間に挟む。入力（スキップ）を受け付けるため
            let renderer = null, scene = null, camera = null, raf = 0, safety = 0, disposed = false, settled = false, canvas = null, compiling = null, drawn = false;
            // 待機（タップして結果へ）。onHold があるときだけ。無ければ 7000ms（DURATION）で終わる
            const wantHold = typeof opts.onHold === 'function' && !!root.StageTarotHold;
            let holding = false, holdCtl = null, holdT0 = 0, leaveTimer = 0;
            const tilt = { x: 0, y: 0 }, tiltS = { x: 0, y: 0 }; // 目標の傾き / なめらかに追従した傾き（-1〜1）

            function beginHold() {
                if (holding || settled || disposed) return;
                holding = true;
                holdT0 = (performance.now() - startedAt) / 1000;
                try { opts.onHold(); } catch (e) { /* 通知の失敗で止めない */ }
                try {
                    holdCtl = root.StageTarotHold.create({ container: stageEl, signal, label: HOLD_LABEL, btnClass: HOLD_CLASS, onTilt: (x, y) => { tilt.x = x; tilt.y = y; } });
                    holdCtl.promise.then((how) => { if (how !== 'abort' && !settled) leave(); });
                } catch (e) { finish(); } // 待機の部品が作れなければ、固まらずに結果へ進む（onHold は通知済みで、打ち切りは外れている）
            }
            function leave() { // 天球儀をふわっと消してから終わる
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
                root.removeEventListener('scroll', onResize);
                signal.removeEventListener('abort', onAbort);
                try { if (canvas) canvas.removeEventListener('webglcontextlost', onLost); } catch (e) { /* noop */ }
                flat.forEach((c) => { c.width = c.height = 0; });
                if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
                const r = renderer, sc = scene;
                scene = null; renderer = null;
                const freeGpu = () => {
                    try { if (sc) P.disposeTree(sc); } catch (e) { /* 後始末の失敗で止めない */ }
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
            // （待機ありのときは、最初のフレームを描いていれば終わらせずに待機へ。まだなら空の待機にせず、従来どおり終わって結果へ）
            safety = setTimeout(() => { if (wantHold && drawn) beginHold(); else finish(); }, Math.max(0, DURATION + 30 - (performance.now() - startedAt)));

            (async () => {
                const imgP = F.loadImage(tex.medallion, signal).catch(() => null); // 読めなければ代わりの絵に文字だけ描く
                const fontsP = F.loadFonts(result);
                canvas = doc.createElement('canvas');
                canvas.className = 'ch3d-canvas';
                canvas.setAttribute('aria-hidden', 'true');
                stageEl.appendChild(canvas);
                renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
                renderer.setClearColor(0x000000, 0); // 背景は透明（後ろに天文台の背景が見える）
                renderer.toneMapping = THREE.ACESFilmicToneMapping;
                renderer.toneMappingExposure = 0.95;
                renderer.outputColorSpace = THREE.SRGBColorSpace;
                canvas.addEventListener('webglcontextlost', onLost);
                scene = new THREE.Scene();
                camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
                const tanH = Math.tan(FOV * Math.PI / 360);
                let camDist = 9, aspect = 1, visW = 4, visH = 6, topY = 3, room = 2, pushK = 0.85;
                layout = function () {
                    const r = stageEl.getBoundingClientRect();
                    const ws = Math.max(1, r.width || stageEl.clientWidth || 360), hs = Math.max(1, r.height || stageEl.clientHeight || 600);
                    const left = r.left || 0, top = r.top || 0;
                    // canvas は画面（viewport）いっぱいに広げる。演出エリアの端で星や光が四角く切れて見えないように。
                    // viewport の外へは出さない（はみ出すとページの高さが伸びて、縦スクロールが出てしまう）。位置は演出エリアからの相対
                    const W = Math.max(1, doc.documentElement.clientWidth || root.innerWidth || ws), H = Math.max(1, doc.documentElement.clientHeight || root.innerHeight || hs);
                    // 画素数の上限（約250万）。大きい画面・高DPRでは解像度を落として軽くする
                    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (W * H))));
                    renderer.setSize(W, H, false);
                    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
                    canvas.style.left = (-left) + 'px'; canvas.style.top = (-top) + 'px';
                    const needH = Math.max(NEED_H, NEED_W * (hs / ws)); // 3重のリングが演出エリアに収まる高さ
                    camDist = (needH * (H / hs)) / (2 * tanH);
                    pushK = clamp(PUSH_MIN / Math.min(needH, needH * ws / hs), 0.78, M.HOLDK); // 寄ったときも、狭いほうの幅にリングが収まる距離
                    aspect = W / H;
                    camera.aspect = aspect; camera.updateProjectionMatrix();
                    // 絵の中心を、画面の真ん中ではなく演出エリアの真ん中に置く
                    const dx = left + ws / 2 - W / 2, dy = top + hs / 2 - H / 2;
                    camera.setViewOffset(W, H, -dx, -dy, W, H);
                    visH = 2 * tanH * camDist; visW = visH * aspect;
                    topY = visH * (0.5 + dy / H); // 画面の上端が、原点の高さから見て何単位上か
                    room = Math.max(0.5, Math.min(topY, visH - topY, visW * (0.5 + dx / W), visW * (0.5 - dx / W))); // 原点から画面の端までの近さ（光の大きさの上限）
                };
                layout();
                root.addEventListener('resize', onResize);
                root.addEventListener('orientationchange', onResize);
                root.addEventListener('scroll', onResize, { passive: true });
                await tick(); // 段ごとに入力を受け付ける（スキップ）。abort なら finish 済みなので抜ける
                if (settled) return;

                // ---- 光と環境 ----
                let env = null;
                try { env = P.makeEnv(THREE, renderer, extras); } catch (e) { env = null; }
                scene.add(new THREE.AmbientLight(0xdfe8ff, 0.55));
                const key = new THREE.DirectionalLight(0xfff0d8, 2.0); key.position.set(-3, 5, 4);
                const fill = new THREE.DirectionalLight(0xcfe0ff, 0.6); fill.position.set(4, 1, 3);
                const sweep = new THREE.PointLight(0xfff0cf, 26, 0, 2); // 動くライト（真鍮のベゼルと盤面をなぞってきらっとさせる）
                scene.add(key, fill, sweep);
                await tick();
                if (settled) return;

                // ---- 星空・リング・メダリオン・光 ----
                const small = (doc.documentElement.clientWidth || 400) < 520 || (root.navigator && root.navigator.hardwareConcurrency <= 4);
                const starTex = P.starTexture(flat), beadTex = P.beadTexture(flat), veilTex = P.veilTexture(flat);
                const stars = P.buildStars(THREE, small, starTex);
                scene.add(stars.group);
                const art = new THREE.Group(); // リングとメダリオン（待機中は一緒に傾く）
                const crestN = MK.crestOf(result.key), toneN = MK.toneOf(result.key); // あなたの紋章（1〜20）・音（1〜13）。KIN 番号でなければ null（止まらずに一周して消える）
                const crestIdx = crestN === null ? null : crestN - 1;
                const mk = MK.build(THREE, beadTex, crestIdx, P.beadColor(result.accent)); // 中輪の20の目印・内輪の13の目盛り（リングの上に載せる。あなたの紋章は result.accent の色で灯る）
                const rg = P.buildRings(THREE, env, beadTex, result.accent, [null, mk.crest.group, mk.tone.group]);
                art.add(rg.group);
                const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
                const ph = P.solidTexture('#0d1736', flat); // 文字入りの絵ができるまでの仮の濃紺（最初から map を持たせ、差し替えで再コンパイルさせない）
                const md = P.buildMedal(THREE, env, ph, P.streakTexture(flat));
                md.group.visible = false; // 3.0 秒より前は、文字を一瞬も見せない
                art.add(md.group);
                scene.add(art);
                const veil = new THREE.Sprite(new THREE.SpriteMaterial({ map: veilTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
                veil.position.z = -0.5; veil.renderOrder = 0;
                scene.add(veil);
                const dust = P.buildDust(THREE, starTex);
                art.add(dust.group);
                await tick();
                if (settled) return;
                // 3.0 秒に初めて出るもの（メダリオン・星屑）も先にコンパイルしておく（ここでは全部 visible）。待っている間も入力を受け付ける
                md.group.visible = true; dust.group.visible = true;
                compiling = (typeof renderer.compileAsync === 'function' ? renderer.compileAsync(scene, camera) : Promise.resolve(renderer.compile(scene, camera))).then(() => {}, () => {});
                await compiling;
                compiling = null;
                if (settled) return;
                md.group.visible = false; dust.group.visible = false;

                // ---- 文字入りの表面を裏で作って差し替える ----
                Promise.all([imgP, fontsP]).then((r) => {
                    if (disposed) return;
                    const t = new THREE.CanvasTexture(F.drawFront(r[0], result, flat));
                    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
                    renderer.initTexture(t); // GPU への転送を 3.0 秒の前に済ませる
                    md.frontMat.map = t; md.frontMat.emissiveMap = t;
                    ph.dispose();
                }).catch((e) => { if (!disposed && !(e && e.name === 'AbortError')) console.warn('[stage] chrono medallion texture failed', e); });

                // ---- 毎フレーム ----
                const phases = [[T.year, 'year'], [T.crest, 'crest'], [T.tone, 'tone'], [T.align, 'align'], [T.hush, 'hush'], [T.birth, 'birth'], [T.glow, 'glow']];
                let pi = 0, lastT = 0;
                const crestLv = new Array(MK.CREST_N).fill(0), toneLv = new Array(MK.TONE_N).fill(0);

                function update(t) {
                    const dt = Math.max(0, t - lastT); lastT = t;
                    // フレームが飛んで複数の phase を一度に越えたときも全部通知する。最後の1つだけ latest=true（音は latest だけ鳴らす）
                    const fired = [];
                    while (pi < phases.length && t >= phases[pi][0]) { fired.push(phases[pi][1]); pi++; }
                    fired.forEach((name, i) => { if (onPhase) { try { onPhase(name, i === fired.length - 1); } catch (e) { /* 音の失敗で止めない */ } } });
                    if (opts.onTime) { try { opts.onTime(Math.min(t, DURATION / 1000)); } catch (e) { /* 年号の失敗で止めない */ } }
                    const kh = holding ? c01((t - holdT0) / 0.8) : 0; // 待機に入ってからの立ち上がり
                    if (holding) { const a = Math.min(1, dt * 4.5); tiltS.x += (tilt.x - tiltS.x) * a; tiltS.y += (tilt.y - tiltS.y) * a; }
                    const hk = M.hush(t);                              // 溜め（1 のあいだ、きらめきも脈打ちも止める）
                    const kk = c01((t - (T.birth + 0.6)) / 0.5);       // 誕生のあとの、ゆるい揺れの立ち上がり

                    // ---- 星空: 反時計回り。奥から手前へ流れてくる（ワープ感）。溜めの間は一歩も動かない ----
                    stars.group.rotation.z = M.starAngle(t);
                    stars.group.position.z = M.starZ(t);
                    stars.fine.opacity = 0.8 + 0.2 * Math.sin(t * 2.3) * (1 - hk); stars.big.opacity = 0.85 + 0.15 * Math.sin(t * 1.4 + 1) * (1 - hk);

                    // ---- 3重のリング: 立体的に交差しながら回り、外輪 → 中輪 → 内輪の順に「カチッ」と正面に収まる。収まる瞬間に小さく光る ----
                    rg.rings.forEach((rr, i) => {
                        const p = M.ringPose(i, t), f = M.flash(i, t);
                        rr.pivot.rotation.set(p.x, p.y, p.z);
                        rr.bead.position.set(Math.cos(p.bead) * rr.r, Math.sin(p.bead) * rr.r, 0);
                        rr.metal.emissiveIntensity = 0.7 * f;
                        const hs = 0.34 * (1 + 1.1 * f); rr.halo.scale.set(hs, hs, 1);
                    });
                    // ---- 20の紋章の目印（光が走ってあなたの紋章で止まる）・13の音の目盛り（あなたの音の数まで灯る） ----
                    const calm = 1 - hk;
                    MK.crestLevels(t, crestIdx, crestLv);
                    mk.crest.apply(t, crestLv, crestIdx === null ? -1 : crestIdx, 1 + (0.6 * MK.crestPulse(t) + 0.07 * Math.sin(t * 2.4) * kk) * calm);
                    MK.toneLevels(t, toneN === null ? null : toneN, toneLv);
                    mk.tone.apply(t, toneLv, toneN === null ? -1 : toneN - 1, 1 + (MK.tonePulse(t, toneN) - 1) * calm + 0.07 * Math.sin(t * 2.4) * kk * calm);

                    // ---- メダリオン: 5.2 秒の溜めのあと、白金の光が広がる中から静かに浮かぶ（5.3〜6.0）。それまで文字は一瞬も見えない ----
                    const u = (t - (T.birth + 0.1)) / 0.7, e = outCubic(u), k = smooth(u); // 光が立ち上がった直後（5.3）から、6.0 までかけて浮かび上がる
                    md.group.visible = t >= T.birth;
                    md.fadeMats.forEach((mm) => { mm.opacity = k; });
                    md.group.scale.setScalar(lerp(0.9, 1, e));
                    md.group.position.z = lerp(-0.25, 0, e);
                    md.group.rotation.set(Math.sin(t * 0.7) * 0.03 * kk + tiltS.y * TILT_Y * 0.4 * kh, lerp(0.5, 0, e) + Math.sin(t * 0.9) * 0.06 * kk + tiltS.x * TILT_X * 0.4 * kh, Math.sin(t * 1.1) * 0.02 * kk);
                    art.position.y = Math.sin(t * 1.3) * 0.04 * kk;
                    art.rotation.set(tiltS.y * TILT_Y * kh, tiltS.x * TILT_X * kh, 0);

                    // ---- カメラ: 斜め上から少し引いて始まり、4.6〜4.85 に正面へ回り込んでぐっと寄る。溜めは静止。誕生のあと待機の距離へ ----
                    const cp = M.camPose(t, pushK), sh = M.shake(t), d = camDist * cp.k, ce = Math.cos(cp.el);
                    camera.position.set(Math.sin(cp.az) * ce * d + sh.x + Math.sin(t * 0.5) * 0.08 * kk, LOOK_Y + Math.sin(cp.el) * d + sh.y, Math.cos(cp.az) * ce * d);
                    camera.lookAt(0, LOOK_Y, 0);

                    // ---- 白金のやわらかい光（背後）と星屑 ----
                    const pulse = smooth((t - T.birth) / 0.15) * (1 - smooth((t - (T.birth + 0.2)) / 0.7)); // 誕生の光は 5.2 から一気に立ち上がり、5.35 に最も明るく、6.1 に消える（溜めの間は出さない）
                    const vs = Math.min(1.88 * room * cp.k, 3.2 + pulse * 1.8); // 見えている範囲の内側に収める（端で切れない）
                    veil.scale.set(vs, vs, 1);
                    veil.material.opacity = 0.92 * pulse;
                    const du = (t - T.birth) / 1.0;
                    dust.group.visible = du > 0 && du < 1;
                    dust.group.scale.setScalar(lerp(0.5, 1.7, outCubic(du)));
                    dust.mat.opacity = 0.9 * Math.sin(Math.PI * c01(du)) * (1 - smooth(du));

                    // ---- 動くライトと光沢の筋（6.0 秒から1回なぞる。待機中はポインターに追従） ----
                    const s = c01((t - T.glow) / 1.0);
                    const sweepX = lerp(-3.4, 3.4, smooth(s));
                    sweep.position.set(holding ? lerp(sweepX, tiltS.x * 3.2, kh) : sweepX, 1.4 - tiltS.y * 1.2 * kh, 3.2);
                    sweep.intensity = 26 * (holding ? 1 : lerp(0.5, 1, smooth((t - T.birth) / 0.8)));
                    if (holding) {
                        md.sheen.material.map.offset.x = clamp(-tiltS.x * 0.5 + 0.25 * Math.sin(t * 0.45), -0.7, 0.7);
                        md.sheen.material.opacity = k * kh * (0.05 + 0.25 * Math.min(1, Math.hypot(tiltS.x, tiltS.y)));
                    } else {
                        md.sheen.material.map.offset.x = 0.8 - 1.6 * s;
                        md.sheen.material.opacity = (t >= T.glow - 0.2 && s < 1) ? 0.5 * Math.sin(Math.PI * s) * k : 0;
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
                        update(holding ? t : Math.min(t, DURATION / 1000)); // 待機中は t を止めない（浮遊が動き続ける）
                        renderer.render(scene, camera);
                        drawn = true;
                    } catch (e) { finish(e); return; }
                    if (!holding && t * 1000 >= DURATION) { finish(); return; }
                    raf = root.requestAnimationFrame(frame);
                }
                frame();
            })().catch((e) => finish(e));
        });
    }

    root.StageChrono3D = { isSupported, play, DURATION, HOLD_LABEL, HOLD_CLASS, T };
})(typeof globalThis !== 'undefined' ? globalThis : this);
