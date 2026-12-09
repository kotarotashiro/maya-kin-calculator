/**
 * テーマ: 激アツ確変（SNS映え特化）
 * カウントダウン → レア度表示 → R から1段ずつ昇格 → 確変タグ表示。
 * 点滅は光過敏に配慮: 全画面フラッシュは昇格ごと(560ms間隔)で、1秒に3回を超えない。
 * 登録時に DOM は触らない。
 */
(function (root) {
    'use strict';

    const COUNT_STEP = 480;  // 3,2,1 の1つ分
    const REVEAL = 700;      // レア度（R）を見せる時間
    const PROMOTE = 560;     // 1段昇格あたり（> 334ms なので毎秒3回以下）
    const HOLD = 1000;       // 最終ランクの余韻
    const RANKS = ['R', 'SR', 'SSR', 'UR'];
    const RAINBOW = 'linear-gradient(120deg,#ff3b3b,#ffb13b,#fff23b,#3bff6e,#3bb5ff,#b43bff)';
    const FLASH_COLOR = { SR: '#7fe7ff', SSR: '#ffe27a', UR: RAINBOW };

    function plan(score) {
        const countEnd = COUNT_STEP * 3;
        const revealEnd = countEnd + REVEAL;
        const finalAt = revealEnd + PROMOTE * score;
        return { countEnd, revealEnd, finalAt, total: finalAt + HOLD };
    }

    root.StageThemes.register({
        id: 'fever',
        label: '激アツ確変',
        shortLabel: '確変',
        description: 'カウントダウンの先で、レア度が昇格します。',
        themeColor: '#120505',
        duration: plan(3).total, // 最長（UR）= 4820ms
        durationFor(result) {
            const s = result && result.rarity ? Math.max(0, Math.min(3, result.rarity.score | 0)) : 0;
            return plan(s).total;
        },

        async play(ctx) {
            const { stageEl, result, audio, effects: E, fx, signal } = ctx;
            const score = Math.max(0, Math.min(3, result.rarity.score | 0));
            const p = plan(score);
            const tl = E.timeline(signal);

            const wrap = E.el('div', 'fv-wrap');
            const rays = E.el('div', 'fv-rays');
            const count = E.el('div', 'fv-count', '3');
            const label = E.el('div', 'fv-label', 'RARITY CHECK');
            const rank = E.el('div', 'fv-rank', 'R');
            rank.dataset.rank = 'R';
            const tags = E.el('div', 'fv-tags');
            wrap.append(rays, count, label, rank, tags);
            stageEl.appendChild(wrap);

            const bump = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };

            // 3, 2, 1
            for (let i = 0; i < 3; i++) {
                count.textContent = String(3 - i);
                bump(count, 'is-pop');
                audio.play('beep', { freq: 660 + i * 110 });
                await tl.at(COUNT_STEP * (i + 1));
            }

            // レア度表示（まず R）
            count.classList.add('is-gone');
            wrap.classList.add('is-reveal');
            bump(rank, 'is-bump');
            audio.play('sweep', { dur: 0.4 });
            fx.burst('spark', 0.5, 0.5, 18, { speed: [120, 380], colors: ['#ffffff', '#ffd9a0', '#ff8a5c'], size: [3, 7], life: [0.5, 0.9], drag: 1.5 });

            // R から1段ずつ昇格
            for (let s = 1; s <= score; s++) {
                await tl.at(p.revealEnd + PROMOTE * (s - 1));
                const r = RANKS[s];
                rank.textContent = r;
                rank.dataset.rank = r;
                bump(rank, 'is-bump');
                wrap.classList.add('is-shake');
                setTimeout(() => wrap.classList.remove('is-shake'), 380);
                E.flash(stageEl, { color: FLASH_COLOR[r], peak: s === 3 ? 0.55 : 0.4, ms: 480 });
                audio.play('chord', { step: s });
                if (s >= 2) audio.play('kira', { count: s === 3 ? 12 : 8 });
                fx.burst(s >= 2 ? 'confetti' : 'spark', 0.5, 0.5, 16 + s * 10, {
                    speed: [140, 420], colors: ['#fff', '#ffd23f', '#ff4d6d', '#4dd2ff', '#9b6bff'],
                    size: [3, 7], life: [0.7, 1.3], gravity: s >= 2 ? 200 : 0, drag: 1.2
                });
            }

            // 確変タグ
            await tl.at(p.finalAt);
            label.textContent = score === 0 ? 'STANDARD' : '確変！';
            label.classList.add('is-hot');
            const list = result.rarity.tags.length ? result.rarity.tags.map((t) => t.label) : ['通常ゾーン'];
            list.forEach((txt, i) => {
                const chip = E.el('span', 'fv-tag', txt);
                chip.style.animationDelay = (i * 90) + 'ms';
                tags.appendChild(chip);
            });
            if (score > 0) audio.play('kira', { count: 6 });

            await tl.at(p.total);
        }
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
