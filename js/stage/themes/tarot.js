/**
 * テーマ: 星灯りタロット（大人の女性向け）
 * 濃紺 x シャンパンゴールド。光の粒が舞い、カードが3Dでめくれて結果が現れる。
 * 指揮役: WebGL が使えれば tarot-3d.js（Three.js）で流し、使えない・途中で失敗したときは
 * 従来の CSS 演出（playCss）に、残り時間へ収めて切り替える。
 * 登録時に DOM・THREE は触らない（play の中でだけ触る）。
 * 待機: 自動演出（4.6秒）が終わっても結果へ進まず、「タップして鑑定結果を見る」で待つ（3D 版・CSS 版とも。tarot-3d-hold.js）。
 * controller が ctx.holdBegin を渡したときだけ（低モーション設定のときは渡されない＝従来どおり自動で進む）。
 */
(function (root) {
    'use strict';

    const DURATION = 4600; // ms（3D 版の総時間。CSS 版もこの枠に収める）
    const CSS_PLAN = [80, 1500, 2300, 3500, 4400]; // CSS 版の段取り（入場・溜め・反転・余韻・終わり）
    const GOLD = ['#f6e3a8', '#e8c872', '#d9b25f', '#fff0c4', '#f1d489']; // 金系だけ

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

    /** 3D 版。フェーズごとに音と字幕を合わせる。失敗したら reject（呼び出し側が CSS 版へ切り替える） */
    async function play3d(ctx, T3D, hold) {
        const { stageEl, result, audio, effects: E, fx, signal } = ctx;
        const caption = E.el('p', 'tr3d-caption', '星が、あなたの名前を呼んでいます');
        stageEl.appendChild(caption);
        // フレームが飛んで phase をまとめて越えたときは、字幕は全部反映し、音は最新の phase だけ鳴らす（二重に鳴らさない）
        const onPhase = (name, latest) => {
            const sound = latest !== false;
            if (name === 'descend') { if (sound) audio.play('harp'); }
            else if (name === 'gather') { caption.textContent = 'カードがひらきます'; if (sound) audio.play('bell', { freq: 784 }); }
            else if (name === 'flip') { if (sound) audio.play('sparkle'); }
            else if (name === 'linger') caption.classList.add('is-hide');
            else if (name === 'shimmer') { if (sound) audio.play('bell', { freq: 1318 }); }
        };
        try {
            await T3D.play({ stageEl, result, signal, audio, fx, onPhase, onHold: hold });
        } finally {
            if (caption.parentNode) caption.parentNode.removeChild(caption);
        }
    }

    /** CSS 版の待機: めくれたカードを浮遊させ、ポインターに合わせて少し傾け、タップで結果へ（450msでフェードアウト） */
    async function holdCss(ctx, wrap, card) {
        const { effects: E, signal } = ctx;
        const H = root.StageTarotHold;
        if (!H) return;
        ctx.holdBegin();
        wrap.classList.add('is-hold');
        card.classList.add('is-hold');
        const h = H.create({
            container: wrap, signal, flow: true,
            onTilt: (x, y) => {
                card.style.setProperty('--tr-ry', (x * 5.4).toFixed(2) + 'deg');
                card.style.setProperty('--tr-rx', (-y * 5.4).toFixed(2) + 'deg');
                card.style.setProperty('--tr-sx', x.toFixed(2));
                card.style.setProperty('--tr-sy', y.toFixed(2));
            }
        });
        try {
            if ((await h.promise) === 'abort') return;
            wrap.classList.add('is-leave');
            await E.sleep(H.LEAVE_MS, signal);
        } finally { h.dispose(); }
    }

    /** 従来の CSS 演出。usedMs = すでに使った時間。残りが少なければ間隔を詰め、ほぼ無ければ結果のカードだけ見せる */
    async function playCss(ctx, usedMs) {
        const { stageEl, result, audio, effects: E, fx, signal } = ctx;
        const remain = Math.max(0, DURATION - usedMs);
        const instant = remain < 800;
        const k = Math.min(1, Math.max(0.35, remain / CSS_PLAN[4]));
        // どの時刻も remain を越えさせない（k の下限で段取りが残りより長くなるのを防ぐ）
        const at = CSS_PLAN.map((v) => Math.max(0, Math.min(v * k, remain - 40)));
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
        if (k < 0.8) wrap.classList.add('is-fast'); // 時間が足りないときは動きを速くする
        stageEl.appendChild(wrap);
        name.style.fontSize = E.fitSize(Array.from(result.title).length, card.clientWidth - 36, 28, 16) + 'px';

        if (instant) { // ほぼ時間が残っていない: 反転済みのカードをそのまま見せる
            wrap.classList.add('is-fast', 'is-in');
            card.classList.add('is-flip');
            caption.classList.add('is-hide');
            audio.play('sparkle');
            await tl.at(remain);
            if (ctx.holdBegin) await holdCss(ctx, wrap, card);
            return;
        }

        fx.ambient({
            kind: 'dot', rate: 12, from: 'anywhere', colors: GOLD, size: [1.5, 4.5],
            life: [1.6, 3.2], speed: [3, 16], drag: 0.2, fadeIn: 0.5
        });
        audio.play('harp');

        await tl.at(at[0]);
        wrap.classList.add('is-in');

        await tl.at(at[1]);
        card.classList.add('is-glow');
        caption.textContent = 'カードがひらきます';
        audio.play('bell', { freq: 784 });
        fx.burst('dot', 0.5, 0.48, 18, { speed: [30, 150], colors: GOLD, size: [2, 5], life: [1, 1.9] });

        await tl.at(at[2]);
        card.classList.add('is-flip');
        audio.play('sparkle');
        fx.burst('star', 0.5, 0.48, 7, { speed: [40, 180], colors: GOLD, size: [3, 6], life: [0.9, 1.6], drag: 0.8 });

        await tl.at(at[3]);
        caption.classList.add('is-hide');
        audio.play('bell', { freq: 1318 });
        fx.burst('dot', 0.5, 0.48, 14, { speed: [20, 110], colors: GOLD, size: [2, 4.5], life: [1.2, 2] });

        await tl.at(remain);
        if (ctx.holdBegin) await holdCss(ctx, wrap, card);
    }

    root.StageTarotFallback = { playCss, DURATION }; // テスト用: CSS 版を直接動かせるように

    root.StageThemes.register({
        id: 'tarot',
        label: '星灯りタロット',
        shortLabel: 'タロット',
        description: '濃紺の夜に星が灯り、カードがそっとめくれます。',
        themeColor: '#0b1030',
        duration: DURATION,
        holdsForTap: true, // 自動演出のあと、タップで結果へ（controller が ctx.holdBegin を渡したときだけ）

        async play(ctx) {
            const T3D = root.StageTarot3D;
            const t0 = performance.now();
            let held = false; // 3D 版が待機に入ったか（入ったあとの失敗は、CSS 版へ戻さず結果へ進む）
            const hold = (typeof ctx.holdBegin === 'function' && root.StageTarotHold) ? () => { held = true; ctx.holdBegin(); } : null;
            let ok = false;
            try { ok = !!(T3D && T3D.isSupported()); } catch (e) { ok = false; }
            if (ok) {
                try {
                    await play3d(ctx, T3D, hold);
                    return;
                } catch (err) {
                    // 中断（スキップ・時間切れ）は何もせず抜ける。それ以外の失敗は軽い CSS 演出に切り替える
                    if (ctx.signal.aborted || ctx.effects.isAbort(err) || held) return;
                    console.warn('[stage] tarot 3D failed; falling back to CSS', err);
                }
            }
            await playCss(ctx, performance.now() - t0);
        }
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
