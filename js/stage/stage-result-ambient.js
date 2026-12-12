/**
 * Stage Edition: 結果ページの「生きている背景」。粒の少ない（30 個まで）2D canvas を、結果カードの後ろにゆっくり動かし続ける。WebGL は使わない。
 *  - chrono: 星がゆっくり斜めに流れ、またたく。 tarot: 金粉がゆっくり降る。 pop: 紙吹雪が最初は少し多め → だんだん減って数片が漂う。
 *  - 文字の読みやすさ優先: 粒は小さく淡く、canvas はカードより後ろ（CSS の z-index）。カードの上には重ならない。
 *  - 止める: タブが隠れたとき（visibilitychange）・画面の外へ出たとき（IntersectionObserver があれば）。destroy で rAF・リスナー・observer・canvas を全部手放す。
 *  - 約 30fps（描くのは 28ms 以上あいたときだけ）。dpr は 1.5 まで。resize は寸法が変わったときだけ canvas を作り直す（同じ寸法なら何もしない）。
 *  - 結果ページに一定時間いたら（見えていた時間で 28 秒）、2 秒かけて淡く消えて、そのあと描くのをやめる（rAF も止まる。タロットのカードの backdrop-filter が、後ろの動きで再計算され続けないように）。
 * 読み込み時に DOM を触らない（create の中でだけ触る）。
 */
