/**
 * テーマ: 和モダン金箔（本格占い向け）
 * 漆黒 x 和紙 x 金箔。紋章名が筆で書かれるように現れ、最後に朱色の落款が押される。
 * 登録時に DOM は触らない。
 */
(function (root) {
    'use strict';

    const DURATION = 4600; // ms
    const LEAF = ['#e6c15a', '#f3dc8e', '#c99a2e', '#fff1c0'];

    root.StageThemes.register({
        id: 'wamodern',
        label: '和モダン金箔',
        shortLabel: '和モダン',
        description: '漆黒に金箔が舞い、筆で名が記され、落款が押されます。',
        themeColor: '#0c0a09',
        duration: DURATION,

        async play(ctx) {
            const { stageEl, result, audio, effects: E, fx, signal } = ctx;
            const tl = E.timeline(signal);

            const wrap = E.el('div', 'wa-wrap');
            const paper = E.el('div', 'wa-paper');
            const chars = Array.from(result.title);
            const title = E.el('div', 'wa-title');
            title.style.fontSize = Math.min(60, Math.floor(300 / Math.max(chars.length, 1))) + 'px';
            const spans = chars.map((ch) => {
                const s = E.el('span', 'wa-char', ch);
                title.appendChild(s);
                return s;
            });
            const sub = E.el('div', 'wa-sub', result.subtitle);
            const seal = E.el('div', 'wa-seal');
            seal.append(E.el('span', 'wa-seal-k', 'KIN'), E.el('span', 'wa-seal-n', result.key));
            paper.append(title, sub, seal);
            wrap.appendChild(paper);
            stageEl.appendChild(wrap);
            // 縦書きの題字が紙の高さに収まるよう、紙の高さからも文字の大きさを決める（幅320pxで8文字が折れる対策）
            const paperH = paper.clientHeight;
            if (paperH > 0) {
                const fit = Math.floor((paperH * 0.8) / (Math.max(chars.length, 1) * 1.06));
                const cur = parseInt(title.style.fontSize, 10);
                if (fit > 0 && fit < cur) title.style.fontSize = fit + 'px';
            }

            fx.ambient({
                kind: 'leaf', rate: 14, from: 'top', colors: LEAF, size: [2.5, 6],
                life: [2.2, 3.6], angle: [Math.PI * 0.35, Math.PI * 0.65], speed: [18, 55], drag: 0.1, fadeIn: 0.4
            });
            audio.play('suzu');

            await tl.at(120);
            wrap.classList.add('is-in');

            await tl.at(650);
            audio.play('hyoshigi');
            const gap = Math.min(340, Math.floor(1900 / Math.max(chars.length, 1)));
            for (let i = 0; i < spans.length; i++) {
                spans[i].classList.add('on');
                if (i === 0 || i % 2 === 0) fx.burst('leaf', 0.5, 0.42, 3, { speed: [10, 60], colors: LEAF, size: [2, 4], life: [0.8, 1.4], gravity: 40 });
                await tl.at(650 + gap * (i + 1));
            }

            await tl.at(2750);
            sub.classList.add('on');

            await tl.at(3150);
            audio.play('hyoshigi', { double: false });

            await tl.at(3350);
            seal.classList.add('is-stamp');
            wrap.classList.add('is-shake');
            audio.play('ton');
            fx.burst('leaf', 0.5, 0.55, 40, { speed: [60, 280], colors: LEAF, size: [2, 6], life: [1, 1.8], gravity: 160, drag: 1.2 });

            await tl.at(DURATION);
        }
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
