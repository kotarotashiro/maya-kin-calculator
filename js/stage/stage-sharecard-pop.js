/**
 * Stage Edition: シェアカード画像「ポップガチャ」テーマ（Canvas の図形と文字だけで描く。外部画像なし）
 * 本体の見た目（css/stage/theme-pop.css と 3D の pop-3d-medal.js）とお揃い:
 *   白＋インディゴの縁・クリームの撮影台・コーラルと金の差し色・クリア上蓋とキャンディ下蓋のカプセル。
 * stage-sharecard-themes.js のあとに読み込む（StageShareThemes.register で自分を足す）。先に読まれても、themes.js が StageShareThemesPending から取り込む。読み込み時に DOM を触らない。
 * 文字は必ず U.text（fillText に maxWidth を必ず渡す）で描く。乱数は固定シード（毎回同じ見た目）。
 */
(function (root) {
    'use strict';

    /** テーマの定義。StageShareThemes が使えるようになってから呼ぶ（util を使うため） */
    function build(Ts) {
        const U = Ts.util;
        const TAU = Math.PI * 2;
        const MARU = '"Zen Maru Gothic", "Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", sans-serif';
        const INK = '#2b2e4a', CORAL = '#d92b4b', GOLD = '#f4be37', CREAM = '#fffdf9', CREAM2 = '#fbf1df', SAND = '#f0d8b8';
        const MSG_BG = '#fff6e6', CHIP_BG = '#fff6dc', SUB_INK = '#5b5f7a';
        const PAL = ['#ff4558', '#f4be37', '#38b6ff', '#7ddc6a', '#b08cff', '#ff9a52'];   // 3D の紙吹雪と同じ6色
        const BASE = { red: '#ff4558', yellow: '#ffbb1c', blue: '#1ea7f2' };           // コーラル・ひまわり・スカイブルー
        const RANK_FILL = {
            R: [[0, '#fffaf0'], [1, '#f3e2c3']],
            SR: [[0, '#e9f1ff'], [0.55, '#b4c9f2'], [1, '#dfe9ff']],
            SSR: [[0, '#fff1ae'], [0.55, GOLD], [1, '#ffe287']],
            UR: [[0, '#ffb3c4'], [0.22, '#ffe39a'], [0.44, '#bff2cc'], [0.66, '#a8d8ff'], [0.88, '#d9bcff'], [1, '#ffb3c4']]
        };
        const f = U.fonts({ display: MARU, body: MARU, en: MARU });
        const acc = (R) => (U.sat(R.accent) < 0.2 ? '#9b8cff' : R.accent);   // 白KINの灰色が浮くので補正

        // ---- 紋章の色 → カプセルの色（pop-3d-medal.js の candyColor と同じ考え方。白・灰はパール＋金のリム）----
        function hslOf(hex) {
            const c = (U.rgb(hex) || [0, 0, 0]).map((v) => v / 255), mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]);
            const l = (mx + mn) / 2, d = mx - mn;
            if (d <= 0) return [0, 0, l];
            const s = d / (1 - Math.abs(2 * l - 1));
            const h = mx === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : (mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4);
            return [h * 60, s, l];
        }
        function hslHex(h, s, l) {
            const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
            const t = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.min(5, Math.floor(h / 60))];
            return U.hex(t.map((v) => (v + m) * 255));
        }
        function candy(R) {
            const hsl = hslOf(R.accent), h = hsl[0];
            if (hsl[1] < 0.22) return { hex: '#ebe5f5', rim: GOLD, pearl: true, band: GOLD };
            let hex;
            if (h < 22 || h >= 338) hex = BASE.red;
            else if (h >= 38 && h < 70) hex = BASE.yellow;
            else if (h >= 190 && h < 255) hex = BASE.blue;
            else hex = hslHex(h, 0.8, 0.6);
            return { hex, rim: '#ffffff', pearl: false, band: hex };
        }

        // ---- 部品 ----
        /** 紙吹雪（細長い紙・丸・星・波線）。範囲を指定して散らす */
        const confetti = (ctx, rnd, n, x0, x1, y0, y1, avoid) => {
            for (let i = 0; i < n; i++) {
                const s = 10 + rnd() * 15, c = PAL[Math.floor(rnd() * PAL.length)], k = Math.floor(rnd() * 4);
                const px = x0 + rnd() * (x1 - x0), py = y0 + rnd() * (y1 - y0), rot = rnd() * TAU;
                if (avoid && avoid(px, py)) continue;
                ctx.save(); ctx.translate(px, py); ctx.rotate(rot);
                ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = 6; ctx.lineCap = 'round';
                if (k === 0) ctx.fillRect(-s, -s / 2.4, s * 2, s / 1.2);
                else if (k === 1) { U.circle(ctx, 0, 0, s / 2); ctx.fill(); }
                else if (k === 2) { U.star(ctx, 0, 0, s, s * 0.45, 0); ctx.fill(); }
                else { ctx.beginPath(); ctx.moveTo(-s, 0); ctx.quadraticCurveTo(-s / 2, -s, 0, 0); ctx.quadraticCurveTo(s / 2, s, s, 0); ctx.stroke(); }
                ctx.restore();
            }
        };
        /** ガチャのカプセル: クリアな上蓋（中に金のメダルが見える）＋キャンディ色の下蓋＋白いリム＋インディゴの縁 */
        const capsule = (ctx, cx, cy, r, cc) => {
            ctx.save();
            ctx.shadowColor = 'rgba(43,46,74,.32)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 12; U.circle(ctx, cx, cy, r); ctx.fillStyle = '#fff'; ctx.fill(); U.flat(ctx);
            ctx.save(); U.circle(ctx, cx, cy, r); ctx.clip();
            ctx.fillStyle = U.lg(ctx, cx - r, cy - r, cx + r * 0.6, cy, [[0, '#ffffff'], [0.6, '#e6f4ff'], [1, '#c6e3f6']]); ctx.fillRect(cx - r, cy - r, r * 2, r);
            const my = cy - r * 0.2, mr = r * 0.5;
            U.circle(ctx, cx, my, mr); ctx.fillStyle = U.lg(ctx, cx - mr, my - mr, cx + mr, my + mr, [[0, '#ffe58a'], [1, '#e5b94c']]); ctx.fill();
            ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
            U.star(ctx, cx, my, mr * 0.58, mr * 0.25); ctx.fillStyle = '#fff8dc'; ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(cx - r, cy - r, r * 2, r);   // ガラスのくもり
            ctx.fillStyle = U.lg(ctx, cx - r, cy, cx + r, cy + r, [[0, U.mix(cc.hex, '#ffffff', 0.3)], [0.6, cc.hex], [1, U.mix(cc.hex, INK, 0.3)]]); ctx.fillRect(cx - r, cy, r * 2, r);
            ctx.fillStyle = cc.rim; ctx.fillRect(cx - r, cy - 10, r * 2, 20);
            ctx.restore();
            ctx.strokeStyle = INK; ctx.lineWidth = 4; U.line(ctx, cx - r, cy - 10, cx + r, cy - 10); U.line(ctx, cx - r, cy + 10, cx + r, cy + 10);
            ctx.lineWidth = 7; U.circle(ctx, cx, cy, r); ctx.stroke();
            ctx.lineCap = 'round'; ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, Math.PI * 1.1, Math.PI * 1.38); ctx.stroke();
            ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, Math.PI * 0.62, Math.PI * 0.78); ctx.stroke();
            ctx.restore();
        };
        /** レア度のシール: 少し傾いた、白フチ＋インディゴ輪郭＋ななめのつや（R / SR / SSR / UR で色が変わる） */
        const seal = (ctx, cx, cy, w, h, rank, text, tw) => {
            const star = rank !== 'R' && RANK_FILL[rank];
            ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.087);
            U.rr(ctx, -w / 2 - 5, -h / 2 - 5 + 6, w + 10, h + 10, 20); ctx.fillStyle = INK; ctx.fill();
            ctx.shadowColor = 'rgba(43,46,74,.25)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 8;
            U.rr(ctx, -w / 2 - 5, -h / 2 - 5, w + 10, h + 10, 20); ctx.fillStyle = INK; ctx.fill(); U.flat(ctx);
            U.rr(ctx, -w / 2, -h / 2, w, h, 16); ctx.fillStyle = '#fff'; ctx.fill();
            const iw = w - 8, ih = h - 8;
            ctx.save(); U.rr(ctx, -iw / 2, -ih / 2, iw, ih, 12); ctx.clip();
            ctx.fillStyle = U.lg(ctx, -iw / 2, -ih / 2, iw / 2, ih / 2, RANK_FILL[rank] || RANK_FILL.R); ctx.fillRect(-iw / 2, -ih / 2, iw, ih);
            ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(-iw / 2, -ih / 2); ctx.lineTo(-iw / 2 + iw * 0.4, -ih / 2); ctx.lineTo(-iw / 2 + iw * 0.12, ih / 2); ctx.lineTo(-iw / 2, ih / 2); ctx.closePath(); ctx.fill();
            ctx.restore();
            const sw = star ? 40 : 0, sx = sw / 2 - tw / 2 - 24;   // SR 以上は文字の左に小さな星
            if (star) { ctx.fillStyle = INK; U.sparkle(ctx, sx, 1, 17); ctx.fill(); U.sparkle(ctx, sx + 14, -15, 7); ctx.fill(); }
            ctx.fillStyle = INK; U.text(ctx, text, sw / 2, 2, w - 30 - sw);
            ctx.restore();
        };

        const pop = {
            id: 'pop', f, titleW: 900, msgW: 700, leadW: 900,
            load: [['900', 'Zen Maru Gothic'], ['700', 'Zen Maru Gothic']],
            sample: 'KINガチャ けっか発表！マヤ暦KIN診断提供 SSR',
            zone: { l: 140, r: 940, top: 432, bottom: 1620 }, gap: 38,
            size: { title: 160, titleMin: 44, sub: 46, lead: 52, leadLH: 72, msg: 42, msgLH: 68, msgPadX: 34, msgPadY: 34, msgLines: 5 },
            sub: { kind: 'body', w: 900, spaced: false },
            kw: { font: f('body', 36, 700), padX: 32, h: 72, gap: 16, rowGap: 14, ink: () => INK },
            tag: { font: f('body', 40, 900), padX: 40, h: 76, gap: 16, rowGap: 16, ink: () => INK },
            pal: (R) => ({ accent: acc(R), sub: CORAL, lead: INK, msg: INK }),
            paintBackground(ctx, W, H, R) {
                ctx.fillStyle = U.lg(ctx, 0, 0, 0, H, [[0, CREAM], [0.45, CREAM2], [1, SAND]]); ctx.fillRect(0, 0, W, H);
                ctx.fillStyle = U.lg(ctx, 0, 1500, 0, H, [[0, 'rgba(232,201,156,0)'], [0.14, 'rgba(232,201,156,.6)'], [1, 'rgba(214,176,128,.8)']]); ctx.fillRect(0, 1500, W, H - 1500);
                ctx.fillStyle = U.rg(ctx, W / 2, -60, 0, 1150, [[0, 'rgba(255,255,255,.95)'], [0.5, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]); ctx.fillRect(0, 0, W, H);
                const rnd = U.rng(U.hash('pop' + R.key));   // 紙吹雪はカードの外（上・左右・下）に控えめに
                confetti(ctx, rnd, 24, 0, W, 20, 250, (x, y) => Math.abs(x - W / 2) < 250 && y > 110);   // カプセルのまわりは空ける
                confetti(ctx, rnd, 5, 0, 56, 300, 1700); confetti(ctx, rnd, 5, W - 56, W, 300, 1700); confetti(ctx, rnd, 9, 0, W, 1840, 1900);
            },
            paintFrame(ctx, W, H, R) {
                const cc = candy(R), X = 70, Y = 300, CW = 940, CH = 1510;
                ctx.shadowColor = 'rgba(43,46,74,.24)'; ctx.shadowBlur = 44; ctx.shadowOffsetY = 26;   // おもちゃ箱の立体下影＋やわらかい落とし影
                U.rr(ctx, X, Y + 14, CW, CH, 84); ctx.fillStyle = SAND; ctx.fill(); U.flat(ctx);
                U.rr(ctx, X, Y, CW, CH, 84); ctx.fillStyle = CREAM; ctx.fill();
                ctx.save(); U.rr(ctx, X, Y, CW, CH, 84); ctx.clip();   // 上部の紋章カラーの帯
                ctx.fillStyle = U.lg(ctx, 0, Y, 0, Y + 64, [[0, U.mix(cc.band, '#ffffff', 0.5)], [1, U.mix(cc.band, '#ffffff', 0.2)]]); ctx.fillRect(X, Y, CW, 64);
                ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(X, Y + 12, CW, 8); ctx.fillStyle = INK; ctx.fillRect(X, Y + 62, CW, 5);
                ctx.restore();
                U.rr(ctx, X, Y, CW, CH, 84); ctx.lineJoin = 'round'; ctx.lineWidth = 8; ctx.strokeStyle = INK; ctx.stroke();
                U.rr(ctx, X + 30, Y + 90, CW - 60, CH - 122, 52); ctx.setLineDash([16, 13]); ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = SAND; ctx.stroke(); ctx.setLineDash([]);
                capsule(ctx, W / 2, Y + 4, 104, cc);
                ctx.fillStyle = GOLD; U.sparkle(ctx, W / 2 - 176, Y - 44, 20); ctx.fill(); U.sparkle(ctx, W / 2 + 168, Y - 62, 15); ctx.fill(); U.sparkle(ctx, W / 2 + 206, Y - 14, 10); ctx.fill();
            },
            head(ctx, R, ui, pal) {
                return { h: 190, gap: 40, paint(y) {
                    ctx.font = f('en', 40, 900); ctx.fillStyle = CORAL; U.text(ctx, 'KINガチャ けっか発表！', ui.cx, y + 22, ui.w);
                    const by = y + 134, rank = RANK_FILL[R.rank] ? R.rank : 'R', gap = 26;
                    ctx.font = f('en', 44, 900); const tw = Math.ceil(ctx.measureText(R.rank).width), rw = tw + 56 + (rank !== 'R' ? 40 : 0);
                    ctx.font = f('en', 54, 900); const bw = Math.min(Math.ceil(ctx.measureText(R.badge).width) + 74 + 34, ui.w - gap - rw - 12);
                    const x0 = ui.cx - (bw + gap + rw) / 2;
                    U.rr(ctx, x0, by - 46 + 5, bw, 92, 46); ctx.fillStyle = SAND; ctx.fill();    // KIN バッジ: インディゴのピル＋紋章色の丸
                    U.rr(ctx, x0, by - 46, bw, 92, 46); ctx.fillStyle = INK; ctx.fill();
                    U.circle(ctx, x0 + 42, by, 15); ctx.fillStyle = R.accent; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.stroke();
                    ctx.font = f('en', 54, 900); ctx.fillStyle = '#fff'; U.text(ctx, R.badge, x0 + 74 + (bw - 74 - 28) / 2, by + 2, bw - 74 - 28);
                    ctx.font = f('en', 44, 900); seal(ctx, x0 + bw + gap + rw / 2, by, rw, 76, rank, R.rank, tw);
                } };
            },
            paintTitle(ctx, text, cx, cy, size, maxW, R) {
                const cc = candy(R);
                ctx.font = f('display', size, 900); ctx.fillStyle = cc.pearl ? SAND : U.mix(cc.hex, '#ffffff', 0.55); U.text(ctx, text, cx, cy + 9, maxW);
                ctx.fillStyle = INK; U.text(ctx, text, cx, cy, maxW);
            },
            paintMsgBox(ctx, x, y, w, h) {
                U.rr(ctx, x, y, w, h, 40); ctx.fillStyle = MSG_BG; ctx.fill();
                ctx.setLineDash([16, 12]); ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = SAND; ctx.stroke(); ctx.setLineDash([]);
                ctx.fillStyle = GOLD; U.sparkle(ctx, x + 44, y, 15); ctx.fill(); U.sparkle(ctx, x + w - 44, y + h, 15); ctx.fill();
            },
            paintChip(ctx, x, y, w, h) { U.rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = CHIP_BG; ctx.fill(); ctx.strokeStyle = SAND; ctx.lineWidth = 4; ctx.stroke(); },
            paintTag(ctx, x, y, w, h) {
                U.rr(ctx, x, y + 5, w, h, h / 2); ctx.fillStyle = INK; ctx.fill();
                U.rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = U.lg(ctx, 0, y, 0, y + h, [[0, '#ffd866'], [1, GOLD]]); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
            },
            paintFooter(ctx, W, H, ft) {
                [0, 1, 2].forEach((i) => { ctx.fillStyle = PAL[i]; U.circle(ctx, W / 2 + (i - 1) * 40, 1662, 9); ctx.fill(); });
                U.foot(ctx, ft, { cx: W / 2, y1: 1704, y2: 1742, maxW: 760, f1: (s) => f('body', s, 900), s1: 38, c1: INK, f2: (s) => f('body', s, 700), s2: 24, c2: SUB_INK });
            }
        };
        Ts.register('pop', pop);
    }

    const Ts0 = root.StageShareThemes;
    if (Ts0 && typeof Ts0.register === 'function') build(Ts0);
    else (root.StageShareThemesPending = root.StageShareThemesPending || []).push(build); // 先に読まれたとき: themes.js が読まれた時点で取り込む
})(typeof globalThis !== 'undefined' ? globalThis : this);
