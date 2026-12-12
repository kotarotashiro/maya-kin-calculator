/**
 * Stage Edition: 結果ページの「ヒーロー」。演出の主役（メダリオン・カードの表・メダルの表）を、結果ページの一番上へ連れてくる。
 *  - 主役の絵は、3D 演出が表面のテクスチャに使う 2D の描画関数（各テーマの face / medal モジュールの drawFront）をそのまま使う。
 *    WebGL は使わないので、CSS 版で演出したときも同じヒーローが出せる。描けないとき（関数が無い・例外）は何も出さず null / false を返す。
 *  - 入り方（FLIP）: 演出の最後の位置・大きさ（origin から推定）で、結果ページに入った瞬間から完全に見えている → 約 0.76 秒で定位置へ小さくなりながら収まる。
 *    動かすのは transform だけ。絵は「演出の最後の大きさ」で描いてから縮めるので、はじめがぼやけない。
 *  - 先読み: 待機に入った時に prepare({ kind, result }) で画像のデコードとフォントを済ませておく。結果ページで create したとき、同じ kind・同じ result なら使う
 *    （違うもの・使われなかったものは discard / 次の prepare で捨てる）。先読みが無くても失敗しても、今までどおり start() の中で読む。
 *  - 定位置では、ごくゆっくり浮かび（呼吸）、ポインターで少しだけ傾く（setTilt）。
 *  - 飾りなので aria-hidden。結果の文字は fillText だけで描く（HTML は作らない）。作った canvas は destroy で 0x0 にして手放す。
 * 読み込み時に DOM を触らない（create の中でだけ触る）。
 */
