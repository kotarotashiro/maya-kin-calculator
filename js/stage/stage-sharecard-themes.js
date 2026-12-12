/**
 * Stage Edition: シェアカード画像のテーマ3種（Canvas の図形と文字だけで描く。外部画像なし）
 * 読み込み時に DOM を触らない。公開: StageShareThemes = { get(id), ids(), register(id, theme), util }
 * 星巡りの刻は stage-sharecard-chrono.js、ポップは stage-sharecard-pop.js（どちらもこのファイルのあとに読み込む）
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
            sample: 'MAYA KIN DIVINATION マヤ暦KIN診断提供',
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
                    const by = y + 194;   // KIN バッジだけを中央に（タロットはレア度を描かない）
                    ctx.font = f('en', 50, 700); const bw = Math.min(ctx.measureText(R.badge).width + 80, ui.w);
                    const x0 = ui.cx - bw / 2;
                    U.rr(ctx, x0, by - 42, bw, 84, 42); ctx.fillStyle = U.lg(ctx, x0, by - 42, x0 + bw, by + 42, [[0, U.mix(pal.accent, NAVY, 0.35)], [1, '#2c2f6e']]); ctx.fill();
                    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
                    ctx.font = f('en', 50, 700); ctx.fillStyle = '#fff8e6'; U.text(ctx, R.badge, ui.cx, by + 2, bw - 40);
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

    // ---------- 2. ポップガチャ は stage-sharecard-pop.js（register で追加。読み込み順はどちらでも可。先に読まれたら StageShareThemesPending 経由で取り込む） ----------

    const themes = { tarot };
    const IDS = ['chrono', 'tarot', 'pop'];

    const warned = {};
    root.StageShareThemes = {
        /** 未知の id は tarot に戻す。既知の id なのに未登録（ファイルが無い・読み込み順が違う）のときは、黙らず1回だけ警告する */
        get(id) {
            if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(themes, id)) return themes[id];
            if (typeof id === 'string' && IDS.indexOf(id) >= 0 && !warned[id]) {
                warned[id] = true;
                try { root.console.warn('[stage] share card theme "' + id + '" is not registered; using tarot'); } catch (e) { /* 警告の失敗で止めない */ }
            }
            return themes.tarot;
        },
        ids() { return IDS.slice(); },
        /** 別ファイルのテーマを足す（既知の id で、まだ無いときだけ。無いままだと get は tarot に戻る） */
        register(id, theme) { if (IDS.indexOf(id) >= 0 && theme && !Object.prototype.hasOwnProperty.call(themes, id)) themes[id] = theme; },
        util: U
    };
    // 別ファイルのテーマが、このファイルより先に読まれていたとき（stage-sharecard-pop.js が積んだ build 関数）をここで取り込む
    const pending = root.StageShareThemesPending;
    root.StageShareThemesPending = [];
    if (Array.isArray(pending)) {
        pending.forEach((build) => {
            try { build(root.StageShareThemes); } catch (e) { try { root.console.warn('[stage] share card theme failed to load', e); } catch (e2) { /* noop */ } }
        });
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
