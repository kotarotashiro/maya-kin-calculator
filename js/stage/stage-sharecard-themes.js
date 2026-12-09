/**
 * Stage Edition: シェアカード画像のテーマ4種（Canvas の図形と文字だけで描く。外部画像なし）
 * 読み込み時に DOM を触らない。公開: StageShareThemes = { get(id), ids(), util }
 *
 * テーマの形:
 *   { id, f(kind,size,weight), load:[[weight,family]], sample, zone:{l,r,top,bottom}, gap, size{}, sub{}, kw{}, tag{},
 *     pal(R), paintBackground(ctx,W,H,R), paintFrame(ctx,W,H,R), head(ctx,R,ui,pal)->{h,gap,paint(y)},
 *     paintTitle, paintMsgBox, paintChip, paintTag, paintFooter }
 * 文字は必ず U.text（fillText に maxWidth を必ず渡す）で描く。乱数は固定シード（毎回同じ見た目）。
 */
(function (root) {
    'use strict';

    const TAU = Math.PI * 2;
    const SERIF = '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
    const CINZEL = '"Cinzel", "Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif';
    const MARU = '"Zen Maru Gothic", "Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", sans-serif';
    const GOTHIC = '"Noto Sans JP", system-ui, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';

    // ---------- 小物 ----------
    const U = {};
    U.hash = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };
    U.rng = (seed) => {
        let a = seed >>> 0;
        return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    };
    U.rgb = (hex) => {
        const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(hex || ''));
        if (!m) return null;
        const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
        return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    };
    U.hex = (c) => '#' + c.map((v) => ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2)).join('');
    U.safe = (hex, fb) => { const c = U.rgb(hex); return c ? U.hex(c) : fb; };
    U.rgba = (hex, a) => { const c = U.rgb(hex) || [255, 255, 255]; return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
    U.mix = (a, b, t) => { const x = U.rgb(a) || [0, 0, 0], y = U.rgb(b) || [0, 0, 0]; return U.hex(x.map((v, i) => v + (y[i] - v) * t)); };
    U.sat = (hex) => { const c = U.rgb(hex) || [0, 0, 0], mx = Math.max(...c); return mx ? (mx - Math.min(...c)) / mx : 0; };
    U.lum = (hex) => { const c = U.rgb(hex) || [0, 0, 0]; return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; };
    const stops = (g, st) => { st.forEach((s) => g.addColorStop(s[0], s[1])); return g; };
    U.lg = (ctx, x0, y0, x1, y1, st) => stops(ctx.createLinearGradient(x0, y0, x1, y1), st);
    U.rg = (ctx, x, y, r0, r1, st) => stops(ctx.createRadialGradient(x, y, r0, x, y, r1), st);
    U.rr = (ctx, x, y, w, h, r) => {
        r = Math.max(0, Math.min(r, w / 2, h / 2));
        ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    };
    U.circle = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); };
    U.diamond = (ctx, x, y, r) => { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); };
    U.skew = (ctx, x, y, w, h, k) => { ctx.beginPath(); ctx.moveTo(x + k, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - k, y + h); ctx.lineTo(x, y + h); ctx.closePath(); };
    U.line = (ctx, x0, y0, x1, y1) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
    U.sparkle = (ctx, x, y, r) => {
        const k = r * 0.18;
        ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x + k, y - k, x + r, y); ctx.quadraticCurveTo(x + k, y + k, x, y + r);
        ctx.quadraticCurveTo(x - k, y + k, x - r, y); ctx.quadraticCurveTo(x - k, y - k, x, y - r); ctx.closePath();
    };
    U.star = (ctx, x, y, R, r, rot, pts) => {
        const n = pts || 5, a0 = rot === undefined ? -Math.PI / 2 : rot;
        ctx.beginPath();
        for (let i = 0; i < n * 2; i++) { const a = a0 + i * Math.PI / n, d = i % 2 ? r : R; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d); }
        ctx.closePath();
    };
    U.flat = (ctx) => { ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; ctx.shadowColor = 'rgba(0,0,0,0)'; };
    U.text = (ctx, s, x, y, maxW) => { if (s) ctx.fillText(s, x, y, Math.max(1, maxW || 1)); };
    U.stext = (ctx, s, x, y, maxW) => { if (s) ctx.strokeText(s, x, y, Math.max(1, maxW || 1)); };
    U.spaced = (s) => Array.from(String(s)).join(' ');
    U.fit = (ctx, text, fontOf, start, min, maxW) => {
        let s = start;
        for (;;) { ctx.font = fontOf(s); if (s <= min || ctx.measureText(text).width <= maxW) return s; s -= 2; }
    };
    U.fonts = (fams, italic) => (kind, size, weight) => (italic ? 'italic ' : '') + (weight || 700) + ' ' + Math.round(size) + 'px ' + fams[kind];
    /** 下部の屋号（line1）と「マヤ暦KIN診断」（line2）。o = { cx, y1, y2, maxW, f1, s1, c1, f2, s2, c2 } */
    U.foot = (ctx, ft, o) => {
        U.fit(ctx, ft.line1, o.f1, o.s1, 22, o.maxW);
        ctx.fillStyle = o.c1; U.text(ctx, ft.line1, o.cx, o.y1, o.maxW);
        if (ft.line2) { ctx.font = o.f2(o.s2); ctx.fillStyle = o.c2; U.text(ctx, ft.line2, o.cx, o.y2, o.maxW); }
    };

    // ---------- 1. 星灯りタロット ----------
    const tarot = (() => {
        const GOLD = '#f6e3a8', GOLD2 = '#d9b25f', NAVY = '#0b0f3a', INK = '#f3ecd9';
        const f = U.fonts({ display: CINZEL, body: SERIF, en: CINZEL });
        const goldG = (ctx, x0, y0, x1, y1) => U.lg(ctx, x0, y0, x1, y1, [[0, '#fff3c4'], [0.5, GOLD2], [1, '#f1d489']]);
        const sun = (ctx, cx, cy, r) => {
            ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.lineCap = 'round';
            U.circle(ctx, cx, cy, r); ctx.stroke();
            for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r2 = r + (i % 2 ? 22 : 34); U.line(ctx, cx + Math.cos(a) * (r + 10), cy + Math.sin(a) * (r + 10), cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); }
            ctx.fillStyle = GOLD; U.sparkle(ctx, cx, cy, r * 0.7); ctx.fill();
        };
        return {
            id: 'tarot', f, titleW: 700, msgW: 500, leadW: 700,
            load: [['700', 'Cinzel'], ['700', 'Shippori Mincho'], ['500', 'Shippori Mincho']],
            sample: 'MAYA KIN DIVINATION マヤ暦KIN診断提供 SSR',
            zone: { l: 150, r: 930, top: 300, bottom: 1650 }, gap: 44,
            size: { title: 150, titleMin: 44, sub: 44, lead: 50, leadLH: 70, msg: 42, msgLH: 68, msgPadX: 36, msgPadY: 40, msgLines: 5 },
            sub: { kind: 'body', w: 500, spaced: true },
            kw: { font: f('body', 34, 500), padX: 30, h: 70, gap: 16, rowGap: 14, ink: () => INK },
            tag: { font: f('body', 36, 700), padX: 36, h: 76, gap: 16, rowGap: 14, ink: () => '#1b1740' },
            pal: (R) => ({ accent: R.accent, sub: '#ebcf88', lead: INK, msg: INK }),
            paintBackground(ctx, W, H, R) {
                ctx.fillStyle = U.lg(ctx, 0, 0, 0, H, [[0, '#171d58'], [0.55, '#0a0e30'], [1, '#04061a']]); ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = U.rg(ctx, W / 2, 0, 0, 1100, [[0, 'rgba(76,92,200,.55)'], [1, 'rgba(76,92,200,0)']]); ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = U.rg(ctx, W * 0.85, H, 0, 800, [[0, 'rgba(130,86,200,.38)'], [1, 'rgba(130,86,200,0)']]); ctx.fillRect(0, 0, W, H);
                const rnd = U.rng(U.hash('tarot' + R.key));
                for (let i = 0; i < 240; i++) {
                    ctx.fillStyle = rnd() < 0.3 ? U.rgba(GOLD, 0.35 + rnd() * 0.5) : 'rgba(255,255,255,' + (0.25 + rnd() * 0.6).toFixed(2) + ')';
                    U.circle(ctx, rnd() * W, rnd() * H, rnd() < 0.12 ? 1.8 + rnd() : 0.7 + rnd() * 0.9); ctx.fill();
                }
                ctx.fillStyle = U.rgba(GOLD, 0.8);
                for (let i = 0; i < 14; i++) { U.sparkle(ctx, 40 + rnd() * (W - 80), 40 + rnd() * (H - 80), 10 + rnd() * 14); ctx.fill(); }
                ctx.strokeStyle = U.rgba(GOLD, 0.07); ctx.lineWidth = 3;
                [380, 470, 560].forEach((r) => { U.circle(ctx, W / 2, 980, r); ctx.stroke(); });
            },
            paintFrame(ctx, W, H) {
                U.rr(ctx, 64, 84, W - 128, H - 168, 44);
                ctx.fillStyle = U.lg(ctx, 0, 84, 0, H - 84, [[0, 'rgba(40,52,128,.62)'], [1, 'rgba(8,10,40,.72)']]); ctx.fill();
                ctx.shadowColor = U.rgba(GOLD, 0.45); ctx.shadowBlur = 26; ctx.lineWidth = 6; ctx.strokeStyle = goldG(ctx, 0, 84, W, H - 84); ctx.stroke();
                U.flat(ctx); U.rr(ctx, 88, 108, W - 176, H - 216, 30); ctx.lineWidth = 2; ctx.strokeStyle = U.rgba(GOLD, 0.7); ctx.stroke();
                ctx.fillStyle = GOLD;
                [[88, 108, 14], [W - 88, 108, 14], [88, H - 108, 14], [W - 88, H - 108, 14], [W / 2, 108, 9], [W / 2, H - 108, 9]].forEach((p) => { U.diamond(ctx, p[0], p[1], p[2]); ctx.fill(); });
                sun(ctx, W / 2, 198, 34);
                ctx.strokeStyle = U.rgba(GOLD, 0.7); ctx.lineWidth = 2;
                U.line(ctx, 200, 1690, 500, 1690); U.line(ctx, 580, 1690, 880, 1690); U.diamond(ctx, W / 2, 1690, 10); ctx.fill();
            },
            head(ctx, R, ui, pal) {
                return { h: 236, gap: 50, paint(y) {
                    ctx.font = f('en', 30, 700); ctx.fillStyle = GOLD; U.text(ctx, U.spaced('MAYA KIN DIVINATION'), ui.cx, y + 18, ui.w);
                    ctx.strokeStyle = U.rgba(GOLD, 0.75); ctx.lineWidth = 2; U.line(ctx, ui.cx - 250, y + 78, ui.cx - 40, y + 78); U.line(ctx, ui.cx + 40, y + 78, ui.cx + 250, y + 78);
                    ctx.fillStyle = GOLD; U.diamond(ctx, ui.cx, y + 78, 9); ctx.fill();
                    const by = y + 194;
                    ctx.font = f('en', 42, 700); const rw = ctx.measureText(R.rank).width + 56;
                    ctx.font = f('en', 50, 700); const bw = Math.min(ctx.measureText(R.badge).width + 80, ui.w - rw - 24);
                    const x0 = ui.cx - (bw + 24 + rw) / 2, x1 = x0 + bw + 24;
                    U.rr(ctx, x0, by - 42, bw, 84, 42); ctx.fillStyle = U.lg(ctx, x0, by - 42, x0 + bw, by + 42, [[0, U.mix(pal.accent, NAVY, 0.35)], [1, '#2c2f6e']]); ctx.fill();
                    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
                    U.rr(ctx, x1, by - 42, rw, 84, 20); ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fill(); ctx.stroke();
                    ctx.font = f('en', 50, 700); ctx.fillStyle = '#fff8e6'; U.text(ctx, R.badge, x0 + bw / 2, by + 2, bw - 40);
                    ctx.font = f('en', 42, 700); ctx.fillStyle = GOLD; U.text(ctx, R.rank, x1 + rw / 2, by + 2, rw - 24);
                } };
            },
            paintTitle(ctx, text, cx, cy, size, maxW) {
                ctx.font = f('display', size, 700); ctx.shadowColor = U.rgba(GOLD, 0.5); ctx.shadowBlur = 30;
                ctx.fillStyle = U.lg(ctx, 0, cy - size / 2, 0, cy + size / 2, [[0, '#fff7d8'], [0.55, GOLD], [1, GOLD2]]);
                U.text(ctx, text, cx, cy, maxW);
            },
            paintMsgBox(ctx, x, y, w, h) {
                U.rr(ctx, x, y, w, h, 28); ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill();
                ctx.strokeStyle = U.rgba(GOLD, 0.4); ctx.lineWidth = 2; ctx.stroke();
                ctx.fillStyle = GOLD; U.sparkle(ctx, x + 36, y, 12); ctx.fill(); U.sparkle(ctx, x + w - 36, y + h, 12); ctx.fill();
            },
            paintChip(ctx, x, y, w, h) { U.rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = U.rgba(GOLD, 0.1); ctx.fill(); ctx.strokeStyle = U.rgba(GOLD, 0.5); ctx.lineWidth = 2; ctx.stroke(); },
            paintTag(ctx, x, y, w, h) { ctx.shadowColor = U.rgba(GOLD, 0.5); ctx.shadowBlur = 18; U.rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = goldG(ctx, x, y, x + w, y + h); ctx.fill(); },
            paintFooter(ctx, W, H, ft) {
                U.foot(ctx, ft, { cx: W / 2, y1: 1742, y2: 1784, maxW: 760, f1: (s) => f('body', s, 700), s1: 40, c1: GOLD, f2: (s) => f('en', s, 500), s2: 26, c2: 'rgba(243,236,217,.62)' });
            }
        };
    })();

    // ---------- 2. 和モダン金箔 ----------
    const wamodern = (() => {
        const PAPER = '#efe6d2', INK = '#1c1612', RED = '#b3271b', GOLD = '#b98f3b', BROWN = '#6b5a44';
        const f = U.fonts({ display: SERIF, body: SERIF, en: SERIF });
        const fleck = (ctx, rnd, x, y, s, a) => {
            const n = 4 + Math.floor(rnd() * 3);
            ctx.beginPath();
            for (let i = 0; i < n; i++) { const t = i / n * TAU + rnd() * 0.8, d = s * (0.5 + rnd() * 0.7); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(t) * d * 1.4, y + Math.sin(t) * d); }
            ctx.closePath(); ctx.fillStyle = U.rgba(['#e6c15a', '#f3dc8e', '#c99a2e'][Math.floor(rnd() * 3)], a); ctx.fill();
        };
        const hanko = (ctx, cx, cy, s, text, rot, rnd, fontSize) => {
            ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
            U.rr(ctx, -s / 2, -s / 2, s, s, 8); ctx.fillStyle = RED; ctx.fill();
            ctx.strokeStyle = 'rgba(255,242,220,.85)'; ctx.lineWidth = Math.max(2, s / 30); U.rr(ctx, -s / 2 + s * 0.07, -s / 2 + s * 0.07, s * 0.86, s * 0.86, 4); ctx.stroke();
            ctx.fillStyle = 'rgba(239,230,210,.55)';
            for (let i = 0; i < 16; i++) { U.circle(ctx, (rnd() - 0.5) * s * 0.9, (rnd() - 0.5) * s * 0.9, 1 + rnd() * 2.4); ctx.fill(); }
            ctx.fillStyle = '#fff2dc'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = f('display', fontSize, 700); U.text(ctx, text, 0, 2, s * 0.8);
            ctx.restore();
        };
        return {
            id: 'wamodern', f, titleW: 700, msgW: 500, leadW: 700,
            load: [['700', 'Shippori Mincho'], ['500', 'Shippori Mincho']],
            sample: 'マヤ暦　運命の紋章KIN診断提供占SR',
            zone: { l: 170, r: 910, top: 340, bottom: 1650 }, gap: 52,
            size: { title: 150, titleMin: 44, sub: 42, lead: 50, leadLH: 74, msg: 42, msgLH: 78, msgPadX: 20, msgPadY: 50, msgLines: 5 },
            sub: { kind: 'body', w: 500, spaced: true },
            kw: { font: f('body', 34, 500), padX: 28, h: 68, gap: 16, rowGap: 14, ink: () => INK },
            tag: { font: f('body', 36, 700), padX: 34, h: 72, gap: 16, rowGap: 14, ink: () => '#fff2dc' },
            pal: (R) => ({ accent: R.accent, sub: '#8a6a28', lead: INK, msg: '#2a2018' }),
            paintBackground(ctx, W, H, R) {
                ctx.fillStyle = '#0d0a08'; ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = U.rg(ctx, W / 2, 300, 0, 1200, [[0, 'rgba(120,90,40,.3)'], [1, 'rgba(120,90,40,0)']]); ctx.fillRect(0, 0, W, H);
                const rnd = U.rng(U.hash('wa' + R.key));
                for (let i = 0; i < 70; i++) fleck(ctx, rnd, rnd() * W, rnd() * H, 2 + rnd() * 5, 0.5 + rnd() * 0.4);
            },
            paintFrame(ctx, W, H, R) {
                const x = 84, y = 96, w = W - 168, h = H - 192, rnd = U.rng(U.hash('wb' + R.key));
                ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12; ctx.fillStyle = PAPER; ctx.fillRect(x, y, w, h);
                U.flat(ctx);
                ctx.fillStyle = U.rg(ctx, W / 2, H * 0.4, 100, 1200, [[0, 'rgba(255,250,235,.55)'], [1, 'rgba(150,110,60,.2)']]); ctx.fillRect(x, y, w, h);
                ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.lineCap = 'round';
                for (let i = 0; i < 320; i++) {
                    const px = x + rnd() * w, py = y + rnd() * h, a = (rnd() - 0.5) * 0.4 + (rnd() < 0.25 ? Math.PI / 2 : 0), len = 30 + rnd() * 140;
                    ctx.strokeStyle = 'rgba(120,90,50,' + (0.04 + rnd() * 0.07).toFixed(3) + ')'; ctx.lineWidth = 1 + rnd() * 1.2;
                    U.line(ctx, px, py, px + Math.cos(a) * len, py + Math.sin(a) * len);
                }
                for (let i = 0; i < 90; i++) {
                    const tl = i % 2 === 0, dx = Math.pow(rnd(), 2.2) * 420, dy = Math.pow(rnd(), 2.2) * 300;
                    fleck(ctx, rnd, tl ? x + dx : x + w - dx, tl ? y + dy : y + h - dy, 3 + rnd() * 9, 0.55 + rnd() * 0.4);
                }
                ctx.restore();
                ctx.strokeStyle = U.rgba(GOLD, 0.9); ctx.lineWidth = 2; ctx.strokeRect(x + 26, y + 26, w - 52, h - 52);
                ctx.strokeStyle = U.rgba(GOLD, 0.5); ctx.lineWidth = 1; ctx.strokeRect(x + 38, y + 38, w - 76, h - 76);
                hanko(ctx, 846, 238, 128, R.rank, -0.07, rnd, 48);
            },
            head(ctx, R, ui, pal) {
                return { h: 150, gap: 56, paint(y) {
                    ctx.font = f('body', 34, 500); ctx.fillStyle = BROWN; U.text(ctx, U.spaced('マヤ暦　運命の紋章'), ui.cx, y + 20, ui.w);
                    ctx.strokeStyle = U.rgba(GOLD, 0.9); ctx.lineWidth = 2; U.line(ctx, ui.cx - 130, y + 66, ui.cx - 14, y + 66); U.line(ctx, ui.cx + 14, y + 66, ui.cx + 130, y + 66);
                    ctx.fillStyle = RED; U.circle(ctx, ui.cx, y + 66, 5); ctx.fill();
                    ctx.font = f('en', 62, 700); const tw = Math.min(ui.w - 70, ctx.measureText(R.badge).width), x0 = ui.cx - (tw + 56) / 2;
                    U.circle(ctx, x0 + 14, y + 116, 14); ctx.fillStyle = pal.accent; ctx.fill(); ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
                    ctx.fillStyle = INK; U.text(ctx, R.badge, x0 + 56 + tw / 2, y + 118, tw);
                } };
            },
            paintTitle(ctx, text, cx, cy, size, maxW) {
                ctx.font = f('display', size, 700); ctx.fillStyle = 'rgba(201,154,46,.55)'; U.text(ctx, text, cx + 4, cy + 5, maxW);
                ctx.fillStyle = INK; U.text(ctx, text, cx, cy, maxW);
            },
            paintMsgBox(ctx, x, y, w, h) {
                ctx.strokeStyle = U.rgba(GOLD, 0.9); ctx.lineWidth = 2; U.line(ctx, x, y + 8, x + w, y + 8); U.line(ctx, x, y + h - 8, x + w, y + h - 8);
                ctx.fillStyle = RED; U.diamond(ctx, x + w / 2, y + 8, 9); ctx.fill(); U.diamond(ctx, x + w / 2, y + h - 8, 9); ctx.fill();
            },
            paintChip(ctx, x, y, w, h) { ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = 'rgba(150,110,40,.6)'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h); },
            paintTag(ctx, x, y, w, h) { U.rr(ctx, x, y, w, h, 4); ctx.fillStyle = RED; ctx.fill(); ctx.strokeStyle = U.rgba('#c99a2e', 0.9); ctx.lineWidth = 2; ctx.stroke(); },
            paintFooter(ctx, W, H, ft, R) {
                ctx.strokeStyle = U.rgba(GOLD, 0.8); ctx.lineWidth = 2; U.line(ctx, W / 2 - 220, 1676, W / 2 + 220, 1676);
                U.foot(ctx, ft, { cx: W / 2 - 30, y1: 1730, y2: 1772, maxW: 600, f1: (s) => f('body', s, 700), s1: 40, c1: '#3a2c1e', f2: (s) => f('body', s, 500), s2: 26, c2: BROWN });
                hanko(ctx, 886, 1750, 62, '占', 0.06, U.rng(U.hash('wh' + R.key)), 34);
            }
        };
    })();

    // ---------- 3. ポップガチャ ----------
    const pop = (() => {
        const INK = '#4a3a66', PINK = '#e8458f', PAL = ['#ff5fa2', '#ffc93c', '#5fe0c0', '#6fc8ff', '#9b8cff', '#ff9a5a'];
        const CHIP_BG = ['#fff6d6', '#ffe3f1', '#dcf8ef', '#e0f2ff'], CHIP_LN = ['#ffd666', '#ff9fc4', '#7fe0c0', '#8fd3ff'];
        const f = U.fonts({ display: MARU, body: MARU, en: MARU });
        const acc = (R) => (U.sat(R.accent) < 0.2 ? '#9b8cff' : R.accent);   // 白KINの灰色が浮くので補正
        const confetti = (ctx, rnd, n, y0, y1) => {
            for (let i = 0; i < n; i++) {
                const s = 12 + rnd() * 20, c = PAL[Math.floor(rnd() * PAL.length)], k = Math.floor(rnd() * 4);
                ctx.save(); ctx.translate(rnd() * 1080, y0 + rnd() * (y1 - y0)); ctx.rotate(rnd() * TAU);
                ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = 6; ctx.lineCap = 'round';
                if (k === 0) ctx.fillRect(-s, -s / 2.4, s * 2, s / 1.2);
                else if (k === 1) { U.circle(ctx, 0, 0, s / 2); ctx.fill(); }
                else if (k === 2) { U.star(ctx, 0, 0, s, s * 0.45, 0); ctx.fill(); }
                else { ctx.beginPath(); ctx.moveTo(-s, 0); ctx.quadraticCurveTo(-s / 2, -s, 0, 0); ctx.quadraticCurveTo(s / 2, s, s, 0); ctx.stroke(); }
                ctx.restore();
            }
        };
        const capsule = (ctx, cx, cy, r, c) => {
            ctx.save(); U.circle(ctx, cx, cy, r); ctx.clip();
            ctx.fillStyle = U.lg(ctx, cx - r, cy - r, cx + r, cy, [[0, U.mix(c, '#ffffff', 0.25)], [1, c]]); ctx.fillRect(cx - r, cy - r, r * 2, r);
            ctx.fillStyle = '#fff'; ctx.fillRect(cx - r, cy, r * 2, r); ctx.fillStyle = 'rgba(160,140,200,.25)'; ctx.fillRect(cx - r, cy + r * 0.55, r * 2, r);
            ctx.restore();
            ctx.strokeStyle = INK; ctx.lineWidth = 8; U.circle(ctx, cx, cy, r); ctx.stroke(); U.line(ctx, cx - r, cy, cx + r, cy);
            ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.7, Math.PI * 1.15, Math.PI * 1.4); ctx.stroke();
        };
        return {
            id: 'pop', f, titleW: 900, msgW: 700, leadW: 900,
            load: [['900', 'Zen Maru Gothic'], ['700', 'Zen Maru Gothic']],
            sample: 'KINガチャ けっか発表！マヤ暦KIN診断提供 SSR',
            zone: { l: 140, r: 940, top: 430, bottom: 1640 }, gap: 40,
            size: { title: 160, titleMin: 44, sub: 46, lead: 52, leadLH: 72, msg: 44, msgLH: 72, msgPadX: 34, msgPadY: 36, msgLines: 5 },
            sub: { kind: 'body', w: 900, spaced: false },
            kw: { font: f('body', 36, 700), padX: 32, h: 76, gap: 16, rowGap: 14, ink: () => INK },
            tag: { font: f('body', 40, 900), padX: 40, h: 82, gap: 16, rowGap: 14, ink: () => '#5a3a00' },
            pal: (R) => ({ accent: acc(R), sub: PINK, lead: INK, msg: INK }),
            paintBackground(ctx, W, H, R) {
                ctx.fillStyle = U.lg(ctx, 0, 0, W, H, [[0, '#ffd6ea'], [0.5, '#e4e8ff'], [1, '#fff0c4']]); ctx.fillRect(0, 0, W, H);
                [[120, 160, 260, '#fff8c8'], [980, 420, 300, '#cfeeff'], [60, 1500, 320, '#d4f7e8'], [1000, 1750, 280, '#ffd0e6']].forEach((b) => { ctx.fillStyle = U.rgba(b[3], 0.8); U.circle(ctx, b[0], b[1], b[2]); ctx.fill(); });
                ctx.fillStyle = 'rgba(255,255,255,.6)';
                for (let y = 0, r = 0; y < H + 60; y += 78, r++) for (let x = (r % 2) * 45; x < W + 60; x += 90) { U.circle(ctx, x, y, 9); ctx.fill(); }
                confetti(ctx, U.rng(U.hash('pop' + R.key)), 60, 0, H);
            },
            paintFrame(ctx, W, H, R) {
                const c = acc(R);
                U.rr(ctx, 70, 316, 940, 1490, 84); ctx.fillStyle = 'rgba(255,120,185,.5)'; ctx.fill();
                U.rr(ctx, 70, 300, 940, 1490, 84); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 14; ctx.strokeStyle = c; ctx.stroke();
                U.rr(ctx, 100, 330, 880, 1410, 60); ctx.setLineDash([2, 22]); ctx.lineCap = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = U.rgba(c, 0.45); ctx.stroke(); ctx.setLineDash([]);
                const rnd = U.rng(U.hash('pf' + R.key)); confetti(ctx, rnd, 9, 0, 250); confetti(ctx, rnd, 7, 1800, H);
                capsule(ctx, W / 2, 300, 100, c);
            },
            head(ctx, R, ui, pal) {
                return { h: 184, gap: 40, paint(y) {
                    ctx.font = f('en', 40, 900); ctx.fillStyle = PINK; U.text(ctx, 'KINガチャ けっか発表！', ui.cx, y + 20, ui.w);
                    const by = y + 128, c = pal.accent;
                    ctx.font = f('en', 54, 900); const gap = 26, rd = 108, bw = Math.min(ctx.measureText(R.badge).width + 70, ui.w - gap - rd);
                    const x0 = ui.cx - (bw + gap + rd) / 2;
                    U.rr(ctx, x0, by - 46, bw, 92, 46); ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.stroke();
                    ctx.fillStyle = U.lum(c) > 0.62 ? INK : '#fff'; U.text(ctx, R.badge, x0 + bw / 2, by + 2, bw - 30);
                    const rx = x0 + bw + gap + rd / 2;
                    U.star(ctx, rx, by, rd / 2 + 4, rd / 2 - 8, 0, 14); ctx.fillStyle = '#ffd666'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
                    ctx.font = f('en', 40, 900); ctx.fillStyle = INK; U.text(ctx, R.rank, rx, by + 2, rd - 26);
                } };
            },
            paintTitle(ctx, text, cx, cy, size, maxW, R) {
                ctx.font = f('display', size, 900); ctx.fillStyle = U.mix(acc(R), '#ffffff', 0.55); U.text(ctx, text, cx, cy + 9, maxW);
                ctx.fillStyle = INK; U.text(ctx, text, cx, cy, maxW);
            },
            paintMsgBox(ctx, x, y, w, h) {
                U.rr(ctx, x, y, w, h, 44); ctx.fillStyle = '#fff3fa'; ctx.fill(); ctx.strokeStyle = '#ffc4de'; ctx.lineWidth = 5; ctx.stroke();
                ctx.beginPath(); ctx.moveTo(x + w / 2 - 28, y + 3); ctx.lineTo(x + w / 2, y - 28); ctx.lineTo(x + w / 2 + 28, y + 3); ctx.fill(); ctx.stroke();
                ctx.fillStyle = '#fff3fa'; ctx.fillRect(x + w / 2 - 24, y + 1, 48, 6);
            },
            paintChip(ctx, x, y, w, h, i) { U.rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = CHIP_BG[i % 4]; ctx.fill(); ctx.strokeStyle = CHIP_LN[i % 4]; ctx.lineWidth = 4; ctx.stroke(); },
            paintTag(ctx, x, y, w, h) {
                U.rr(ctx, x, y + 5, w, h, h / 2); ctx.fillStyle = '#e09a1c'; ctx.fill();
                U.rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = U.lg(ctx, 0, y, 0, y + h, [[0, '#ffe08a'], [1, '#ffb938']]); ctx.fill();
            },
            paintFooter(ctx, W, H, ft) {
                [PAL[0], PAL[1], PAL[2]].forEach((c, i) => { ctx.fillStyle = c; U.circle(ctx, W / 2 + (i - 1) * 40, 1656, 9); ctx.fill(); });
                U.foot(ctx, ft, { cx: W / 2, y1: 1694, y2: 1726, maxW: 760, f1: (s) => f('body', s, 900), s1: 38, c1: INK, f2: (s) => f('body', s, 700), s2: 24, c2: '#7a6a99' });
            }
        };
    })();

    // ---------- 4. 激アツ確変 ----------
    const fever = (() => {
        const GOLD = '#ffd23f', DARK = '#5a0a05';
        const f = U.fonts({ display: GOTHIC, body: GOTHIC, en: GOTHIC }, true);
        const RANKC = { R: ['#ffffff', '#c9ccd8'], SR: ['#e6fbff', '#58d6ff'], SSR: ['#fff6c0', '#ffb81c'] };
        const rankFill = (ctx, rank, x0, y0, x1, y1) => (rank === 'UR'
            ? U.lg(ctx, x0, y0, x1, y1, [[0, '#ff3b3b'], [0.2, '#ffb13b'], [0.4, '#fff23b'], [0.6, '#3bff6e'], [0.8, '#3bb5ff'], [1, '#b43bff']])
            : U.lg(ctx, 0, y0, 0, y1, [[0, (RANKC[rank] || RANKC.R)[0]], [1, (RANKC[rank] || RANKC.R)[1]]]));
        const stripes = (ctx, x, y, w, h) => {
            ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.fillStyle = '#12090a'; ctx.fillRect(x, y, w, h); ctx.fillStyle = GOLD;
            for (let sx = x - h; sx < x + w; sx += 56) { ctx.beginPath(); ctx.moveTo(sx, y + h); ctx.lineTo(sx + 28, y + h); ctx.lineTo(sx + 28 + h, y); ctx.lineTo(sx + h, y); ctx.closePath(); ctx.fill(); }
            ctx.restore();
        };
        const glowStar = (ctx, x, y, r) => { ctx.shadowColor = 'rgba(255,170,40,.9)'; ctx.shadowBlur = 20; ctx.fillStyle = GOLD; U.star(ctx, x, y, r, r * 0.45); ctx.fill(); U.flat(ctx); };
        return {
            id: 'fever', f, titleW: 900, msgW: 700, leadW: 700,
            load: [['900', 'Noto Sans JP'], ['700', 'Noto Sans JP']],
            sample: 'MAYA KIN 確　変　突　入 !! マヤ暦KIN診断提供 SSR',
            zone: { l: 100, r: 980, top: 140, bottom: 1680 }, gap: 34,
            size: { title: 130, titleMin: 44, sub: 44, lead: 50, leadLH: 68, msg: 40, msgLH: 64, msgPadX: 36, msgPadY: 30, msgLines: 5 },
            sub: { kind: 'body', w: 900, spaced: false },
            kw: { font: f('body', 32, 700), padX: 34, h: 64, gap: 16, rowGap: 12, ink: () => '#fff' },
            tag: { font: f('body', 60, 900), padX: 60, textPad: 130, h: 92, gap: 16, rowGap: 14, band: true, ink: () => '#fff', outline: { w: 10, color: DARK } },
            pal: (R) => ({ accent: R.accent, sub: GOLD, lead: '#fff', msg: '#fff' }),
            paintBackground(ctx, W, H, R) {
                const cx = W / 2, cy = 400, N = 44, rnd = U.rng(U.hash('fv' + R.key));
                ctx.fillStyle = '#0a0202'; ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = U.rg(ctx, cx, cy, 0, 1500, [[0, 'rgba(255,110,40,.95)'], [0.3, 'rgba(200,24,12,.8)'], [1, 'rgba(50,4,4,.9)']]);
                for (let i = 0; i < N; i += 2) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, 1800, i / N * TAU + 0.05, (i + 1) / N * TAU + 0.05); ctx.closePath(); ctx.fill(); }
                ctx.fillStyle = U.rg(ctx, cx, cy, 0, 560, [[0, 'rgba(255,240,170,.75)'], [0.4, 'rgba(255,150,40,.35)'], [1, 'rgba(255,60,20,0)']]); ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = U.rg(ctx, cx, H, 0, 900, [[0, 'rgba(255,60,20,.6)'], [1, 'rgba(255,60,20,0)']]); ctx.fillRect(0, 0, W, H);
                ctx.lineCap = 'round';
                for (let i = 0; i < 70; i++) {
                    const a = rnd() * TAU, r0 = 520 + rnd() * 500, r1 = r0 + 120 + rnd() * 380;
                    ctx.strokeStyle = 'rgba(255,230,190,' + (0.06 + rnd() * 0.16).toFixed(2) + ')'; ctx.lineWidth = 2 + rnd() * 5;
                    U.line(ctx, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
                }
                ctx.fillStyle = U.rg(ctx, W / 2, H / 2, 600, 1250, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.72)']]); ctx.fillRect(0, 0, W, H);
            },
            paintFrame(ctx, W, H) {
                stripes(ctx, 56, 60, W - 112, 38); stripes(ctx, 56, H - 98, W - 112, 38);
                ctx.shadowColor = 'rgba(255,70,30,.9)'; ctx.shadowBlur = 34; ctx.lineWidth = 12; ctx.strokeStyle = U.lg(ctx, 0, 0, W, H, [[0, '#fff1a8'], [0.5, '#ffb81c'], [1, '#ffe27a']]);
                ctx.strokeRect(30, 30, W - 60, H - 60); U.flat(ctx); ctx.strokeStyle = '#ff5a2a'; ctx.lineWidth = 3; ctx.strokeRect(52, 52, W - 104, H - 104);
                ctx.fillStyle = GOLD;
                [[30, 30, 1, 1], [W - 30, 30, -1, 1], [30, H - 30, 1, -1], [W - 30, H - 30, -1, -1]].forEach((c) => {
                    ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] + 110 * c[2], c[1]); ctx.lineTo(c[0], c[1] + 110 * c[3]); ctx.closePath(); ctx.fill();
                });
            },
            head(ctx, R, ui, pal) {
                return { h: 56 + 12 + 270 + 8 + 88, gap: 40, paint(y) {
                    const label = '確　変　突　入 !!';
                    ctx.font = f('en', 32, 900); const pw = Math.min(ui.w, ctx.measureText(label).width + 100), px = ui.cx - pw / 2;
                    U.skew(ctx, px, y, pw, 56, 16); ctx.fillStyle = U.lg(ctx, 0, y, 0, y + 56, [[0, '#ff4a2a'], [1, '#b30f08']]); ctx.fill(); ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.stroke();
                    ctx.fillStyle = '#fff'; U.text(ctx, label, ui.cx, y + 30, pw - 60);
                    const cy = y + 68 + 135, rs = U.fit(ctx, R.rank, (s) => f('en', s, 900), 300, 120, ui.w * 0.82);
                    ctx.lineJoin = 'round'; ctx.lineWidth = rs * 0.1; ctx.strokeStyle = DARK; ctx.shadowColor = 'rgba(255,120,30,.95)'; ctx.shadowBlur = 44;
                    U.stext(ctx, R.rank, ui.cx, cy, ui.w * 0.82); U.flat(ctx);
                    ctx.fillStyle = rankFill(ctx, R.rank, ui.l, cy - rs / 2, ui.r, cy + rs / 2); U.text(ctx, R.rank, ui.cx, cy, ui.w * 0.82);
                    [[ui.l + 44, cy - 56, 36], [ui.l + 44, cy + 58, 24], [ui.r - 44, cy - 56, 36], [ui.r - 44, cy + 58, 24]].forEach((s) => glowStar(ctx, s[0], s[1], s[2]));
                    const by = y + 68 + 270 + 8;
                    ctx.font = f('en', 56, 900); const bw = Math.min(ui.w, ctx.measureText(R.badge).width + 140), bx = ui.cx - bw / 2;
                    U.skew(ctx, bx, by, bw, 88, 20); ctx.fillStyle = U.lg(ctx, 0, by, 0, by + 88, [[0, '#fff2a0'], [1, '#ffb81c']]); ctx.fill(); ctx.strokeStyle = DARK; ctx.lineWidth = 5; ctx.stroke();
                    U.skew(ctx, bx + 14, by + 14, 38, 60, 8); ctx.fillStyle = pal.accent; ctx.fill();
                    ctx.fillStyle = '#2a0500'; U.text(ctx, R.badge, ui.cx + 22, by + 46, bw - 120);
                } };
            },
            paintTitle(ctx, text, cx, cy, size, maxW) {
                ctx.font = f('display', size, 900); ctx.lineJoin = 'round'; ctx.lineWidth = 16; ctx.strokeStyle = DARK; ctx.shadowColor = 'rgba(255,90,40,.85)'; ctx.shadowBlur = 30;
                U.stext(ctx, text, cx, cy, maxW); U.flat(ctx);
                ctx.fillStyle = U.lg(ctx, 0, cy - size / 2, 0, cy + size / 2, [[0, '#ffffff'], [0.5, GOLD], [1, '#ff6a2a']]); U.text(ctx, text, cx, cy, maxW);
            },
            paintMsgBox(ctx, x, y, w, h) {
                ctx.fillStyle = 'rgba(30,4,4,.82)'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
                ctx.strokeStyle = '#ff5a2a'; ctx.lineWidth = 8;
                [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach((c) => {
                    ctx.beginPath(); ctx.moveTo(c[0] + 36 * c[2], c[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(c[0], c[1] + 36 * c[3]); ctx.stroke();
                });
            },
            paintChip(ctx, x, y, w, h) { U.skew(ctx, x, y, w, h, 12); ctx.fillStyle = 'rgba(255,90,42,.22)'; ctx.fill(); ctx.strokeStyle = '#ff8c46'; ctx.lineWidth = 3; ctx.stroke(); },
            paintTag(ctx, x, y, w, h) {
                ctx.shadowColor = 'rgba(255,80,40,.95)'; ctx.shadowBlur = 26; U.skew(ctx, x, y, w, h, 28);
                ctx.fillStyle = U.lg(ctx, x, 0, x + w, 0, [[0, '#ff3d2e'], [0.5, '#ff9a1f'], [1, '#ff3d2e']]); ctx.fill(); U.flat(ctx); ctx.strokeStyle = GOLD; ctx.lineWidth = 5; ctx.stroke();
                glowStar(ctx, x + 66, y + h / 2, 24); glowStar(ctx, x + w - 66, y + h / 2, 24);
            },
            paintFooter(ctx, W, H, ft) {
                U.skew(ctx, 220, 1712, W - 440, 96, 22); ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fill(); ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
                U.foot(ctx, ft, { cx: W / 2, y1: 1746, y2: 1788, maxW: 520, f1: (s) => f('body', s, 900), s1: 38, c1: '#fff', f2: (s) => f('body', s, 700), s2: 24, c2: GOLD });
            }
        };
    })();

    const themes = { tarot, wamodern, pop, fever };
    const IDS = ['tarot', 'wamodern', 'pop', 'fever'];

    root.StageShareThemes = {
        /** 未知の id は tarot に戻す */
        get(id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(themes, id) ? themes[id] : themes.tarot; },
        ids() { return IDS.slice(); },
        util: U
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
