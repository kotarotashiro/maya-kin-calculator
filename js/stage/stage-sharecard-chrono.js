/**
 * Stage Edition: シェアカード画像「星巡りの刻」テーマ（Canvas の図形と文字だけで描く。外部画像なし）
 * 本体の見た目（css/stage/theme-chrono.css と 3D の演出）とお揃い:
 *   深い宇宙・繊細な星屑・くすんだ真鍮の極細二重枠・3重の天球儀リングと羅針盤・「観測記録」の鑑定文の枠。
 * 構図: 上に天球儀 → 「OBSERVATION RECORD」と KIN の札（レア度は描かない）→ 紋章名 → 音 → 一言 → 観測記録の枠 → キーワード → 印 → フッター。
 * stage-sharecard-themes.js のあとに読み込む（StageShareThemes.register で自分を足す）。先に読まれても、themes.js が StageShareThemesPending から取り込む。読み込み時に DOM を触らない。
 * 文字は必ず U.text（fillText に maxWidth を必ず渡す）で描く。乱数は固定シード（毎回同じ見た目）。
 */
(function (root) {
    'use strict';

    /** テーマの定義。StageShareThemes が使えるようになってから呼ぶ（util を使うため） */
    function build(Ts) {
        const U = Ts.util;
        const TAU = Math.PI * 2;
        const SERIF = '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
        const CINZEL = '"Cinzel", "Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif';
        const BRASS = '#d6b26b', BRASS_DK = '#a98343', HI = '#f2dfa8', HI2 = '#f6e8bd', SILVER = '#edf1fa', INK_DK = '#15110a';
        const f = U.fonts({ display: SERIF, body: SERIF, en: CINZEL });
        const acc = (R) => (U.lum(R.accent) < 0.28 ? U.mix(R.accent, '#ffffff', 0.55) : R.accent);   // 黒・濃い紋章色が背景に沈まないよう明るくする
        const brassG = (ctx, x0, y0, x1, y1) => U.lg(ctx, x0, y0, x1, y1, [[0, HI], [0.5, BRASS], [1, BRASS_DK]]);

        // ---- 部品 ----
        /** 角を落とした板（八角形に近い札） */
        const plate = (ctx, x, y, w, h, c) => {
            ctx.beginPath(); ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c); ctx.lineTo(x + w, y + h - c);
            ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h); ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c); ctx.closePath();
        };
        /** 十字星（四隅の飾り）: 十字の線と、真ん中の小さなひし形 */
        const cross = (ctx, x, y, r) => {
            ctx.lineWidth = 2; ctx.lineCap = 'round';
            U.line(ctx, x - r, y, x + r, y); U.line(ctx, x, y - r, x, y + r);
            U.diamond(ctx, x, y, r * 0.32); ctx.fill();
        };
        /** 目盛り（横）: x0〜x1 を step ごとに、長短の線を交互に */
        const ruler = (ctx, x0, x1, y, step, dir, long, short) => {
            for (let x = x0, i = 0; x <= x1; x += step, i++) U.line(ctx, x, y, x, y + dir * (i % 5 === 0 ? long : short));
        };
        const orbit = (ctx, cx, cy, rx, ry, rot) => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, rot, 0, TAU); };
        const onOrbit = (cx, cy, rx, ry, rot, t) => [
            cx + rx * Math.cos(t) * Math.cos(rot) - ry * Math.sin(t) * Math.sin(rot),
            cy + rx * Math.cos(t) * Math.sin(rot) + ry * Math.sin(t) * Math.cos(rot)
        ];
        /** 3重の天球儀リング + 外周の目盛り + 羅針盤の星。リング上の光の粒は R.accent・シャンパンゴールド・白銀 */
        const armillary = (ctx, cx, cy, R, color) => {
            const rx = 122, ry = 42;
            ctx.lineCap = 'round';
            ctx.strokeStyle = U.rgba(BRASS, 0.45); ctx.lineWidth = 2; U.circle(ctx, cx, cy, rx + 14); ctx.stroke();
            ctx.strokeStyle = U.rgba(BRASS, 0.9); ctx.lineWidth = 3; U.circle(ctx, cx, cy, rx); ctx.stroke();
            for (let i = 0; i < 36; i++) { const a = i * TAU / 36, r1 = rx + 4, r2 = rx + (i % 9 === 0 ? 24 : 10); U.line(ctx, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); }
            [0, Math.PI / 3, 2 * Math.PI / 3].forEach((rot, i) => {
                orbit(ctx, cx, cy, rx - 2, ry, rot);
                ctx.strokeStyle = U.lg(ctx, cx - rx, cy - ry, cx + rx, cy + ry, [[0, U.rgba(HI, 0.95)], [0.5, U.rgba(BRASS, 0.8)], [1, U.rgba(BRASS_DK, 0.9)]]);
                ctx.lineWidth = 4 - i * 0.5; ctx.stroke();
            });
            const dots = [[0, 1.1, color], [Math.PI / 3, 3.9, HI], [2 * Math.PI / 3, 5.5, SILVER]];
            dots.forEach((d) => {
                const p = onOrbit(cx, cy, rx - 2, ry, d[0], d[1]);
                ctx.shadowColor = U.rgba(d[2], 0.95); ctx.shadowBlur = 22; ctx.fillStyle = d[2]; U.circle(ctx, p[0], p[1], 8); ctx.fill(); U.flat(ctx);
                ctx.strokeStyle = U.rgba(SILVER, 0.9); ctx.lineWidth = 2; U.circle(ctx, p[0], p[1], 8); ctx.stroke();
            });
            ctx.shadowColor = U.rgba(HI, 0.7); ctx.shadowBlur = 24; ctx.fillStyle = HI; U.star(ctx, cx, cy, 36, 8, -Math.PI / 2, 8); ctx.fill(); U.flat(ctx);
            ctx.fillStyle = INK_DK; U.circle(ctx, cx, cy, 6); ctx.fill();
            ctx.fillStyle = BRASS; ctx.beginPath(); ctx.moveTo(cx, cy - rx - 34); ctx.lineTo(cx + 9, cy - rx - 18); ctx.lineTo(cx - 9, cy - rx - 18); ctx.closePath(); ctx.fill();   // 北の印
        };

        return {
            id: 'chrono', f, titleW: 700, msgW: 500, leadW: 700,
            load: [['700', 'Cinzel'], ['700', 'Shippori Mincho'], ['500', 'Shippori Mincho']],
            sample: 'OBSERVATION RECORD マヤ暦KIN診断提供',
            zone: { l: 150, r: 930, top: 396, bottom: 1650 }, gap: 42,
            size: { title: 140, titleMin: 44, sub: 42, lead: 48, leadLH: 68, msg: 40, msgLH: 64, msgPadX: 36, msgPadY: 42, msgLines: 5 },
            sub: { kind: 'body', w: 500, spaced: true },
            kw: { font: f('body', 32, 500), padX: 28, h: 62, gap: 14, rowGap: 12, ink: () => SILVER },
            tag: { font: f('body', 34, 700), padX: 34, h: 68, gap: 14, rowGap: 12, ink: () => INK_DK },
            pal: (R) => ({ accent: acc(R), sub: BRASS, lead: SILVER, msg: SILVER }),
            paintBackground(ctx, W, H, R) {
                ctx.fillStyle = U.lg(ctx, 0, 0, 0, H, [[0, '#04061a'], [0.5, '#070a18'], [1, '#0b1030']]); ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = U.rg(ctx, W * 0.16, 460, 0, 760, [[0, 'rgba(62,84,176,.26)'], [1, 'rgba(62,84,176,0)']]); ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = U.rg(ctx, W * 0.86, 1500, 0, 820, [[0, 'rgba(112,84,150,.2)'], [1, 'rgba(112,84,150,0)']]); ctx.fillRect(0, 0, W, H);
                ctx.save(); ctx.translate(W / 2, H * 0.46); ctx.rotate(-0.62);   // 天の川: 斜めの淡い帯
                ctx.fillStyle = U.lg(ctx, 0, -280, 0, 280, [[0, 'rgba(170,185,235,0)'], [0.5, 'rgba(170,185,235,.11)'], [1, 'rgba(170,185,235,0)']]); ctx.fillRect(-1700, -280, 3400, 560);
                ctx.restore();
                const rnd = U.rng(U.hash('chrono' + R.key));
                for (let i = 0; i < 300; i++) {
                    const x = rnd() * W, y = rnd() * H, big = rnd() < 0.1;
                    ctx.fillStyle = rnd() < 0.25 ? U.rgba(HI, 0.3 + rnd() * 0.5) : 'rgba(238,244,255,' + (0.22 + rnd() * 0.6).toFixed(2) + ')';
                    U.circle(ctx, x, y, big ? 1.6 + rnd() * 1.1 : 0.6 + rnd() * 0.9); ctx.fill();
                }
                ctx.fillStyle = U.rgba(HI, 0.85);
                for (let i = 0; i < 10; i++) { U.sparkle(ctx, 60 + rnd() * (W - 120), 60 + rnd() * (H - 120), 9 + rnd() * 11); ctx.fill(); }
                ctx.strokeStyle = U.rgba(BRASS, 0.07); ctx.lineWidth = 3;   // 大きな天球の輪と目盛り（本文の後ろにごく淡く）
                [430, 520].forEach((r) => { U.circle(ctx, W / 2, 1010, r); ctx.stroke(); });
                ctx.lineWidth = 2;
                for (let i = 0; i < 72; i++) { const a = i * TAU / 72, r2 = 520 + (i % 6 === 0 ? 34 : 18); U.line(ctx, W / 2 + Math.cos(a) * 520, 1010 + Math.sin(a) * 520, W / 2 + Math.cos(a) * r2, 1010 + Math.sin(a) * r2); }
            },
            paintFrame(ctx, W, H, R) {
                plate(ctx, 64, 84, W - 128, H - 168, 22);
                ctx.fillStyle = U.lg(ctx, 0, 84, 0, H - 84, [[0, 'rgba(14,22,56,.6)'], [1, 'rgba(5,8,24,.72)']]); ctx.fill();
                ctx.shadowColor = U.rgba(BRASS, 0.4); ctx.shadowBlur = 22; ctx.lineWidth = 5; ctx.strokeStyle = brassG(ctx, 0, 84, W, H - 84); ctx.stroke();
                U.flat(ctx); plate(ctx, 88, 108, W - 176, H - 216, 14); ctx.lineWidth = 1.6; ctx.strokeStyle = U.rgba(BRASS, 0.6); ctx.stroke();
                ctx.strokeStyle = U.rgba(HI, 0.95); ctx.fillStyle = HI;
                [[88, 108], [W - 88, 108], [88, H - 108], [W - 88, H - 108]].forEach((p) => cross(ctx, p[0], p[1], 16));
                ctx.strokeStyle = U.rgba(BRASS, 0.5); ctx.lineWidth = 2;   // 下の目盛り（枠の内側に、中央の約半分だけ。上は天球儀があるので付けない）
                ruler(ctx, 330, 750, H - 112, 14, -1, 14, 7);
                armillary(ctx, W / 2, 250, R, acc(R));
                ctx.strokeStyle = U.rgba(BRASS, 0.65); ctx.lineWidth = 2; ctx.fillStyle = BRASS;
                U.line(ctx, 230, 1684, 478, 1684); U.line(ctx, 602, 1684, 850, 1684);
                U.circle(ctx, W / 2, 1684, 16); ctx.stroke(); U.circle(ctx, W / 2, 1684, 8); ctx.stroke(); U.circle(ctx, W / 2, 1684, 3); ctx.fill();
            },
            head(ctx, R, ui, pal) {
                return { h: 164, gap: 46, paint(y) {
                    ctx.font = f('en', 26, 700); ctx.fillStyle = BRASS; U.text(ctx, U.spaced('OBSERVATION RECORD'), ui.cx, y + 12, ui.w);
                    const by = y + 104;   // KIN の札だけを中央に（レア度は描かない）
                    ctx.font = f('en', 52, 700); const bw = Math.min(Math.ceil(ctx.measureText(R.badge).width) + 120, ui.w), x0 = ui.cx - bw / 2;
                    plate(ctx, x0, by - 42, bw, 84, 14); ctx.fillStyle = U.lg(ctx, 0, by - 42, 0, by + 42, [[0, 'rgba(26,36,80,.95)'], [1, 'rgba(8,12,34,.95)']]); ctx.fill();
                    ctx.strokeStyle = brassG(ctx, x0, by - 42, x0 + bw, by + 42); ctx.lineWidth = 3; ctx.stroke();
                    plate(ctx, x0 + 7, by - 35, bw - 14, 70, 9); ctx.strokeStyle = U.rgba(BRASS, 0.4); ctx.lineWidth = 1.4; ctx.stroke();
                    ctx.fillStyle = pal.accent; U.diamond(ctx, x0 + 44, by, 11); ctx.fill(); ctx.strokeStyle = U.rgba(SILVER, 0.85); ctx.lineWidth = 2; ctx.stroke();
                    ctx.font = f('en', 52, 700); ctx.fillStyle = HI2; U.text(ctx, R.badge, ui.cx + 24, by + 2, bw - 110);
                } };
            },
            paintTitle(ctx, text, cx, cy, size, maxW) {
                ctx.font = f('display', size, 700); ctx.shadowColor = U.rgba(BRASS, 0.5); ctx.shadowBlur = 30;
                ctx.fillStyle = U.lg(ctx, 0, cy - size / 2, 0, cy + size / 2, [[0, '#fff6d8'], [0.55, HI], [1, BRASS]]);
                U.text(ctx, text, cx, cy, maxW);
            },
            paintMsgBox(ctx, x, y, w, h) {   // 観測記録の枠: 上辺の目盛り・四隅の十字星・淡い藍の地
                U.rr(ctx, x, y, w, h, 6); ctx.fillStyle = 'rgba(16,26,62,.58)'; ctx.fill();
                ctx.strokeStyle = U.rgba(BRASS, 0.5); ctx.lineWidth = 2; ctx.stroke();
                ctx.strokeStyle = U.rgba(BRASS, 0.5); ruler(ctx, x + 40, x + w - 40, y + 3, 14, 1, 14, 7);
                ctx.strokeStyle = U.rgba(HI, 0.9); ctx.fillStyle = HI;
                [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach((p) => cross(ctx, p[0], p[1], 10));
            },
            paintChip(ctx, x, y, w, h) { U.rr(ctx, x, y, w, h, 6); ctx.fillStyle = U.rgba(BRASS, 0.1); ctx.fill(); ctx.strokeStyle = U.rgba(BRASS, 0.55); ctx.lineWidth = 2; ctx.stroke(); },
            paintTag(ctx, x, y, w, h) {   // 黒KIN・絶対拡張KIN などの印: 控えめな真鍮の札
                ctx.shadowColor = U.rgba(BRASS, 0.4); ctx.shadowBlur = 16; plate(ctx, x, y, w, h, 12);
                ctx.fillStyle = U.lg(ctx, x, y, x, y + h, [[0, '#ecd49a'], [1, '#b8924b']]); ctx.fill(); U.flat(ctx);
                plate(ctx, x + 5, y + 5, w - 10, h - 10, 8); ctx.strokeStyle = 'rgba(21,17,10,.45)'; ctx.lineWidth = 1.4; ctx.stroke();
            },
            paintFooter(ctx, W, H, ft) {
                U.foot(ctx, ft, { cx: W / 2, y1: 1734, y2: 1774, maxW: 760, f1: (s) => f('body', s, 700), s1: 40, c1: HI, f2: (s) => f('en', s, 500), s2: 26, c2: 'rgba(237,241,250,.62)' });
            }
        };
    }

    const Ts0 = root.StageShareThemes;
    if (Ts0 && typeof Ts0.register === 'function') Ts0.register('chrono', build(Ts0));
    else (root.StageShareThemesPending = root.StageShareThemesPending || []).push((Ts) => Ts.register('chrono', build(Ts))); // 先に読まれたとき: themes.js が読まれた時点で取り込む
})(typeof globalThis !== 'undefined' ? globalThis : this);
