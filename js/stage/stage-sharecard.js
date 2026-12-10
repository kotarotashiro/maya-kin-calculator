/**
 * Stage Edition: SNSシェア用の結果カード画像（1080x1920）をブラウザ内 Canvas で描く。
 * 公開: StageShareCard = { WIDTH, HEIGHT, draw(ctx, result, opts), render(result, opts), toBlob(canvas), wrapText(ctx, text, maxWidth, maxLines), fitMessage(ctx, text, maxWidth, maxLines) }
 *   opts = { themeId, brand }
 * 文字は StageResult の文字だけを fillText で描く（生年月日・details は使わない。HTML にも入れない）。
 * テーマ（背景・枠・飾り・配色・フォント）は stage-sharecard-themes.js。読み込み時に DOM を触らない。
 */
(function (root) {
    'use strict';

    const W = 1080;
    const H = 1920;
    const CTRL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
    const NO_START = '、。，．,.）」』】〕〉》！？!?ー・：；ゝゞぅぃぇぉっゃゅょァィゥェォッャュョ…';
    const NO_END = '（「『【〔〈《(';
    const FONT_WAIT_MS = 1500;

    const Ts = () => root.StageShareThemes;

    /** 制御文字・ゼロ幅文字を除き、空白を詰め、コードポイント数で切る */
    function clean(s, max) {
        const t = (s === null || s === undefined ? '' : String(s)).replace(CTRL, '').replace(/\s+/g, ' ').trim();
        return Array.from(t).slice(0, max).join('');
    }

    /** 日本語は1文字ずつ折り返す。maxLines を超えたら最終行の末尾を「…」にする。 */
    function wrapText(ctx, text, maxWidth, maxLines) {
        const src = Array.from(String(text === null || text === undefined ? '' : text).slice(0, 4000));
        const limit = maxLines > 0 ? Math.floor(maxLines) : Infinity;
        const w = (s) => ctx.measureText(s).width;
        const all = [];
        const trim = (s) => s.replace(/\s+$/, '');
        let cur = '';
        for (const ch of src) {
            if (all.length > limit) break;
            if (ch === '\n') { all.push(trim(cur)); cur = ''; continue; }
            if (cur === '' && /\s/.test(ch)) continue;
            const t = cur + ch;
            if (cur === '' || w(t) <= maxWidth) { cur = t; continue; }
            let carry = '';
            const chars = Array.from(cur);
            if (chars.length >= 2 && (NO_START.includes(ch) || NO_END.includes(chars[chars.length - 1]))) { carry = chars.pop(); cur = chars.join(''); }
            all.push(trim(cur));
            cur = carry + (/\s/.test(ch) ? '' : ch);
        }
        if (cur !== '') all.push(trim(cur));
        const lines = all.filter((s) => s !== '');
        if (lines.length <= limit) return lines;
        const out = lines.slice(0, limit);
        const last = Array.from(out[limit - 1]);
        while (last.length && w(last.join('') + '…') > maxWidth) last.pop();
        out[limit - 1] = last.join('') + '…';
        return out;
    }

    /** 「。」「！」「？」で文に分ける。「」『』の中では区切らない */
    function splitSentences(text) {
        const out = [];
        let cur = '', depth = 0;
        for (const ch of Array.from(String(text))) {
            cur += ch;
            if (ch === '「' || ch === '『') depth++;
            else if ((ch === '」' || ch === '』') && depth > 0) depth--;
            else if (depth === 0 && '。！？!?'.includes(ch)) { out.push(cur); cur = ''; }
        }
        if (cur) out.push(cur);
        return out;
    }

    /**
     * 本文を maxLines 行に収める。溢れるときは文（。！？）の区切りまで減らして途中で切らない。
     * 1文目すら収まらないときだけ、従来どおり最終行を「…」にする。
     */
    function fitMessage(ctx, text, maxWidth, maxLines) {
        const full = wrapText(ctx, text, maxWidth, 0);
        if (full.length <= maxLines) return full;
        const sents = splitSentences(text);
        for (let n = sents.length - 1; n >= 1; n--) {
            const lines = wrapText(ctx, sents.slice(0, n).join(''), maxWidth, 0);
            if (lines.length <= maxLines) return lines;
        }
        return wrapText(ctx, text, maxWidth, maxLines);
    }

    /** StageResult から、描く文字だけを取り出して安全化する（details は見ない） */
    function normalize(result) {
        const r = result && typeof result === 'object' ? result : {};
        const ra = r.rarity && typeof r.rarity === 'object' ? r.rarity : {};
        const rank = clean(ra.rank, 4).toUpperCase();
        return {
            key: clean(r.key, 12),
            badge: clean(r.badge, 20) || 'KIN',
            title: clean(r.title, 24) || '-',
            subtitle: clean(r.subtitle, 30),
            lead: clean(r.lead, 40),
            message: clean(r.message, 160),
            keywords: (Array.isArray(r.keywords) ? r.keywords : []).map((k) => clean(k, 16)).filter(Boolean).slice(0, 4),
            accent: Ts().util.safe(r.accent, '#c9a24a'),
            rank: /^[A-Z]{1,4}$/.test(rank) ? rank : 'R',
            tags: (Array.isArray(ra.tags) ? ra.tags : []).map((t) => clean(t && t.label, 14)).filter(Boolean).slice(0, 3)
        };
    }

    /** キーワード・タグ（チップ / 帯）を行に並べたブロックを作る */
    function chipBlock(ctx, T, items, spec, paintBox, ui, R, pal) {
        if (!items.length) return null;
        const U = Ts().util;
        ctx.font = spec.font;
        const its = items.map((t) => {
            const s = wrapText(ctx, t, ui.w - 2 * spec.padX, 1)[0] || '';
            return { s, w: spec.band ? ui.w : Math.min(ui.w, Math.ceil(ctx.measureText(s).width) + 2 * spec.padX) };
        });
        const rows = [];
        let row = null;
        its.forEach((it) => {
            if (!row || row.w + spec.gap + it.w > ui.w) { row = { list: [], w: 0 }; rows.push(row); }
            row.w += (row.list.length ? spec.gap : 0) + it.w;
            row.list.push(it);
        });
        const h = rows.length * spec.h + (rows.length - 1) * spec.rowGap;
        return { h, paint(y) {
            let idx = 0;
            rows.forEach((r, ri) => {
                let x = ui.cx - r.w / 2;
                const yy = y + ri * (spec.h + spec.rowGap);
                r.list.forEach((it) => {
                    paintBox.call(T, ctx, x, yy, it.w, spec.h, idx, R, pal);
                    U.flat(ctx);
                    ctx.font = spec.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    const tw = it.w - 2 * (spec.textPad || spec.padX) + 2;
                    if (spec.outline) { ctx.lineJoin = 'round'; ctx.lineWidth = spec.outline.w; ctx.strokeStyle = spec.outline.color; U.stext(ctx, it.s, x + it.w / 2, yy + spec.h / 2 + 2, tw); }
                    ctx.fillStyle = spec.ink(idx, pal);
                    U.text(ctx, it.s, x + it.w / 2, yy + spec.h / 2 + 2, tw);
                    x += it.w + spec.gap; idx++;
                });
            });
        } };
    }

    /** 上から順に並べる（見出し→タイトル→…→タグ）。縦に収まらなければ fits=false。 */
    function layout(ctx, T, R, msgLines) {
        const U = Ts().util, z = T.zone, S = T.size, g = T.gap;
        const ui = { W, H, l: z.l, r: z.r, w: z.r - z.l, cx: (z.l + z.r) / 2 };
        const pal = T.pal(R);
        const blocks = [];
        const add = (h, gap, paint) => { if (h > 0) blocks.push({ h, gap: gap === undefined ? g : gap, paint }); };

        const head = T.head(ctx, R, ui, pal);
        add(head.h, head.gap, head.paint);

        let ts = S.title;
        for (; ts > S.titleMin; ts -= 4) { ctx.font = T.f('display', ts, T.titleW); if (ctx.measureText(R.title).width <= ui.w) break; }
        const th = Math.round(ts * 1.25);
        add(th, g * 0.3, (y) => T.paintTitle(ctx, R.title, ui.cx, y + th / 2, ts, ui.w, R, pal));

        if (R.subtitle) {
            const st = T.sub.spaced ? U.spaced(R.subtitle) : R.subtitle, sh = Math.round(S.sub * 1.4);
            add(sh, g * 0.9, (y) => { U.fit(ctx, st, (n) => T.f(T.sub.kind, n, T.sub.w), S.sub, 24, ui.w); ctx.fillStyle = pal.sub; U.text(ctx, st, ui.cx, y + sh / 2, ui.w); });
        }

        // 見出し直下の一言は2行まで。長いときは字を少し小さくして、途中で切らずに収める
        let ls = S.lead, leadLines;
        const lmin = Math.round(S.lead * 0.78);
        for (;;) {
            ctx.font = T.f('display', ls, T.leadW);
            leadLines = wrapText(ctx, R.lead, ui.w, 0);
            if (leadLines.length <= 2 || ls <= lmin) break;
            ls -= 2;
        }
        if (leadLines.length > 2) leadLines = wrapText(ctx, R.lead, ui.w, 2);
        add(leadLines.length * S.leadLH, g, (y) => {
            ctx.font = T.f('display', ls, T.leadW); ctx.fillStyle = pal.lead;
            leadLines.forEach((s, i) => U.text(ctx, s, ui.cx, y + S.leadLH * (i + 0.5), ui.w));
        });

        ctx.font = T.f('body', S.msg, T.msgW);
        const mw = ui.w - 2 * S.msgPadX, ml = fitMessage(ctx, R.message, mw, msgLines);
        add(ml.length ? ml.length * S.msgLH + 2 * S.msgPadY : 0, g, (y) => {
            T.paintMsgBox(ctx, ui.l, y, ui.w, ml.length * S.msgLH + 2 * S.msgPadY, R, pal);
            U.flat(ctx); ctx.font = T.f('body', S.msg, T.msgW); ctx.fillStyle = pal.msg;
            ml.forEach((s, i) => U.text(ctx, s, ui.cx, y + S.msgPadY + S.msgLH * (i + 0.5), mw));
        });

        [[R.keywords, T.kw, T.paintChip], [R.tags, T.tag, T.paintTag]].forEach((c) => {
            const b = chipBlock(ctx, T, c[0], c[1], c[2], ui, R, pal);
            if (b) add(b.h, g, b.paint);
        });

        const avail = z.bottom - z.top;
        const hs = blocks.reduce((a, b) => a + b.h, 0);
        const gs = blocks.slice(0, -1).reduce((a, b) => a + b.gap, 0);
        const k = gs > 0 ? Math.max(0.3, Math.min(1.5, (avail - hs) / gs)) : 1;
        const used = hs + gs * k;
        const top0 = z.top + Math.max(0, (avail - used) / 2);
        return { fits: used <= avail + 1, bottom: top0 + used, paint() {
            let y = top0;
            blocks.forEach((b) => {
                ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                b.paint(Math.round(y));
                ctx.restore();
                y += b.h + b.gap * k;
            });
        } };
    }

    /** 同期で描く。ctx は CanvasRenderingContext2D 互換（1080x1920 想定） */
    function draw(ctx, result, opts) {
        const o = opts || {};
        const T = Ts().get(o.themeId);
        const R = normalize(result);
        const brand = clean(o.brand, 30);
        const ft = brand ? { line1: '提供 ' + brand, line2: 'マヤ暦KIN診断' } : { line1: 'マヤ暦KIN診断', line2: '' };
        ctx.save();
        if (typeof ctx.setTransform === 'function') ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.clearRect(0, 0, W, H);
        ctx.save(); T.paintBackground(ctx, W, H, R); ctx.restore();
        ctx.save(); T.paintFrame(ctx, W, H, R); ctx.restore();
        let lines = T.size.msgLines, plan = layout(ctx, T, R, lines);
        while (!plan.fits && lines > 2) { lines -= 1; plan = layout(ctx, T, R, lines); }
        plan.paint();
        ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; T.paintFooter(ctx, W, H, ft, R, T.pal(R)); ctx.restore();
        ctx.restore();
        return { bottom: plan.bottom, zoneBottom: T.zone.bottom, msgLines: lines, fits: plan.fits }; // 並べた最後のブロックの下端（テスト・確認用）
    }

    /** 実際に描く文字で、使うフォントを最大1.5秒だけ待って読み込む（失敗しても続行） */
    async function loadFonts(T, R, brand) {
        const fonts = root.document && root.document.fonts;
        if (!fonts || typeof fonts.load !== 'function') return;
        const sample = Array.from(new Set(Array.from([R.badge, R.rank, R.title, R.subtitle, R.lead, R.message, R.keywords.join(''), R.tags.join(''), brand, T.sample, '0123456789'].join('')))).join('').slice(0, 300);
        const jobs = T.load.map((l) => Promise.resolve().then(() => fonts.load(l[0] + ' 80px "' + l[1] + '"', sample)).catch(() => null));
        let timer = null;
        const wait = new Promise((resolve) => { timer = setTimeout(resolve, FONT_WAIT_MS); });
        try { await Promise.race([Promise.all(jobs), wait]); } catch (e) { /* 続行 */ }
        clearTimeout(timer);
    }

    /** canvas を作り、フォントを待って描き、canvas を返す */
    async function render(result, opts) {
        const doc = root.document;
        if (!doc) throw new Error('document is not available');
        const o = opts || {};
        const canvas = doc.createElement('canvas');
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas 2d is not available');
        await loadFonts(Ts().get(o.themeId), normalize(result), clean(o.brand, 30));
        draw(ctx, result, o);
        return canvas;
    }

    function dataUrlToBlob(url) {
        const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(String(url));
        if (!m) throw new Error('invalid data URL');
        const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: m[1] });
    }

    /** Promise<Blob>（image/png）。toBlob が使えなければ dataURL から変換する */
    function toBlob(canvas) {
        return new Promise((resolve, reject) => {
            const viaUrl = () => { try { resolve(dataUrlToBlob(canvas.toDataURL('image/png'))); } catch (e) { reject(e); } };
            if (canvas && typeof canvas.toBlob === 'function') canvas.toBlob((b) => (b ? resolve(b) : viaUrl()), 'image/png');
            else viaUrl();
        });
    }

    root.StageShareCard = { WIDTH: W, HEIGHT: H, draw, render, toBlob, wrapText, fitMessage, splitSentences, _normalize: normalize };
})(typeof globalThis !== 'undefined' ? globalThis : this);
