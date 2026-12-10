/**
 * 星巡りの刻の3D演出: メダリオン表面の絵づくり（文字入りの 1024x1024 の絵）。
 * chrono-3d.js から使う（tarot-3d-face.js・pop-3d-medal.js と同じ役割）。読み込み時に THREE も DOM も触らない（関数の中でだけ触る）。
 * 下絵（StageChronoTextures.medallion）は、外が目盛りの彫られた真鍮の輪、中央が濃紺の円。文字はこの濃紺の円の中に収める。
 * 結果の文字は Canvas の fillText だけで描く（HTML は作らない）。作った 2D canvas は reg（配列）に入れて返す（後始末で 0x0 にする）。
 */
(function (root) {
    'use strict';

    const SERIF = '"Shippori Mincho","Noto Serif JP","Hiragino Mincho ProN","Yu Mincho",serif';
    const EN = 'Cinzel,"Shippori Mincho",serif';
    const INK = { badge: '#f2dfa8', title: '#fff4d2', sub: '#d6b26b', rule: '#d6b26b' };
    const W = 1024, CX = 512, CY = 512;
    const NAVY_R = 330; // 濃紺の円の半径（下絵では約 346。縁の面取りの内側に収める）

    function abortError() {
        const E = root.StageEffects;
        if (E && typeof E.abortError === 'function') return E.abortError();
        const e = new Error('aborted'); e.name = 'AbortError'; return e;
    }

    function loadImage(uri, signal) {
        return new Promise((resolve, reject) => {
            if (signal.aborted) { reject(abortError()); return; }
            const img = new root.Image();
            const onAbort = () => reject(abortError());
            signal.addEventListener('abort', onAbort, { once: true });
            const done = (fn, v) => { signal.removeEventListener('abort', onAbort); fn(v); };
            img.onerror = () => done(reject, new Error('texture image failed'));
            img.onload = () => done(resolve, img);
            img.src = uri;
            if (typeof img.decode === 'function') img.decode().then(() => done(resolve, img), () => { /* onerror/onload に任せる */ });
        });
    }

    function loadFonts(result) {
        const d = root.document;
        if (!d.fonts || typeof d.fonts.load !== 'function') return Promise.resolve();
        const txt = String(result.title) + String(result.subtitle) + String(result.badge);
        let timer = 0;
        const limit = new Promise((r) => { timer = setTimeout(r, 400); }); // 最長400ms。無ければ serif で描く
        const load = Promise.all([d.fonts.load('700 80px "Shippori Mincho"', txt), d.fonts.load('700 60px Cinzel', String(result.badge))]).catch(() => {});
        return Promise.race([load, limit]).then(() => clearTimeout(timer));
    }

    /** 1行で幅（maxW）に収まる最大サイズ。収まらなければ最小サイズ（描くとき maxWidth で締める） */
    function fitLine(g, text, family, weight, maxW, maxSize, minSize) {
        const s = String(text);
        for (let z = maxSize; z >= minSize; z -= 2) {
            g.font = weight + ' ' + z + 'px ' + family;
            if (g.measureText(s).width <= maxW) return { size: z, lines: [s] };
        }
        return { size: minSize, lines: [s] };
    }

    /**
     * 名前を円の中の枠（幅 maxW・高さ maxH）に収める。1行と2行を比べ、2行のほうが 15% 以上大きく読めるときだけ2行にする。
     * 2行の切れ目は「青い｜夜」のように最初の「い」の後ろ（あれば）か、真ん中。長い名前ほど字が小さくなる。
     * 戻り値 = { size, lines }。どちらでも収まらなければ最小サイズの1行（描くとき maxWidth で締める）
     */
    function fitBlock(g, text, family, weight, maxW, maxH, maxSize, minSize, lh) {
        const s = String(text), chars = Array.from(s), k = lh || 1.18;
        const w = (str, z) => { g.font = weight + ' ' + z + 'px ' + family; return g.measureText(str).width; };
        let one = 0;
        for (let z = maxSize; z >= minSize; z -= 2) { if (z * k <= maxH && w(s, z) <= maxW) { one = z; break; } }
        let two = null;
        if (chars.length > 1) {
            const cuts = [];
            const ii = chars.indexOf('い');
            if (ii >= 1 && ii <= 3 && ii < chars.length - 1) cuts.push(ii + 1);
            cuts.push(Math.ceil(chars.length / 2));
            cuts.forEach((c) => {
                const a = chars.slice(0, c).join(''), b = chars.slice(c).join('');
                for (let z = maxSize; z >= minSize * 0.8; z -= 2) {
                    if (2 * z * k <= maxH && Math.max(w(a, z), w(b, z)) <= maxW) { if (!two || z > two.size) two = { size: z, lines: [a, b] }; break; }
                }
            });
        }
        if (one && (!two || two.size < one * 1.15)) return { size: one, lines: [s] };
        if (two) return two;
        return { size: minSize, lines: [s] };
    }

    function newCanvas(w, h, reg) {
        const cv = root.document.createElement('canvas');
        cv.width = w; cv.height = h;
        if (reg) reg.push(cv);
        return cv;
    }

    /** 下絵が読めなかったときの代わり: 真鍮の輪と濃紺の円 */
    function plainMedal(g) {
        g.fillStyle = '#0a0f22'; g.fillRect(0, 0, W, W);
        g.fillStyle = '#c9a255'; g.beginPath(); g.arc(CX, CY, W * 0.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#0f1936'; g.beginPath(); g.arc(CX, CY, NAVY_R + 12, 0, Math.PI * 2); g.fill();
    }

    /** 表面: 濃紺の円の中に、上 = バッジ（KIN 番号）＋金の極細の線、中央 = 名前、下 = 音。img が null なら代わりの絵の上に */
    function drawFront(img, result, reg) {
        const cv = newCanvas(W, W, reg), g = cv.getContext('2d');
        g.imageSmoothingQuality = 'high';
        if (img) g.drawImage(img, 0, 0, W, W); else plainMedal(g);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        const put = (text, y, family, size, color, maxW, weight) => {
            g.font = (weight || 700) + ' ' + size + 'px ' + family;
            g.shadowColor = 'rgba(2,4,14,.55)'; g.shadowBlur = 5; // 濃紺の上でも文字の縁が締まるように、ごく薄い影
            g.fillStyle = color;
            g.fillText(text, CX, y, maxW);
            g.shadowBlur = 0;
        };
        // 上: バッジ
        if ('letterSpacing' in g) g.letterSpacing = '8px';
        const badge = fitLine(g, result.badge, EN, 700, 380, 70, 28);
        put(badge.lines[0], CY - 168, EN, badge.size, INK.badge, 400);
        // 極細の金の線とひし形
        const ry = CY - 112, rg = g.createLinearGradient(CX - 200, 0, CX + 200, 0);
        rg.addColorStop(0, 'rgba(214,178,107,0)'); rg.addColorStop(0.5, 'rgba(214,178,107,.95)'); rg.addColorStop(1, 'rgba(214,178,107,0)');
        g.fillStyle = rg; g.fillRect(CX - 200, ry - 1.5, 400, 3);
        g.save(); g.translate(CX, ry); g.rotate(Math.PI / 4); g.fillStyle = INK.rule; g.fillRect(-6, -6, 12, 12); g.restore();
        // 中央: 名前（1〜2行。長い名前ほど小さく）
        if ('letterSpacing' in g) g.letterSpacing = '2px';
        const title = fitBlock(g, result.title, SERIF, 700, 560, 196, 124, 40);
        const lh = title.size * 1.18;
        let y = CY - 4 - (title.lines.length - 1) * lh / 2;
        title.lines.forEach((ln) => { put(ln, y, SERIF, title.size, INK.title, 580); y += lh; });
        // 下: 音
        if ('letterSpacing' in g) g.letterSpacing = '6px';
        const sub = fitLine(g, result.subtitle || '', SERIF, 700, 440, 54, 26);
        put(sub.lines[0], CY + 150, SERIF, sub.size, INK.sub, 450);
        if ('letterSpacing' in g) g.letterSpacing = '0px';
        return cv;
    }

    root.StageChronoFace = { loadImage, loadFonts, fitLine, fitBlock, drawFront, newCanvas, NAVY_R, SERIF, EN };
})(typeof globalThis !== 'undefined' ? globalThis : this);
