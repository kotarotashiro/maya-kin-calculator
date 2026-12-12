/**
 * 星灯りタロットの3D演出: カードの絵づくり（表面の文字入りテクスチャ・光の粒・光沢の筋・画像読み込み）。
 * tarot-3d.js から使う。読み込み時に THREE も DOM も触らない。
 * 作った 2D canvas は reg（配列）に入れて返す。後始末で 0x0 にして GPU/メモリを早く手放す。
 */
(function (root) {
    'use strict';

    const SERIF = '"Shippori Mincho","Noto Serif JP","Hiragino Mincho ProN","Yu Mincho",serif';
    const EN = 'Cinzel,"Shippori Mincho",serif';
    const PAPER = '#f3ead6'; // 表面の画像が読めなかったときの地の色（アイボリー）
    const INK = { badge: '#9c7322', title: '#131a3d', sub: '#3b4266' }; // 明るい紙に合わせた色（金・濃紺・濃紺グレー）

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

    /** 幅に収まる最大サイズ → 収まらなければ2行（noWrap なら縮めるだけ）→ それでもだめなら最小サイズ（描くとき maxWidth で締める） */
    function fitLines(g, text, family, maxW, maxSize, minSize, noWrap) {
        const chars = Array.from(String(text));
        const w = (s, size) => { g.font = '700 ' + size + 'px ' + family; return g.measureText(s).width; };
        for (let s = maxSize; s >= minSize; s -= 2) if (w(text, s) <= maxW) return { size: s, lines: [String(text)] };
        if (!noWrap && chars.length > 1) {
            const mid = Math.ceil(chars.length / 2);
            const a = chars.slice(0, mid).join(''), b = chars.slice(mid).join('');
            for (let s = maxSize; s >= minSize * 0.8; s -= 2) if (Math.max(w(a, s), w(b, s)) <= maxW) return { size: s, lines: [a, b] };
        }
        return { size: minSize, lines: [String(text)] };
    }

    /** 表面: アイボリーの枠画像の中央に文字を描く（fillText のみ。HTML は作らない）。img が null なら紙色の地に文字だけ */
    function drawFront(img, result, reg) {
        const W = 1024, H = 1536, cx = W / 2, maxW = W * 0.66;
        const cv = root.document.createElement('canvas');
        cv.width = W; cv.height = H;
        if (reg) reg.push(cv);
        const g = cv.getContext('2d');
        g.imageSmoothingQuality = 'high';
        if (img) g.drawImage(img, 0, 0, W, H);
        else { g.fillStyle = PAPER; g.fillRect(0, 0, W, H); }
        g.textAlign = 'center'; g.textBaseline = 'middle';
        const put = (text, y, family, size, color) => {
            g.font = '700 ' + size + 'px ' + family;
            g.shadowColor = 'rgba(80,60,20,.18)'; g.shadowBlur = 3; // 光る影はやめて、ごく薄い影だけ
            g.fillStyle = color;
            g.fillText(text, cx, y, maxW);
            g.shadowBlur = 0;
        };
        if ('letterSpacing' in g) g.letterSpacing = '10px';
        const badge = fitLines(g, result.badge, EN, maxW, 84, 24, true); // バッジは折り返さず、収まるまで縮める
        put(badge.lines[0], H * 0.385, EN, badge.size, INK.badge);
        if ('letterSpacing' in g) g.letterSpacing = '2px';
        const title = fitLines(g, result.title, SERIF, maxW, 150, 64);
        const lh = title.size * 1.2;
        let y = H * 0.48 - (title.lines.length - 1) * lh / 2;
        title.lines.forEach((ln) => { put(ln, y, SERIF, title.size, INK.title); y += lh; });
        const ruleY = H * 0.48 + (title.lines.length * lh) / 2 + 44;
        const rg = g.createLinearGradient(cx - 190, 0, cx + 190, 0);
        rg.addColorStop(0, 'rgba(156,115,34,0)'); rg.addColorStop(0.5, 'rgba(156,115,34,.95)'); rg.addColorStop(1, 'rgba(156,115,34,0)');
        g.fillStyle = rg; g.fillRect(cx - 190, ruleY - 1.5, 380, 3);
        g.save(); g.translate(cx, ruleY); g.rotate(Math.PI / 4); g.fillStyle = INK.badge; g.fillRect(-7, -7, 14, 14); g.restore();
        if ('letterSpacing' in g) g.letterSpacing = '8px';
        const sub = fitLines(g, result.subtitle || '', SERIF, maxW, 58, 32);
        let sy = ruleY + 70;
        sub.lines.forEach((ln) => { put(ln, sy, SERIF, sub.size, INK.sub); sy += sub.size * 1.2; });
        return cv;
    }

    function canvasTexture(w, h, draw, reg) {
        const cv = root.document.createElement('canvas');
        cv.width = w; cv.height = h;
        if (reg) reg.push(cv);
        draw(cv.getContext('2d'));
        return new root.THREE.CanvasTexture(cv);
    }

    function glowTexture(stops, reg) {
        return canvasTexture(128, 128, (g) => {
            const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
            stops.forEach((s) => gr.addColorStop(s[0], s[1]));
            g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        }, reg);
    }

    function solidTexture(color, reg) {
        return canvasTexture(4, 4, (g) => { g.fillStyle = color; g.fillRect(0, 0, 4, 4); }, reg);
    }

    /** 光沢の筋。中央だけ明るい斜めの帯（暖色寄り。明るい紙でも白飛びしにくい） */
    function streakTexture(reg) {
        return canvasTexture(512, 768, (g) => {
            g.translate(256, 384); g.rotate(0.35);
            const gr = g.createLinearGradient(-80, 0, 80, 0);
            gr.addColorStop(0, 'rgba(255,214,150,0)'); gr.addColorStop(0.5, 'rgba(255,222,165,.9)'); gr.addColorStop(1, 'rgba(255,214,150,0)');
            g.fillStyle = gr; g.fillRect(-80, -700, 160, 1400);
        }, reg);
    }

    /**
     * 裏の模様が下から上へ灯っていくための帯（alphaMap 用）。縦方向だけの白→黒（下が白）。
     * 使い方: texture.offset.y = 0.5 - 1.3 * 進み具合(0〜1)。0 で全部黒（灯らない）、1 で全部白（全部灯る）。ぼかしの幅はカードの高さの約 3 割
     */
    function sweepTexture(reg) {
        return canvasTexture(4, 256, (g) => {
            const gr = g.createLinearGradient(0, 0, 0, 256);
            gr.addColorStop(0, '#000'); gr.addColorStop(0.5, '#000');
            for (let i = 1; i < 10; i++) { const k = i / 10, v = Math.round(255 * k * k * (3 - 2 * k)); gr.addColorStop(0.5 + 0.3 * k, 'rgb(' + v + ',' + v + ',' + v + ')'); }
            gr.addColorStop(0.8, '#fff'); gr.addColorStop(1, '#fff');
            g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
        }, reg);
    }

    /** カードの縁のほのかな金の灯り（カードより周り 0.28 ずつ大きい板に貼る）。ぼかしは板の縁に届く前に消えるので、端で切れない */
    function edgeTexture(reg) {
        return canvasTexture(256, 356, (g) => {
            g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,224,150,1)'; g.lineWidth = 3;
            g.shadowColor = 'rgba(255,205,110,1)'; g.shadowBlur = 20;
            for (let i = 0; i < 3; i++) { g.beginPath(); g.rect(28, 28, 200, 300); g.stroke(); }
        }, reg);
    }

    root.StageTarotFace = { loadImage, loadFonts, fitLines, drawFront, glowTexture, solidTexture, streakTexture, sweepTexture, edgeTexture, PAPER };
})(typeof globalThis !== 'undefined' ? globalThis : this);
