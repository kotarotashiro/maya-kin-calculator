/**
 * 星灯りタロット: Three.js の3D演出（場面・動き・後始末）。
 * 指揮とフォールバックは tarot.js。ここは「3Dで流す」ことだけを受け持つ。
 * カードの絵づくりは tarot-3d-face.js（StageTarotFace）、動きの設計は tarot-3d-motion.js（StageTarotMotion。時刻表 T もここ）、
 * 飾りの4枚と光の板は tarot-3d-deck.js、金粉・火花・残光は tarot-3d-dust.js。読み込み時に THREE も DOM も触らない（isSupported / play の中でだけ触る）。
 * 総時間 7000ms は performance.now() 基準（フレームが落ちても終わる時刻は変わらない）。
 * 流れ: 第1幕 切る（裏向きの5枚が扇形に浮かび、ゆっくり入れ替わる）→ 選ぶ（真ん中の1枚が前へ・ほかは闇へ沈む）→ 第2幕 満ちる（金粉が渦を巻いて吸い込まれ、裏の模様が下から灯る）→
 *       溜め（4.6〜4.95。すべて静止）→ 第3幕 めくる（表が初めて見える。金の残光と火花）→ 余韻（光沢の筋）→ 待機。表は溜めが終わるまで描かれない。
 * opts.onHold が渡されたときは、7000ms で閉じずに「タップして鑑定結果を見る」の待機に入る（tarot-3d-hold.js）。
 * 待機中もカードは静かに浮遊し、ポインターに合わせてごくわずかに傾く。抜けるときは 450ms でフェードアウト。
 */
