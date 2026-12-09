/**
 * Stage Edition: 演出の共通部品
 * - sleep / timeline : AbortSignal で即座に止められる待機
 * - createParticleField : canvas 粒子（DPR対応・リサイズ追従・終了後は rAF 停止）
 * - flash : 全画面フラッシュ（WAAPI）
 * このファイルは読み込み時に DOM を触らない。
 */
(function (root) {
    'use strict';

    const MAX_PARTICLES = 360;
    const rand = (a, b) => a + Math.random() * (b - a);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const range = (v, d) => (Array.isArray(v) ? v : (v === undefined ? d : [v, v]));

    function abortError() {
        return new DOMException('aborted', 'AbortError');
    }
    function isAbort(e) {
        return !!e && e.name === 'AbortError';
    }

    /** ms 待つ。signal が abort されたら AbortError で reject。 */
    function sleep(ms, signal) {
        return new Promise((resolve, reject) => {
            if (signal && signal.aborted) { reject(abortError()); return; }
            let onAbort = null;
            const t = setTimeout(() => {
                if (signal && onAbort) signal.removeEventListener('abort', onAbort);
                resolve();
            }, Math.max(0, ms));
            if (signal) {
                onAbort = () => { clearTimeout(t); reject(abortError()); };
                signal.addEventListener('abort', onAbort, { once: true });
            }
        });
    }

    /** 開始からの絶対時刻で待つ（setTimeout のズレを積み上げない）。 */
    function timeline(signal) {
        const t0 = Date.now();
        return {
            at(ms) { return sleep(t0 + ms - Date.now(), signal); },
            elapsed() { return Date.now() - t0; }
        };
    }

    /** 文字数 count の見出しが avail(px) に収まるフォントサイズ */
    function fitSize(count, avail, max, min) {
        return Math.max(min || 22, Math.min(max, Math.floor(avail / Math.max(count, 1))));
    }

    function el(tag, className, text) {
        const e = root.document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    /** 全画面フラッシュ。opts = { color, peak(0-1), ms }。点滅の頻度は呼び出し側で守る。 */
    function flash(container, opts) {
        const o = opts || {};
        const f = el('div', 'stage-flash');
        f.style.background = o.color || '#fff';
        container.appendChild(f);
        const ms = o.ms || 520;
        const peak = Math.min(0.9, o.peak === undefined ? 0.7 : o.peak);
        const done = () => { if (f.parentNode) f.parentNode.removeChild(f); };
        if (typeof f.animate === 'function') {
            const a = f.animate([{ opacity: 0 }, { opacity: peak, offset: 0.18 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
            a.onfinish = done;
        } else {
            f.style.opacity = String(peak);
            setTimeout(done, ms);
        }
        return f;
    }

    // ---------- 粒子 ----------
    function drawStar(c, r) {
        c.beginPath();
        for (let i = 0; i < 10; i++) {
            const rad = i % 2 === 0 ? r : r * 0.45;
            const ang = (Math.PI / 5) * i - Math.PI / 2;
            c.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        c.closePath();
        c.fill();
    }

    function drawParticle(c, p, alpha) {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.globalAlpha = alpha;
        c.fillStyle = p.color;
        const s = p.size;
        if (p.kind === 'dot') {
            const g = c.createRadialGradient(0, 0, 0, 0, 0, s);
            g.addColorStop(0, p.color);
            g.addColorStop(1, 'rgba(255,255,255,0)');
            c.fillStyle = g;
            c.beginPath(); c.arc(0, 0, s, 0, Math.PI * 2); c.fill();
        } else if (p.kind === 'star') {
            drawStar(c, s);
        } else if (p.kind === 'leaf') { // 金箔のかけら
            c.beginPath();
            c.moveTo(-s, -s * 0.3); c.lineTo(s * 0.2, -s * 0.8); c.lineTo(s, s * 0.1);
            c.lineTo(s * 0.3, s * 0.7); c.lineTo(-s * 0.7, s * 0.5);
            c.closePath(); c.fill();
        } else if (p.kind === 'confetti') {
            c.scale(1, Math.cos(p.age * 7 + p.rot));
            c.fillRect(-s, -s * 0.5, s * 2, s);
        } else { // spark: 細い線
            c.fillRect(-s * 1.5, -0.6, s * 3, 1.2);
        }
        c.restore();
    }

    function createParticleField(canvas) {
        const c = canvas.getContext('2d');
        const parts = [];
        let amb = null, ambAcc = 0;
        let raf = 0, last = 0, w = 0, h = 0, dead = false;

        function resize() {
            const dpr = Math.min(root.devicePixelRatio || 1, 2.5);
            w = canvas.clientWidth || root.innerWidth || 360;
            h = canvas.clientHeight || root.innerHeight || 640;
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            c.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function spawn(kind, x, y, cfg) {
            if (parts.length >= MAX_PARTICLES) return;
            const ang = range(cfg.angle, [0, Math.PI * 2]);
            const a = rand(ang[0], ang[1]);
            const sp = range(cfg.speed, [40, 160]);
            const v = rand(sp[0], sp[1]);
            const life = range(cfg.life, [0.9, 1.6]);
            const size = range(cfg.size, [2, 5]);
            parts.push({
                kind, x, y, vx: Math.cos(a) * v + rand(...range(cfg.vx, [0, 0])), vy: Math.sin(a) * v + rand(...range(cfg.vy, [0, 0])),
                g: cfg.gravity || 0, drag: cfg.drag === undefined ? 0.4 : cfg.drag,
                life: rand(life[0], life[1]), age: 0, size: rand(size[0], size[1]),
                color: pick(cfg.colors || ['#fff']), rot: rand(0, 6.28), vr: rand(-3, 3), fadeIn: cfg.fadeIn || 0.08
            });
        }

        function frame(ts) {
            raf = 0;
            if (dead) return;
            const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000));
            last = ts;
            if (amb) {
                ambAcc += dt * amb.rate;
                while (ambAcc >= 1) {
                    ambAcc -= 1;
                    const x = rand(0, w);
                    const y = amb.from === 'top' ? -10 : amb.from === 'bottom' ? h + 10 : rand(0, h);
                    spawn(amb.kind, x, y, amb);
                }
            }
            c.clearRect(0, 0, w, h);
            for (let i = parts.length - 1; i >= 0; i--) {
                const p = parts[i];
                p.age += dt;
                if (p.age >= p.life) { parts.splice(i, 1); continue; }
                const k = Math.max(0, 1 - p.drag * dt);
                p.vx *= k; p.vy = p.vy * k + p.g * dt;
                p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
                const t = p.age / p.life;
                const alpha = Math.min(1, p.age / p.fadeIn) * (1 - t * t);
                drawParticle(c, p, alpha);
            }
            if (parts.length || amb) raf = root.requestAnimationFrame(frame); // 何も無ければ止める
        }

        function ensure() {
            if (!raf && !dead) { last = performance.now(); raf = root.requestAnimationFrame(frame); }
        }

        resize();
        const onResize = () => resize();
        root.addEventListener('resize', onResize);

        return {
            /** 画面の割合 (fx, fy: 0〜1) を中心に n 個はじけさせる */
            burst(kind, fx, fy, n, cfg) {
                for (let i = 0; i < n; i++) spawn(kind, fx * w, fy * h, cfg || {});
                ensure();
            },
            /** 環境粒子。null で止める（残りの粒子が消えたら rAF も止まる） */
            ambient(cfg) { amb = cfg || null; ambAcc = 0; if (amb) ensure(); },
            size() { return { w, h }; },
            activeCount() { return parts.length; },
            isRunning() { return raf !== 0; },
            destroy() {
                dead = true;
                amb = null;
                parts.length = 0;
                if (raf) root.cancelAnimationFrame(raf);
                raf = 0;
                root.removeEventListener('resize', onResize);
                c.clearRect(0, 0, w, h);
            }
        };
    }

    root.StageEffects = { sleep, timeline, fitSize, el, flash, createParticleField, isAbort, abortError, rand, pick };
})(typeof globalThis !== 'undefined' ? globalThis : this);
