/**
 * テーマ: 星灯りタロット（大人の女性向け）
 * 濃紺 x シャンパンゴールド。光の粒が舞い、カードが3Dでめくれて結果が現れる。
 * 登録時に DOM は触らない（play の中でだけ触る）。
 */
(function (root) {
    'use strict';

    const DURATION = 4400; // ms
    const GOLD = ['#f6e3a8', '#e8c872', '#fff7df', '#c9b2ff', '#a9c4ff'];

    // カード裏面の模様（固定の文字列。ユーザーデータは入れない）
    const BACK_SVG =
        '<svg viewBox="0 0 120 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<rect x="6" y="6" width="108" height="188" rx="10" fill="none" stroke="currentColor" stroke-width="1.2"/>' +
        '<rect x="12" y="12" width="96" height="176" rx="7" fill="none" stroke="currentColor" stroke-width="0.6" opacity=".6"/>' +
        '<circle cx="60" cy="100" r="30" fill="none" stroke="currentColor" stroke-width="1"/>' +
        '<circle cx="60" cy="100" r="20" fill="none" stroke="currentColor" stroke-width="0.6" opacity=".7"/>' +
        '<path d="M60 62 L66 94 L98 100 L66 106 L60 138 L54 106 L22 100 L54 94 Z" fill="currentColor" opacity=".9"/>' +
        '<path d="M60 30 q8 8 0 16 q-8 -8 0 -16z M60 154 q8 8 0 16 q-8 -8 0 -16z" fill="currentColor" opacity=".7"/>' +
        '</svg>';

    root.StageThemes.register({
        id: 'tarot',
        label: '星灯りタロット',
        shortLabel: 'タロット',
        description: '濃紺の夜に星が灯り、カードがそっとめくれます。',
        themeColor: '#0b1030',
        duration: DURATION,

        async play(ctx) {
            const { stageEl, result, audio, effects: E, fx, signal } = ctx;
            const tl = E.timeline(signal);

            const wrap = E.el('div', 'tr-wrap');
            const card = E.el('div', 'tr-card');
            const back = E.el('div', 'tr-face tr-back');
            back.innerHTML = BACK_SVG;
            const front = E.el('div', 'tr-face tr-front');
            const name = E.el('div', 'tr-f-name', result.title);
            front.append(
                E.el('div', 'tr-f-badge', result.badge),
                name,
                E.el('div', 'tr-f-rule'),
                E.el('div', 'tr-f-sub', result.subtitle)
            );
            card.append(back, front);
            const caption = E.el('p', 'tr-caption', '星が、あなたの名前を呼んでいます');
            wrap.append(card, caption);
            stageEl.appendChild(wrap);
            name.style.fontSize = E.fitSize(Array.from(result.title).length, card.clientWidth - 36, 28, 16) + 'px';

            fx.ambient({
                kind: 'dot', rate: 26, from: 'anywhere', colors: GOLD, size: [1.5, 4.5],
                life: [1.6, 3.2], speed: [3, 16], drag: 0.2, fadeIn: 0.5
            });
            audio.play('harp');

            await tl.at(80);
            wrap.classList.add('is-in');

            await tl.at(1500);
            card.classList.add('is-glow');
            caption.textContent = 'カードがひらきます';
            audio.play('bell', { freq: 784 });
            fx.burst('dot', 0.5, 0.48, 28, { speed: [30, 150], colors: GOLD, size: [2, 5], life: [1, 1.9] });

            await tl.at(2300);
            card.classList.add('is-flip');
            audio.play('sparkle');
            fx.burst('star', 0.5, 0.48, 10, { speed: [40, 180], colors: GOLD, size: [3, 6], life: [0.9, 1.6], drag: 0.8 });

            await tl.at(3500);
            caption.classList.add('is-hide');
            audio.play('bell', { freq: 1318 });
            fx.burst('dot', 0.5, 0.48, 22, { speed: [20, 110], colors: GOLD, size: [2, 4.5], life: [1.2, 2] });

            await tl.at(DURATION);
        }
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