(function (root) {
    'use strict';

    const MAX_PARTICLES = 30;
    const FRAME_MS = 28;
    const QUIET_S = 28; // 見えていた時間がこれを超えたら、淡く消えていく
    const FADE_S = 2;   // 消えるまでの時間。そのあと止まる
    const KINDS = ['chrono', 'tarot', 'pop'];
    const CONFETTI = ['#ff5c77', '#2bb3ff', '#ffc926', '#62d36f', '#a77bff', '#ff9440'];

    const rnd = (a, b) => a + Math.random() * (b - a);
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const supports = (kind) => KINDS.indexOf(kind) >= 0 && !!(root.document && typeof root.document.createElement === 'function');

    /** 淡い光の粒（小さな canvas に1回だけ描いて、毎フレーム drawImage で使い回す） */
    function glowSprite(doc, color) {
        const c = doc.createElement('canvas');
        c.width = 32; c.height = 32;
        const g = c.getContext && c.getContext('2d');
        if (!g) return c;
        const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
        gr.addColorStop(0, color); gr.addColorStop(0.25, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
        return c;
    }

    /** 粒の種類ごとの動き。init(p, w, h, first) で初期化、step(p, dt, w, h) で進める、draw(g, p, w, h, t) で描く */
    const MODELS = {
        chrono: {
            count: (embed) => (embed ? 18 : 28),
            sprites: (doc) => [glowSprite(doc, 'rgba(255,244,214,1)'), glowSprite(doc, 'rgba(214,178,107,1)')],
            init(p, w, h, first) { // 左下へゆっくり流れる星
                p.x = rnd(0, w); p.y = first ? rnd(0, h) : rnd(-20, 0);
                p.r = rnd(1.2, 3.2); p.vx = rnd(-9, -3); p.vy = rnd(4, 11); p.ph = rnd(0, 6.28); p.sp = rnd(0.5, 1.4); p.s = Math.random() < 0.7 ? 0 : 1;
            },
            step(p, dt) { p.x += p.vx * dt; p.y += p.vy * dt; },
            draw(g, p, w, h, t, sp) {
                const tw = 0.5 + 0.5 * Math.sin(t * p.sp + p.ph);
                g.globalAlpha = 0.18 + 0.5 * tw;
                const d = p.r * 2 * (0.85 + 0.3 * tw);
                g.drawImage(sp[p.s], p.x - d / 2, p.y - d / 2, d, d);
            },
            alive: (p, w, h) => p.x > -20 && p.y < h + 20
        },
        tarot: {
            count: (embed) => (embed ? 20 : 26),
            sprites: (doc) => [glowSprite(doc, 'rgba(255,230,160,1)'), glowSprite(doc, 'rgba(246,214,130,1)')],
            init(p, w, h, first) { // 金粉: ゆっくり降りながら左右にゆれる
                p.x = rnd(0, w); p.y = first ? rnd(0, h) : rnd(-30, -4);
                p.r = rnd(1.4, 4.2); p.vy = rnd(8, 20); p.amp = rnd(6, 22); p.ph = rnd(0, 6.28); p.sp = rnd(0.35, 0.9); p.x0 = p.x; p.s = Math.random() < 0.5 ? 0 : 1; p.age = rnd(0, 20);
            },
            step(p, dt) { p.y += p.vy * dt; p.age += dt; p.x = p.x0 + Math.sin(p.age * p.sp + p.ph) * p.amp; },
            draw(g, p, w, h, t, sp) {
                const tw = 0.5 + 0.5 * Math.sin(t * 1.3 + p.ph * 2);
                g.globalAlpha = 0.14 + 0.46 * tw;
                const d = p.r * 2.4 * (0.9 + 0.2 * tw);
                g.drawImage(sp[p.s], p.x - d / 2, p.y - d / 2, d, d);
            },
            alive: (p, w, h) => p.y < h + 20
        },
        pop: {
            count: (embed) => (embed ? 14 : 20),
            sprites: () => [],
            init(p, w, h, first) { // 紙吹雪: ひらひら回りながらゆっくり落ちる
                p.x = rnd(0, w); p.y = first ? rnd(-h * 0.15, h * 0.55) : rnd(-24, -6);
                p.w = rnd(7, 13); p.h = rnd(4, 7); p.rot = rnd(0, 6.28); p.vr = rnd(-1.4, 1.4); p.fl = rnd(0, 6.28); p.vf = rnd(1.5, 3.2);
                p.vy = rnd(18, 40); p.amp = rnd(6, 16); p.ph = rnd(0, 6.28); p.x0 = p.x; p.age = 0; p.c = CONFETTI[Math.floor(Math.random() * CONFETTI.length)];
            },
            life: (first) => (first ? rnd(2.5, 16) : rnd(6, 14)), // 寿命（秒）。最初のぶんは長さがばらばら → 数がだんだん減る
            step(p, dt) { p.y += p.vy * dt; p.age += dt; p.rot += p.vr * dt; p.fl += p.vf * dt; p.x = p.x0 + Math.sin(p.age * 0.8 + p.ph) * p.amp; },
            draw(g, p, w, h, t, sp, a) {
                g.globalAlpha = 0.85 * a;
                g.save();
                g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.cos(p.fl));
                g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                g.restore();
            },
            alive: (p, w, h) => p.y < h + 20
        }
    };

    /**
     * opts = { kind, embed?: bool, now?() }  戻り値 = { el, start(), stop(), destroy(), count() } / 対応外・canvas が使えないときは null。
     * el は呼び出し側が document.body などに入れる（先に入れてから start()）。
     */
    function create(opts) {
        const kind = opts && opts.kind;
        if (!supports(kind)) return null;
        const doc = root.document, M = MODELS[kind];
        const cv = doc.createElement('canvas');
        const g = cv.getContext && cv.getContext('2d');
        if (!g) return null;
        cv.className = 'rfx-ambient';
        cv.setAttribute('aria-hidden', 'true');
        const raf = root.requestAnimationFrame ? root.requestAnimationFrame.bind(root) : null;
        const caf = root.cancelAnimationFrame ? root.cancelAnimationFrame.bind(root) : null;
        if (!raf) return null;
        const nowFn = typeof opts.now === 'function' ? opts.now : () => (root.performance ? root.performance.now() : Date.now());
        const sprites = M.sprites(doc);
        const parts = [];
        const limit = Math.min(MAX_PARTICLES, M.count(!!opts.embed));
        let W = 0, H = 0, dpr = 1, rafId = 0, last = 0, tt = 0, vis = true, inView = true, wanted = false, dead = false, settled = false, io = null;

        /** 画面の寸法が変わったときだけ canvas を作り直す（width / height を同じ値で入れ直しても中身が消えて重いため）。変えたら true */
        function size() {
            const w = Math.max(1, Math.round(num(root.innerWidth, 390))), h = Math.max(1, Math.round(num(root.innerHeight, 844)));
            const d = clamp(num(root.devicePixelRatio, 1), 1, 1.5);
            if (w === W && h === H && d === dpr && cv.width > 0) return false;
            W = w; H = h; dpr = d;
            cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
            return true;
        }
        function num(v, d) { return Number.isFinite(v) ? v : d; }

        /** 今そろえておく粒の数。pop は最初に limit まで → だんだん減って 4 枚ほど（6 秒で半分ほど） */
        function target(t) { return kind === 'pop' ? Math.max(4, Math.round(limit * Math.exp(-t / 8.5))) : limit; }

        const spawn = (first, t) => {
            const p = {}; M.init(p, W, H, first);
            p.born = t; p.die = M.life ? t + M.life(first) : Infinity;
            return p;
        };

        function frame(ts) {
            rafId = 0;
            if (dead || settled || !wanted || !vis || !inView) return;
            const now = ts === undefined ? nowFn() : ts;
            if (last && now - last < FRAME_MS) { rafId = raf(frame); return; }
            const dt = last ? clamp((now - last) / 1000, 0, 0.08) : 0.016;
            last = now;
            tt += dt; // 隠れていた時間は数えない（戻ったとき、紙吹雪が一度に消えないように）
            const t = tt;
            const want = target(t);
            for (let i = parts.length - 1; i >= 0; i--) {
                const p = parts[i];
                M.step(p, dt, W, H);
                if (M.alive(p, W, H) && t < p.die) continue;
                if (kind === 'pop' && parts.length > want) parts.splice(i, 1); // 紙吹雪: 寿命が来たら、多すぎるぶんは消す。少なければ上から撒き直す
                else parts[i] = spawn(false, t);
            }
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.clearRect(0, 0, W, H);
            for (let i = 0; i < parts.length; i++) {
                const p = parts[i];
                const a = kind === 'pop' ? clamp(Math.min((p.die - t) / 1.2, (t - p.born) / 0.6), 0, 1) : 1;
                M.draw(g, p, W, H, t, sprites, a);
            }
            g.globalAlpha = 1;
            if (t > QUIET_S) { // 長くいたら、淡く消えて止まる（消えたあとは何も描かない）
                const k = clamp((t - QUIET_S) / FADE_S, 0, 1);
                if (k >= 1) { g.clearRect(0, 0, W, H); settled = true; parts.length = 0; return; }
                g.globalCompositeOperation = 'destination-out';
                g.fillStyle = 'rgba(0,0,0,' + k.toFixed(3) + ')';
                g.fillRect(0, 0, W, H);
                g.globalCompositeOperation = 'source-over';
            }
            rafId = raf(frame);
        }

        function onVis() { vis = !(doc.hidden === true); if (vis) { last = 0; kick(); } else halt(); }
        function onResize() { if (!dead) size(); }
        function kick() { if (!dead && !settled && wanted && vis && inView && !rafId) { rafId = raf(frame); } }
        function halt() { if (rafId && caf) caf(rafId); rafId = 0; }

        function start() {
            if (dead || wanted) return;
            wanted = true;
            size();
            for (let i = 0; i < Math.min(limit, target(0)); i++) parts.push(spawn(true, 0));
            if (typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', onVis);
            if (typeof root.addEventListener === 'function') root.addEventListener('resize', onResize);
            if (typeof root.IntersectionObserver === 'function') {
                try {
                    io = new root.IntersectionObserver((es) => {
                        const e = es && es[es.length - 1];
                        if (!e) return;
                        inView = !!e.isIntersecting;
                        if (inView) { last = 0; kick(); } else halt();
                    });
                    io.observe(cv);
                } catch (e) { io = null; }
            }
            vis = !(doc.hidden === true);
            kick();
        }

        function stop() { wanted = false; halt(); }

        function destroy() {
            if (dead) return;
            dead = true; wanted = false;
            halt();
            if (typeof doc.removeEventListener === 'function') doc.removeEventListener('visibilitychange', onVis);
            if (typeof root.removeEventListener === 'function') root.removeEventListener('resize', onResize);
            if (io) { try { io.disconnect(); } catch (e) { /* noop */ } io = null; }
            parts.length = 0;
            sprites.forEach((s) => { s.width = 0; s.height = 0; });
            cv.width = 0; cv.height = 0;
            if (cv.parentNode) cv.parentNode.removeChild(cv);
        }

        return { el: cv, kind, start, stop, destroy, count: () => parts.length, limit, isSettled: () => settled };
    }

    root.StageResultAmbient = { create, supports, MAX_PARTICLES };
})(typeof globalThis !== 'undefined' ? globalThis : this);
