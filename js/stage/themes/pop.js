/**
 * テーマ: ポップガチャ（子ども・ファミリー向け）
 * 明るいパステル。カプセルが揺れて弾け、星が飛び散る。
 * 登録時に DOM は触らない。
 */
(function (root) {
    'use strict';

    const DURATION = 4200; // ms
    const CONFETTI = ['#ff7eb6', '#ffc94d', '#6fd6ff', '#9be37a', '#b79bff', '#ff9a62'];

    // 彩度の低い色（白KINのグレーなど）は、ポップに見えるラベンダーに置き換える
    function candy(hex) {
        const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
        if (!m) return '#ff8fc0';
        const n = parseInt(m[1], 16);
        const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        return mx - mn < 0.2 ? '#b79bff' : hex;
    }

    root.StageThemes.register({
        id: 'pop',
        label: 'ポップガチャ',
        shortLabel: 'ガチャ',
        description: 'カプセルがガタガタ揺れて、ポンッと弾けます。',
        themeColor: '#ffe9f3',
        duration: DURATION,

        async play(ctx) {
            const { stageEl, result, audio, effects: E, fx, signal } = ctx;
            const tl = E.timeline(signal);

            const wrap = E.el('div', 'pp-wrap');
            wrap.style.setProperty('--cap', candy(result.accent));
            const cap = E.el('div', 'pp-capsule');
            cap.append(E.el('div', 'pp-half pp-top'), E.el('div', 'pp-half pp-bot'));
            const prize = E.el('div', 'pp-prize');
            const name = E.el('div', 'pp-p-name', result.title);
            prize.append(E.el('div', 'pp-p-badge', result.badge), name, E.el('div', 'pp-p-sub', result.subtitle));
            const caption = E.el('p', 'pp-caption', 'ガチャガチャ…');
            wrap.append(cap, prize, caption);
            stageEl.appendChild(wrap);
            // 見出しは1行に収める（長い名前は小さく）
            name.style.fontSize = E.fitSize(Array.from(result.title).length, prize.clientWidth - 40, 52, 24) + 'px';

            await tl.at(30);
            wrap.classList.add('is-drop');
            audio.play('pon');

            await tl.at(650);
            wrap.classList.add('is-shake');
            audio.play('shake', { count: 4 });
            audio.play('picopico', { base: 523.25 });

            await tl.at(1250);
            audio.play('shake', { count: 4 });
            audio.play('picopico', { base: 659.25 });
            caption.textContent = 'なにが出るかな？';

            await tl.at(1850);
            audio.play('shake', { count: 3 });
            audio.play('picopico', { base: 783.99 });

            await tl.at(2200);
            wrap.classList.remove('is-shake');
            wrap.classList.add('is-open');
            caption.textContent = 'ポンッ！';
            audio.play('pon');
            fx.burst('star', 0.5, 0.45, 26, { speed: [90, 340], colors: CONFETTI, size: [4, 9], life: [0.9, 1.6], gravity: 220, drag: 0.8 });
            fx.burst('confetti', 0.5, 0.45, 34, { speed: [80, 300], colors: CONFETTI, size: [3, 6], life: [1.2, 2], gravity: 260, drag: 0.9 });

            await tl.at(2450);
            wrap.classList.add('is-prize');
            audio.play('fanfare');

            await tl.at(3100);
            caption.textContent = 'ゲットしたよ！';
            fx.burst('star', 0.5, 0.4, 18, { speed: [60, 240], colors: CONFETTI, size: [3, 8], life: [1, 1.7], gravity: 200, drag: 0.8 });

            await tl.at(DURATION);
        }
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
