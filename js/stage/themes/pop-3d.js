/**
 * ポップガチャ: Three.js の3D演出（場面・動き・後始末）。指揮とフォールバックは pop.js。
 * 部品と絵づくりは pop-3d-medal.js（StagePopMedal）。読み込み時に THREE も DOM も触らない（isSupported / play の中でだけ触る）。
 * 総時間 4200ms は performance.now() 基準（フレームが落ちても終わる時刻は変わらない）。
 * 流れ: 落下・2回バウンド → ガタガタ揺れ（合わせ目から金の光）→ 上下の殻が弾け飛びメダルが飛び出す → 余韻 → 待機。
 * opts.onHold が渡されたときは、4200ms で閉じずに「タップして結果をみる」の待機に入る（tarot-3d-hold.js を使い回す）。
 * 待機中もメダルは静かに浮遊し、ポインターに合わせて傾く。抜けるときは 450ms でフェードアウト。
 */
(function (root) {
    'use strict';

    const DURATION = 4200;
    const T = { land: 0.4, shake: 0.85, shake2: 1.3, shake3: 1.75, open: 2.1, prize: 2.35, linger: 2.9, shimmer: 3.45 }; // 秒
    const HOLD_LABEL = 'タップして結果をみる', HOLD_CLASS = 'pp-hold-btn';
    const FOV = 34;
    const NEED_H = 3.5, NEED_W = 2.8; // 演出エリアに最低これだけ（ワールド単位）映す。細い画面は幅で、横長は高さで決まる
    const LOOK_Y = -0.12;              // 見る点を少し下げて、絵を上へ寄せる（下に待機ボタンの場所をあける）
    const TILT_X = 0.3, TILT_Y = 0.22; // 待機中の傾きの最大（ラジアン）
    const MAX_PIXELS = 2.5e6;               // canvas の画素数の上限
    const IDLE_S = 30;                 // 待機がこれより長く続いたら、描画を間引く（4フレームに1回。勝手には進めない）
    const FINAL = { x: 0, y: 0.14, z: 0.7 }, INNER_Y = 0.18; // 開封前のメダルの高さ。裏（星の面）を向けて、玉の下半分に半分ほど収める
    const PRE_RX = 0.18;                  // 開封前の傾き（x）。開封の瞬間もここから続ける（姿勢が飛ばない）
    const TAU = Math.PI * 2;

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const c01 = (v) => clamp(v, 0, 1);
    const lerp = (a, b, k) => a + (b - a) * k;
    const smooth = (k) => { k = c01(k); return k * k * (3 - 2 * k); };
    const outCubic = (k) => 1 - Math.pow(1 - c01(k), 3);
    const inOutCubic = (k) => { k = c01(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
    const outBack = (k, s) => { k = c01(k); const c3 = s + 1; return 1 + c3 * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2); };
    /** [[秒, 値], ...] を滑らかにつなぐ */
    function keyf(kf, t) {
        if (t <= kf[0][0]) return kf[0][1];
        for (let i = 1; i < kf.length; i++) {
            if (t <= kf[i][0]) return lerp(kf[i - 1][1], kf[i][1], smooth((t - kf[i - 1][0]) / (kf[i][0] - kf[i - 1][0])));
        }
        return kf[kf.length - 1][1];
    }
    const squash = (t, t0) => { const u = (t - t0) / 0.07; return u > 0 && u < 1 ? 0.13 * Math.sin(Math.PI * u) : 0; };

    /** 落下→2回バウンドの、玉の中心の高さ（床に置いたとき 0）。dropY = 落とし始めの高さ */
    function fallHeight(t, dropY) {
        if (t < T.land) return dropY * (1 - (t / T.land) * (t / T.land));
        if (t < 0.64) { const u = (t - T.land) / 0.24; return 0.62 * 4 * u * (1 - u); }
        if (t < 0.8) { const u = (t - 0.64) / 0.16; return 0.2 * 4 * u * (1 - u); }
        return 0;
    }

    function abortError() {
        const E = root.StageEffects;
        if (E && typeof E.abortError === 'function') return E.abortError();
        const e = new Error('aborted'); e.name = 'AbortError'; return e;
    }

    let glProbe = null; // 文脈が取れるかの結果（true のときだけ覚える）
    function isSupported() {
        try {
            if (!root.THREE || !root.StagePopTextures || !root.StagePopMedal || !root.document) return false;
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
            const THREE = root.THREE, doc = root.document, P = root.StagePopMedal, tex = root.StagePopTextures;
            const extras = []; // dispose() を持つ GPU 側の物（render target など）
            const flat = [];   // 自分で作った 2D canvas（後始末で 0x0 にする）
            const startedAt = performance.now(); // 経過時間はずっとこれ基準（準備に使った時間も差し引かれる）
            const tick = () => new Promise((r) => setTimeout(r, 0)); // 重い段の間に挟む。入力（スキップ）を受け付けるため
            let renderer = null, scene = null, camera = null, raf = 0, safety = 0, disposed = false, settled = false, canvas = null, compiling = null, drawn = false;
            // 待機（タップして結果へ）。onHold があるときだけ。無ければ従来どおり 4200ms で終わる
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
            function leave() { // メダルをふわっと消してから終わる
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
                const imgP = P.loadImage(tex.medal, signal).catch(() => null); // 読めなければ代わりの絵に文字だけ描く
                const fontsP = P.loadFonts(result);
                canvas = doc.createElement('canvas');
                canvas.className = 'pp3d-canvas';
                canvas.setAttribute('aria-hidden', 'true');
                stageEl.appendChild(canvas);
                renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
                renderer.setClearColor(0x000000, 0); // 背景は透明（後ろにスタジオ背景が見える）
                renderer.toneMapping = THREE.ACESFilmicToneMapping;
                renderer.toneMappingExposure = 0.95;
                renderer.outputColorSpace = THREE.SRGBColorSpace;
                canvas.addEventListener('webglcontextlost', onLost);
                scene = new THREE.Scene();
                camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
                const tanH = Math.tan(FOV * Math.PI / 360);
                let camDist = 9, aspect = 1, visW = 4, visH = 6, topY = 3, room = 2;
                layout = function () {
                    const r = stageEl.getBoundingClientRect();
                    const ws = Math.max(1, r.width || stageEl.clientWidth || 360), hs = Math.max(1, r.height || stageEl.clientHeight || 600);
                    const left = r.left || 0, top = r.top || 0;
                    // canvas は画面（viewport）いっぱいに広げる。演出エリアの上端で落下・殻・紙吹雪が切れて見えないように。
                    // viewport の外へは出さない（はみ出すとページの高さが伸びて、縦スクロールが出てしまう）。位置は演出エリアからの相対
                    const W = Math.max(1, doc.documentElement.clientWidth || root.innerWidth || ws), H = Math.max(1, doc.documentElement.clientHeight || root.innerHeight || hs);
                    // 画素数の上限（約250万）。大きい画面・高DPRでは解像度を落として軽くする
                    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (W * H))));
                    renderer.setSize(W, H, false);
                    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
                    canvas.style.left = (-left) + 'px'; canvas.style.top = (-top) + 'px';
                    const needH = Math.max(NEED_H, NEED_W * (hs / ws)); // メダルとカプセルが演出エリアに収まる高さ
                    camDist = (needH * (H / hs)) / (2 * tanH);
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
                scene.add(new THREE.AmbientLight(0xfff4e8, 0.7));
                const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-3, 5, 4);
                const fill = new THREE.DirectionalLight(0xcfe6ff, 0.7); fill.position.set(4, 1, 3);
                const sweep = new THREE.PointLight(0xfff0cf, 30, 0, 2); // 動くライト（金の縁とエナメルをキラッとさせる）
                const inner = new THREE.PointLight(0xffd36a, 0, 4, 2);  // 玉の中の金の光
                scene.add(key, fill, sweep, inner);
                await tick();
                if (settled) return;

                // ---- カプセル・メダル・影・紙吹雪 ----
                const cc = P.candyColor(result.accent);
                const glow = P.glowTexture(flat);
                const cap = P.buildCapsule(THREE, env, cc, glow);
                const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
                const frontPh = P.solidTexture('#fffbea', flat); // 文字入りの絵ができるまでの仮のクリーム色（最初から map を持たせ、差し替えで再コンパイルさせない）
                const backTex = new THREE.CanvasTexture(P.drawBack(flat));
                backTex.colorSpace = THREE.SRGBColorSpace; backTex.anisotropy = aniso;
                const streak = P.streakTexture(flat);
                const md = P.buildMedal(THREE, env, backTex, frontPh, streak);
                md.group.position.set(0, INNER_Y, 0); md.group.scale.setScalar(0.5);
                cap.root.add(md.group);
                scene.add(cap.root);
                const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: P.shadowTexture(flat), transparent: true, opacity: 0, depthWrite: false }));
                shadow.rotation.x = -Math.PI / 2; shadow.position.y = -P.CAP_R + 0.01; shadow.renderOrder = 1;
                scene.add(shadow);
                const small = (doc.documentElement.clientWidth || 400) < 520 || (root.navigator && root.navigator.hardwareConcurrency <= 4);
                const conf = P.buildConfetti(THREE, small);
                scene.add(conf.group);
                await tick();
                if (settled) return;
                // 開封の瞬間に初めて出るものも先にコンパイルしておく（ここでは全部 visible）。待っている間も入力を受け付ける
                conf.group.visible = true;
                compiling = (typeof renderer.compileAsync === 'function' ? renderer.compileAsync(scene, camera) : Promise.resolve(renderer.compile(scene, camera))).then(() => {}, () => {});
                await compiling;
                compiling = null;
                if (settled) return;

                // ---- 文字入りの表面を裏で作って差し替える ----
                Promise.all([imgP, fontsP]).then((r) => {
                    if (disposed) return;
                    const t = new THREE.CanvasTexture(P.drawFront(r[0], result, cc, flat));
                    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
                    renderer.initTexture(t); // GPU への転送を開封の前に済ませる
                    md.frontMat.map = t; md.frontMat.emissiveMap = t;
                    frontPh.dispose();
                }).catch((e) => { if (!disposed && !(e && e.name === 'AbortError')) console.warn('[stage] pop medal texture failed', e); });

                // ---- 毎フレーム ----
                const phases = [[0, 'drop'], [T.land, 'land'], [T.shake, 'shake'], [T.shake2, 'shake2'], [T.shake3, 'shake3'], [T.open, 'open'], [T.prize, 'prize'], [T.linger, 'linger'], [T.shimmer, 'shimmer']];
                let pi = 0, lastT = 0;
                const camK = [[0, 1], [T.shake, 1], [T.open, 0.84], [T.open + 0.45, 0.84], [T.linger + 0.3, 0.97], [DURATION / 1000, 1]];
                const R = P.CAP_R;

                function update(t) {
                    const dt = Math.max(0, t - lastT); lastT = t;
                    // フレームが飛んで複数の phase を一度に越えたときも全部通知する。最後の1つだけ latest=true（音は latest だけ鳴らす）
                    const fired = [];
                    while (pi < phases.length && t >= phases[pi][0]) { fired.push(phases[pi][1]); pi++; }
                    fired.forEach((name, i) => { if (onPhase) { try { onPhase(name, i === fired.length - 1); } catch (e) { /* 音の失敗で止めない */ } } });
                    const kh = holding ? c01((t - holdT0) / 0.8) : 0; // 待機に入ってからの立ち上がり
                    if (holding) { const a = Math.min(1, dt * 4.5); tiltS.x += (tilt.x - tiltS.x) * a; tiltS.y += (tilt.y - tiltS.y) * a; }
                    const opened = t >= T.open;
                    const dropY = topY * 1.1 + 2.2; // 画面の上端より上から落とす

                    // ---- 玉: 落下・バウンド・揺れ ----
                    let x = 0, y = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, gate = 0, hh = 0;
                    if (!opened) {
                        const rem = Math.pow(1 - c01(t / 0.85), 2); // 回転は落下の間に速く、着地へ向けて収まる
                        rz = -2.8 * rem; rx = 0.7 * rem; ry = 1.5 * rem; x = 0.9 * rem;
                        hh = fallHeight(t, dropY);
                        const sq = Math.max(squash(t, T.land), squash(t, 0.64) * 0.6);
                        sy = 1 - sq; sx = 1 + sq * 0.7;
                        y = hh - sq * R; // つぶれても底は床につけたまま
                        if (t >= T.shake) {
                            let t0 = T.shake, t1 = T.shake2, f = 2.7, a = 0.2;
                            if (t >= T.shake3) { t0 = T.shake3; t1 = T.open; f = 9; a = 0.13; } else if (t >= T.shake2) { t0 = T.shake2; t1 = T.shake3; f = 4.6; a = 0.24; }
                            const seg = (t - t0) / (t1 - t0);
                            gate = t >= T.shake3 ? Math.min(1, seg * 5, (1 - seg) * 8) : Math.pow(Math.sin(Math.PI * seg), 0.6); // 最後の段も終わり際に 0 へ（開封の瞬間に姿勢が飛ばない） // 段の変わり目では一瞬止まる（ガタ…ガタ…）
                            const w = Math.sin(TAU * f * (t - t0));
                            rz += a * gate * w; x += 0.06 * gate * w; ry += 0.1 * gate * Math.cos(TAU * f * (t - t0));
                        }
                    }
                    cap.root.position.set(x, y, 0);
                    cap.root.rotation.set(rx, ry, rz);
                    cap.root.scale.set(sx, sy, sx);

                    // ---- 殻: 開封で上下に弾け飛ぶ ----
                    const u = Math.max(0, t - T.open);
                    cap.top.visible = cap.bot.visible = u < 0.9;
                    cap.top.position.set(-6 * u, 16 * u - 8 * u * u, -5 * u);
                    cap.top.rotation.set(5 * u, 0, -7 * u);
                    cap.bot.position.set(4 * u, -4 * u - 18 * u * u, -3 * u);
                    cap.bot.rotation.set(-3 * u, 0, 6 * u);

                    // ---- メダル: 玉の中で転がる → 裏から1.5回転して表が正面へ ----
                    const m = md.group, k = c01(u / 0.75), e = outBack(k, 1.5);
                    const l = Math.max(0, t - (T.open + 0.75)), kk = c01(l / 0.5); // 正面に収まってからの、ゆるい揺れの立ち上がり
                    md.front.visible = opened; // 表の面（結果の文字）は開封の瞬間まで描かない
                    if (!opened) {
                        // 開封前は裏（星の面）を向ける＋表の面は描かない。落下・揺れで玉がどう回っても、結果の文字は透明な殻越しにも見えない
                        m.position.set(0.05 * gate * Math.sin(t * 21), INNER_Y, 0);
                        m.rotation.set(PRE_RX, Math.PI, 0.35 * gate * Math.sin(t * 17));
                        m.scale.setScalar(0.5);
                    } else {
                        m.position.set(lerp(0, FINAL.x, e), lerp(INNER_Y, FINAL.y, e) + Math.sin(Math.PI * k) * 0.45, lerp(0, FINAL.z, e));
                        m.rotation.set(lerp(PRE_RX, -0.05, e), lerp(Math.PI, TAU * 2, inOutCubic(k)), Math.sin(Math.PI * k) * 0.25); // 裏から1.5回転して表がぴたりと正面。k=0 で開封前の姿勢とつながる
                        m.scale.setScalar(lerp(0.5, 1, e));
                        m.position.y += Math.sin(t * 1.3) * 0.045 * kk;
                        m.rotation.y += Math.sin(t * 0.9) * 0.1 * kk + tiltS.x * TILT_X * kh;
                        m.rotation.x += Math.sin(t * 0.7) * 0.035 * kk + tiltS.y * TILT_Y * kh;
                        m.rotation.z += Math.sin(t * 1.1) * 0.03 * kk;
                    }

                    // ---- 紙吹雪と星 ----
                    conf.origin.y = FINAL.y; conf.origin.z = 0.5;
                    conf.update(t - (T.open + 0.05));

                    // ---- 影: 玉の高さに応じて大きさ・濃さが変わる。開封後はメダルの下へ ----
                    const hCap = Math.max(0, hh), b = smooth(u / 0.45);
                    const capS = 2.9 * (1 + 0.1 * hCap), capO = 0.6 / (1 + 1.3 * hCap);
                    const mh = Math.max(0, m.position.y + R);
                    shadow.position.x = lerp(x, m.position.x, b);
                    shadow.scale.set(lerp(capS, 2.1 * (1 + 0.06 * mh), b), lerp(capS, 2.1 * (1 + 0.06 * mh), b), 1);
                    shadow.material.opacity = Math.min(1, t / 0.15) * lerp(capO, 0.3 / (1 + 0.15 * mh), b);

                    // ---- 合わせ目の光・背後のやわらかい光・玉の中の光 ----
                    const lk = opened ? 0 : smooth((t - T.shake) / (T.shake3 - T.shake)) * (0.75 + 0.25 * Math.sin(t * 16) * Math.sin(t * 16));
                    const flash = opened ? Math.pow(c01(1 - u / 1.0), 1.5) : 0;
                    cap.leak.material.opacity = 0.95 * lk;
                    cap.leak.scale.set(1 + 0.25 * lk, 0.6 + 0.5 * lk, 1);
                    const hs = Math.min(1.88 * room, 3.4 * (0.7 + 0.3 * lk) + flash * 2.4); // 見えている範囲の内側に収める（端で切れない）
                    cap.halo.scale.set(hs, hs, 1);
                    cap.halo.material.opacity = 0.5 * lk + 0.85 * flash;
                    cap.halo.position.set(opened ? FINAL.x : 0, opened ? FINAL.y : 0, opened ? -0.9 : -0.6);
                    inner.position.set(x, y + 0.3, 0.3);
                    inner.intensity = 14 * lk + 30 * flash;
                    key.intensity = 2.2 + 1.2 * flash;
                    // 動くライト
                    sweep.position.set(Math.sin(t * 1.6) * 2.6 * (1 - kh) + tiltS.x * 2.8 * kh, 1.4 - tiltS.y * 1.2 * kh, 3.2);
                    // 光沢の筋（余韻の終盤に1回。待機中はポインターに追従）
                    const s = c01((t - T.shimmer) / 0.7);
                    if (holding) {
                        md.sheen.material.map.offset.x = clamp(-tiltS.x * 0.5 + 0.25 * Math.sin(t * 0.45), -0.7, 0.7);
                        md.sheen.material.opacity = kh * (0.05 + 0.25 * Math.min(1, Math.hypot(tiltS.x, tiltS.y)));
                    } else {
                        md.sheen.material.map.offset.x = 0.8 - 1.6 * s;
                        md.sheen.material.opacity = (t >= T.shimmer && s < 1) ? 0.55 * Math.sin(Math.PI * s) : 0;
                    }
                    // カメラ: 揺れのあいだ少し寄る（ドリーイン）。床が見えるよう少し上から
                    const d = camDist * keyf(camK, t);
                    camera.position.set(Math.sin(t * 0.5) * 0.12, d * 0.2, d);
                    camera.lookAt(0, LOOK_Y, 0);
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

    root.StagePop3D = { isSupported, play, DURATION, HOLD_LABEL, HOLD_CLASS, fallHeight };
})(typeof globalThis !== 'undefined' ? globalThis : this);