(function (root) {
    'use strict';

    const DURATION = 7000;
    const CARD_W = 2.0, CARD_H = 3.0, CARD_D = 0.045;
    const FIT_H = 0.72, FIT_W = 0.78; // 演出エリアに対するカードの高さ・幅の割合の上限
    const FOV = 38;
    const TILT_MAX = 0.095; // 待機中の傾きの最大（ラジアン。約5.4度）
    const IDLE_S = 30;      // 待機がこれより長く続いたら、描画を間引く（4フレームに1回。勝手には進めない）

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);

    function abortError() {
        const E = root.StageEffects;
        if (E && typeof E.abortError === 'function') return E.abortError();
        const e = new Error('aborted'); e.name = 'AbortError'; return e;
    }

    let glProbe = null; // 文脈が取れるかの結果（true のときだけ覚える）
    function isSupported() {
        try {
            if (!root.THREE || !root.StageTarotTextures || !root.StageTarotFace || !root.document) return false;
            if (!root.StageTarotMotion || !root.StageTarotDeck || !root.StageTarotDust) return false; // 動き・飾り・金粉の部品が無ければ軽い演出に回す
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

    /** 場面の物を全部 dispose する。主役と飾りで共用している Geometry・Material・Texture は、1つにつき1回だけ */
    function disposeTree(obj) {
        const seen = new Set();
        const once = (x) => { if (!x || seen.has(x)) return false; seen.add(x); return true; };
        obj.traverse((o) => {
            if (o.geometry && !o.isSprite && once(o.geometry)) o.geometry.dispose();
            const m = o.material;
            if (!m) return;
            (Array.isArray(m) ? m : [m]).forEach((mm) => {
                if (!once(mm)) return;
                ['map', 'emissiveMap', 'alphaMap', 'envMap'].forEach((k) => { if (mm[k] && mm[k].dispose && once(mm[k])) mm[k].dispose(); });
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
            const M = root.StageTarotMotion, T = M && M.T;
            const tex = root.StageTarotTextures;
            const extras = []; // dispose() を持つ GPU 側の物（render target など）
            const flat = [];   // 自分で作った 2D canvas（後始末で 0x0 にする）
            const startedAt = performance.now(); // 経過時間はずっとこれ基準（準備に使った時間も差し引かれる）
            const tick = () => new Promise((r) => setTimeout(r, 0)); // 重い段の間に挟む。入力（スキップ）を受け付けるため
            let renderer = null, scene = null, camera = null, raf = 0, safety = 0, disposed = false, settled = false, canvas = null, compiling = null, drawn = false;
            // 待機（タップして結果へ）。onHold があるときだけ。無ければ従来どおり 7000ms で終わる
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
                } catch (e) { finish(); } // 待機の部品が作れなければ、固まらずに結果へ進む（onHold は通知済みで、打ち切りは外れている）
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
            // （待機ありのときは、最初のフレームを描いていれば終わらせずに待機へ。まだ1枚も描いていなければ、空の待機にせず従来どおり終わって結果へ）
            safety = setTimeout(() => { if (wantHold && drawn) beginHold(); else finish(); }, Math.max(0, DURATION + 30 - (performance.now() - startedAt)));

            (async () => {
                // 裏面の画像だけ待ってすぐ始める。表面は裏で作り、めくる（4.95 秒）までに差し替える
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
                let fan = { dx: 0.6, k: 1.3 }; // 扇の席の間隔と、扇が収まる引き（layout が画面に合わせて決める）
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
                    fan = M.fitFan(needH * W / hs); // 描ける幅（canvas の幅＝画面の幅）に収める。細い画面では扇を狭め、引きを足す（5枚が切れない）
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

                // ---- カード（厚み＋金の小口）。主役の1枚と飾りの4枚は、ジオメトリ・裏の画像・環境マップを共用する ----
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
                const cardGeo = new THREE.BoxGeometry(CARD_W, CARD_H, CARD_D);
                const card = new THREE.Mesh(cardGeo, [side, side, side, side, backMat, frontMat]);
                const pivot = new THREE.Group();
                pivot.add(card);
                scene.add(pivot);
                const mats = [side, backMat, frontMat];
                const deck = root.StageTarotDeck.createDecoys(THREE, { geo: cardGeo, backTex, env }); // 飾りの4枚（裏面だけ。表面は持たない）
                scene.add(deck.group);
                const mainFx = root.StageTarotDeck.createMainFx(THREE, F, { card, backTex, flat }); // 裏の模様が下から灯る帯・金の縁

                // 光沢の筋（表面＝カードの -Z 側のすぐ手前。カードと同じ大きさなのではみ出さない）
                const streakTex = F.streakTexture(flat);
                const streak = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W, CARD_H), new THREE.MeshBasicMaterial({ map: streakTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
                streak.position.z = -(CARD_D / 2 + 0.003);
                streak.rotation.y = Math.PI;
                card.add(streak);

                // ---- 金粉・火花・残光 ----
                const small = (doc.documentElement.clientWidth || 400) < 520 || (root.navigator && root.navigator.hardwareConcurrency <= 4);
                const fx = root.StageTarotDust.create({ THREE, scene, F, flat, small });
                await tick();
                if (settled) return;
                // めくる瞬間に初めて出るものも先にコンパイルしておく（ここでは全部 visible）。待っている間も入力を受け付ける
                compiling = (typeof renderer.compileAsync === 'function' ? renderer.compileAsync(scene, camera) : Promise.resolve(renderer.compile(scene, camera))).then(() => {}, () => {});
                await compiling;
                compiling = null;
                if (settled) return;

                // ---- 表面（文字入り）を裏で作って差し替える。差し替えても、めくる（T.flip）まで表の面は描かない ----
                Promise.all([frontP, fontsP]).then((r) => {
                    if (disposed) return;
                    const t = new THREE.CanvasTexture(F.drawFront(r[0], result, flat));
                    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
                    renderer.initTexture(t); // GPU への転送をめくる前に済ませる
                    frontMat.map = t; frontMat.emissiveMap = t;
                    frontPh.dispose();
                }).catch((e) => { if (!disposed && !(e && e.name === 'AbortError')) console.warn('[stage] tarot front texture failed', e); });

                // ---- 毎フレーム ----
                const phases = [[0, 'shuffle'], [T.pick, 'pick'], [T.gather, 'gather'], [T.hush, 'hush'], [T.flip, 'flip'], [T.linger, 'linger'], [T.shimmer, 'shimmer']];
                let pi = 0, lastT = 0;

                function update(t) {
                    const dt = Math.max(0, t - lastT); lastT = t;
                    // フレームが飛んで複数の phase を一度に越えたときも全部通知する。最後の1つだけ latest=true
                    // （tarot.js は、見せ場の音＝選ぶ・めくる瞬間は latest でなくても鳴らし、それ以外の音は latest だけ鳴らす）
                    const fired = [];
                    while (pi < phases.length && t >= phases[pi][0]) { fired.push(phases[pi][1]); pi++; }
                    fired.forEach((name, i) => { if (onPhase) { try { onPhase(name, i === fired.length - 1); } catch (e) { /* 音の失敗で止めない */ } } });
                    // カードの濃さ。表の面はめくる（T.flip）まで描かない（材質ごと隠す。回転の向きに頼らない）
                    const ap = M.appear(t);
                    mats.forEach((m) => { m.opacity = ap; if (ap >= 1 && m.transparent) m.transparent = false; });
                    frontMat.visible = t >= T.flip;
                    // 待機中: ポインターへの傾き（なめらかに追従）と、呼吸するような微浮遊。kh は待機に入ってからの立ち上がり
                    const kh = holding ? c01((t - holdT0) / 0.8) : 0;
                    if (holding) { const a = Math.min(1, dt * 4.5); tiltS.x += (tilt.x - tiltS.x) * a; tiltS.y += (tilt.y - tiltS.y) * a; }
                    const p = M.mainPose(t, fan.dx);
                    if (holding) { p.y += Math.sin(t * 1.1) * 0.065 * kh; p.ry += tiltS.x * TILT_MAX * kh; p.rx += tiltS.y * TILT_MAX * kh; }
                    pivot.position.set(p.x, p.y, p.z);
                    pivot.rotation.set(p.rx, p.ry, p.rz);
                    pivot.scale.setScalar(p.sc);
                    deck.update(t, fan.dx);
                    // カメラ
                    const cp = M.camPose(t, fan.k);
                    camera.position.set(cp.x, cp.y, camDist * cp.k);
                    camera.lookAt(0, 0, 0);
                    // 光（ゆらぎの時計 td は溜めのあいだ止まる）。満ちるほど金の光が強まり、めくる瞬間に瞬く
                    const td = M.clockOf(t), pull = M.pull(t);
                    const flash = Math.max(0, 1 - Math.abs(t - (T.burst + 0.15)) / 0.45);
                    gold.position.set(
                        Math.sin(td * 1.9) * 2.4 * (1 - kh) + tiltS.x * 2.6 * kh,
                        (1.0 + Math.cos(td * 1.4) * 1.2) * (1 - kh) + (0.4 - tiltS.y * 2) * kh, 2.4); // 光の通り道は真ん中より上（真下を通ると、裏の模様の真ん中が白く飛ぶ）
                    gold.intensity = 38 * (1 + 0.5 * c01(pull) + 1.6 * flash);
                    // 裏の模様が下から上へ灯る・金の縁
                    const lit = mainFx.update(t);
                    backMat.emissiveIntensity = 0.2 + 0.12 * lit.sweep; // 全体の明るさは控えめに上げるだけ（下から上へ登る帯は、deck の光の板が見せる）
                    // 金粉（渦を巻いて吸い込まれる → 溜めで静止 → 散る）・火花・残光
                    fx.stepDust(t, ap, camDist * cp.k, tanH, aspect);
                    fx.stepBurst(t, camera.position.z, tanH, aspect);
                    // 光沢の筋（余韻の終盤に1回）
                    const s = c01((t - T.shimmer) / 0.8);
                    streak.visible = t >= T.flip;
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
                        drawn = true;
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