(function (root) {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const LATE_MS = 320;      // 絵の準備がこれより遅れたら、飛ばずにその場でふわっと入れる（結果の文字はもう出ている）
    const FONT_WAIT_MS = 250; // フォントを待つ上限（結果ページを遅らせない）
    const MAX_PX = 900;       // 表示用 canvas の長辺の上限（メモリ）

    // 演出の最後の主役の大きさ（390x844 と 1280x720 で実測した値に合わせた近似。vw/vh は演出エリア基準）。size は高さ（px）
    const KINDS = {
        chrono: {
            face: 'StageChronoFace', tex: 'StageChronoTextures', key: 'medallion', shape: 'circle',
            size: (vw, vh) => Math.min(0.49 * vw, 0.35 * vh),
            draw: (M, img, r, reg) => M.drawFront(img, r, reg)
        },
        tarot: {
            face: 'StageTarotFace', tex: 'StageTarotTextures', key: 'front', shape: 'card',
            size: (vw, vh) => Math.min(1.05 * vw, 0.49 * vh),
            draw: (M, img, r, reg) => M.drawFront(img, r, reg)
        },
        pop: {
            face: 'StagePopMedal', tex: 'StagePopTextures', key: 'medal', shape: 'circle',
            size: (vw, vh) => Math.min(0.625 * vw, 0.44 * vh),
            draw: (M, img, r, reg) => M.drawFront(img, r, M.candyColor(r.accent), reg)
        }
    };

    let prepared = null; // prepare() の結果 { kind, result, ac, imgP, fontsP }。1つだけ持つ

    const has = (id) => Object.prototype.hasOwnProperty.call(KINDS, id);
    const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

    function supports(id) {
        if (!has(id)) return false;
        const M = root[KINDS[id].face];
        return !!(M && typeof M.drawFront === 'function' && root.document && typeof root.document.createElement === 'function');
    }

    /** 画像とフォントの読み込みを始める（待たない・例外を出さない）。読めなければ img は null */
    function load(K, result, signal) {
        const M = root[K.face], T = root[K.tex], uri = T && T[K.key];
        let imgP = Promise.resolve(null), fontsP = Promise.resolve();
        try { if (uri && typeof M.loadImage === 'function') imgP = Promise.resolve(M.loadImage(uri, signal)).catch(() => null); } catch (e) { /* 読めなければ代わりの絵 */ }
        try { if (typeof M.loadFonts === 'function') fontsP = Promise.resolve(M.loadFonts(result)).catch(() => {}); } catch (e) { /* serif で描く */ }
        return { imgP, fontsP };
    }

    /** 先読みを捨てる（読み込み中なら止める）。結果ページを離れるとき・使われなかったとき・次の先読みの前に呼ぶ */
    function discard() {
        const p = prepared;
        prepared = null;
        if (p) { try { p.ac.abort(); } catch (e) { /* noop */ } }
    }

    /** 待機に入った時に呼ぶ（待たない）。同じ kind・同じ result で create されたときだけ使われる。戻り値は始めたかどうか */
    function prepare(opts) {
        discard();
        const kind = opts && opts.kind, result = opts && opts.result;
        if (!result || !supports(kind) || typeof root.AbortController !== 'function') return false;
        try {
            const ac = new root.AbortController();
            prepared = Object.assign({ kind, result, ac }, load(KINDS[kind], result, ac.signal));
            return true;
        } catch (e) { prepared = null; return false; }
    }

    /** 天球儀の輪（星巡りの刻だけ）: 真鍮の細い目盛りの輪を2組、逆向きにごくゆっくり回す。SVG は固定の図形だけ（結果の文字は入れない） */
    function buildOrbit(doc) {
        if (typeof doc.createElementNS !== 'function') return null;
        const svg = doc.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '-100 -100 200 200');
        svg.setAttribute('class', 'rfx-orbit');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        const add = (parent, tag, attrs) => {
            const n = doc.createElementNS(SVG_NS, tag);
            Object.keys(attrs).forEach((k) => n.setAttribute(k, String(attrs[k])));
            parent.appendChild(n);
            return n;
        };
        const a = add(svg, 'g', { class: 'rfx-orbit-a' });
        add(a, 'circle', { r: 96, fill: 'none', stroke: '#d6b26b', 'stroke-opacity': 0.5, 'stroke-width': 3, 'stroke-dasharray': '0.5 4.45' });
        add(a, 'circle', { r: 87, fill: 'none', stroke: '#d6b26b', 'stroke-opacity': 0.42, 'stroke-width': 0.4 });
        [[0, -87], [75.3, 43.5], [-75.3, 43.5]].forEach((p) => add(a, 'circle', { cx: p[0], cy: p[1], r: 1.7, fill: '#f2dfa8', 'fill-opacity': 0.9 }));
        const b = add(svg, 'g', { class: 'rfx-orbit-b' });
        add(b, 'circle', { r: 77, fill: 'none', stroke: '#f2dfa8', 'stroke-opacity': 0.4, 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-dasharray': '0.01 5.1' });
        add(b, 'circle', { cx: 0, cy: 77, r: 1.3, fill: '#d6b26b', 'fill-opacity': 0.85 });
        return svg;
    }

    /**
     * opts = { kind, result, mode: 'full'|'short'|'still', origin?: { cx, cy, vw, vh, refH }, now?() }
     * 戻り値 = { el, start(), resize(), setTilt(x, y), destroy(), kind } / 対応外なら null。
     * el は呼び出し側が #result-card の前に入れる（先に入れてから start() を呼ぶ。定位置の測定に使うため）。start() は reject しない（描けなければ false で、el を取り除く）。
     */
    function create(opts) {
        const kind = opts && opts.kind;
        if (!supports(kind) || !opts.result) return null;
        const K = KINDS[kind], doc = root.document;
        const prep = prepared && prepared.kind === kind && prepared.result === opts.result ? prepared : null; // 違う結果・テーマの先読みは使わない
        if (prep) prepared = null; else discard();
        const ac = prep ? prep.ac : new root.AbortController();
        const reg = []; // 大きい下絵の canvas。描く途中で失敗しても、destroy で 0x0 にして手放す
        const nowFn = typeof opts.now === 'function' ? opts.now : () => (root.performance ? root.performance.now() : 0);
        const born = nowFn();
        const mk = (cls) => { const e = doc.createElement('div'); e.className = cls; return e; };

        const el = mk('rfx-hero');
        el.setAttribute('aria-hidden', 'true');
        el.dataset.kind = kind;
        el.dataset.shape = K.shape;
        const orbit = kind === 'chrono' ? buildOrbit(doc) : null;
        if (orbit) el.appendChild(orbit);
        el.appendChild(mk('rfx-glow'));
        const fly = mk('rfx-hero-fly'), bob = mk('rfx-hero-bob'), tilt = mk('rfx-hero-tilt');
        bob.appendChild(tilt); fly.appendChild(bob); el.appendChild(fly);

        let face = null, dead = false, bigH = 0;

        /** 定位置での高さ（CSS の --rfx-fh）。測れなければ null */
        function restHeight() {
            try { const r = el.getBoundingClientRect(); return r && r.height > 0 ? r : null; } catch (e) { return null; }
        }

        function setRest(h) {
            if (!(bigH > 0) || !(h > 0)) return;
            el.style.setProperty('--rfx-rest', String(clamp(h / bigH, 0.2, 1)));
        }

        function freeReg() { reg.forEach((c) => { c.width = 0; c.height = 0; }); reg.length = 0; }

        async function start() {
            if (dead) return false;
            try {
                const ld = prep || load(K, opts.result, ac.signal);
                let timer = 0;
                const fontsP = Promise.race([ld.fontsP, new Promise((r) => { timer = setTimeout(r, FONT_WAIT_MS); })]).then(() => clearTimeout(timer));
                const img = (await Promise.all([ld.imgP, fontsP]))[0];
                if (dead) return false;

                // 定位置（レイアウトの箱）と、演出の最後の主役の大きさ・位置
                const o = opts.origin || {};
                const vw = num(o.vw, num(root.innerWidth, 390)), vh = num(o.refH, num(o.vh, num(root.innerHeight, 844)));
                const rect = restHeight();
                const fh = rect ? rect.height : K.size(vw, vh) * 0.62;
                bigH = Math.max(K.size(vw, vh), fh * 1.12);

                const big = K.draw(root[K.face], img, opts.result, reg);
                if (!big || !(big.width > 0) || !(big.height > 0)) throw new Error('hero draw failed');
                const aspect = big.width / big.height, bigW = bigH * aspect;
                const dpr = clamp(num(root.devicePixelRatio, 1), 1, 2.5);
                const ph = Math.round(Math.min(MAX_PX, bigH * dpr, big.height)), pw = Math.round(ph * aspect);
                face = doc.createElement('canvas');
                face.className = 'rfx-hero-face';
                face.width = pw; face.height = ph;
                const g = face.getContext('2d');
                if (!g) throw new Error('2d context unavailable');
                g.imageSmoothingQuality = 'high';
                g.drawImage(big, 0, 0, big.width, big.height, 0, 0, pw, ph);
                freeReg(); // 大きい絵はすぐ手放す
                if (dead) { face.width = 0; face.height = 0; return false; }
                tilt.appendChild(face);

                el.style.setProperty('--rfx-bw', bigW.toFixed(1) + 'px');
                el.style.setProperty('--rfx-bh', bigH.toFixed(1) + 'px');
                setRest(fh);
                const cx = num(o.cx, vw / 2), cy = num(o.cy, vh * 0.5);
                const cur = rect || { left: 0, top: 0, width: 0, height: 0 };
                el.style.setProperty('--rfx-dx', (cx - (cur.left + cur.width / 2)).toFixed(1) + 'px');
                el.style.setProperty('--rfx-dy', (cy - (cur.top + cur.height / 2)).toFixed(1) + 'px');
                const late = nowFn() - born > LATE_MS;
                el.classList.add(opts.mode === 'full' && !late ? 'is-fly' : (opts.mode === 'still' ? 'is-still' : 'is-settle'));
                el.classList.add('is-ready');
                return true;
            } catch (err) {
                if (!dead) console.warn('[stage] result hero unavailable', err);
                destroy();
                return false;
            }
        }

        /** x, y は -1〜1（画面の中心からのポインターの位置）。傾きは控えめ（最大 約 7°・6°） */
        function setTilt(x, y) {
            if (dead || !face) return;
            tilt.style.setProperty('--rfx-ry', (clamp(x, -1, 1) * 7).toFixed(2) + 'deg');
            tilt.style.setProperty('--rfx-rx', (clamp(y, -1, 1) * -6).toFixed(2) + 'deg');
        }

        function resize() {
            if (dead || !face) return;
            const r = restHeight();
            if (r) setRest(r.height);
        }

        function destroy() {
            if (dead) return;
            dead = true;
            try { ac.abort(); } catch (e) { /* noop */ }
            if (face) { face.width = 0; face.height = 0; face = null; }
            freeReg();
            if (el.parentNode) el.parentNode.removeChild(el);
        }

        return { el, kind, start, resize, setTilt, destroy };
    }

    root.StageResultHero = { create, supports, prepare, discard, KINDS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
