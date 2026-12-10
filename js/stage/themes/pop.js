/**
 * テーマ: ポップガチャ（子ども・ファミリー向け）
 * ツヤツヤのカプセルが落ちて弾み、揺れて、ポンッと開いて景品メダルが飛び出す。おもちゃ撮影スタジオ風。
 * 指揮役: WebGL が使えれば pop-3d.js（Three.js）で流し、使えない・途中で失敗したときは
 * 従来の CSS 演出（playCss）に、残り時間へ収めて切り替える。
 * 登録時に DOM・THREE は触らない（play の中でだけ触る）。
 * 待機: 自動演出（4.2秒）が終わっても結果へ進まず、「タップして結果をみる」で待つ（3D 版・CSS 版とも。tarot-3d-hold.js を使い回す）。
 * controller が ctx.holdBegin を渡したときだけ（低モーション設定のときは渡されない＝従来どおり自動で進む）。
 */
(function (root) {
    'use strict';

    const DURATION = 4200; // ms（3D 版の総時間。CSS 版もこの枠に収める）
    const CSS_PLAN = [30, 650, 1250, 1850, 2200, 2450, 3100]; // CSS 版の段取り（落下・揺れ・声かけ・揺れ・開封・景品・ゲット）
    const CONFETTI = ['#ff5c77', '#ffc928', '#38b6ff', '#7ddc6a', '#b08cff', '#ff9a52'];
    const HOLD_LABEL = 'タップして結果をみる', HOLD_CLASS = 'pp-hold-btn';

    // 彩度の低い色（白KINのグレーなど）は、ポップに見えるラベンダーに置き換える（CSS 版用）
    function candy(hex) {
        const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
        if (!m) return '#ff8fc0';
        const n = parseInt(m[1], 16);
        const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        return mx - mn < 0.2 ? '#b79bff' : hex;
    }

    /** 3D 版。フェーズごとに音と字幕を合わせる。失敗したら reject（呼び出し側が CSS 版へ切り替える） */
    async function play3d(ctx, T3D, hold) {
        const { stageEl, audio, effects: E, signal } = ctx;
        const caption = E.el('p', 'pp3d-caption', 'ガチャガチャ…');
        stageEl.appendChild(caption);
        // フレームが飛んで phase をまとめて越えたときは、字幕は全部反映し、音は最新の phase だけ鳴らす（二重に鳴らさない）
        const onPhase = (name, latest) => {
            const sound = latest !== false;
            if (name === 'land') { if (sound) audio.play('pon'); }
            else if (name === 'shake') { if (sound) { audio.play('shake', { count: 4 }); audio.play('picopico', { base: 523.25 }); } }
            else if (name === 'shake2') { caption.textContent = 'なにが出るかな？'; if (sound) { audio.play('shake', { count: 4 }); audio.play('picopico', { base: 659.25 }); } }
            else if (name === 'shake3') { if (sound) { audio.play('shake', { count: 3 }); audio.play('picopico', { base: 783.99 }); } }
            else if (name === 'open') { caption.textContent = 'ポンッ！'; if (sound) audio.play('pon'); }
            else if (name === 'prize') { if (sound) audio.play('fanfare'); }
            else if (name === 'linger') caption.textContent = 'ゲットしたよ！';
            else if (name === 'shimmer') caption.classList.add('is-hide');
        };
        try {
            await T3D.play({ stageEl, result: ctx.result, signal, audio, fx: ctx.fx, onPhase, onHold: hold });
        } finally {
            if (caption.parentNode) caption.parentNode.removeChild(caption);
        }
    }

    /** CSS 版の待機: 景品カードをふわふわ浮かせ、「タップして結果をみる」で結果へ（450msでフェードアウト） */
    async function holdCss(ctx, wrap) {
        const { effects: E, signal } = ctx;
        const H = root.StageTarotHold;
        if (!H) return;
        ctx.holdBegin();
        wrap.classList.add('is-hold');
        const h = H.create({ container: wrap, signal, label: HOLD_LABEL, btnClass: HOLD_CLASS });
        try {
            if ((await h.promise) === 'abort') return;
            wrap.classList.add('is-leave');
            await E.sleep(H.LEAVE_MS, signal);
        } finally { h.dispose(); }
    }

    /** 従来の CSS 演出。usedMs = すでに使った時間。残りが少なければ間隔を詰め、ほぼ無ければ景品だけ見せる */
    async function playCss(ctx, usedMs) {
        const { stageEl, result, audio, effects: E, fx, signal } = ctx;
        const remain = Math.max(0, DURATION - usedMs);
        const instant = remain < 800;
        const k = Math.min(1, Math.max(0.35, remain / DURATION));
        const at = CSS_PLAN.map((v) => Math.max(0, Math.min(v * k, remain - 40)));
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

        if (instant) { // ほぼ時間が残っていない: 景品を出した状態をそのまま見せる
            wrap.classList.add('is-open', 'is-prize', 'is-fast');
            caption.classList.add('is-hide');
            audio.play('fanfare');
            await tl.at(remain);
            if (ctx.holdBegin) await holdCss(ctx, wrap);
            return;
        }

        await tl.at(at[0]);
        wrap.classList.add('is-drop');
        audio.play('pon');

        await tl.at(at[1]);
        wrap.classList.add('is-shake');
        audio.play('shake', { count: 4 });
        audio.play('picopico', { base: 523.25 });

        await tl.at(at[2]);
        audio.play('shake', { count: 4 });
        audio.play('picopico', { base: 659.25 });
        caption.textContent = 'なにが出るかな？';

        await tl.at(at[3]);
        audio.play('shake', { count: 3 });
        audio.play('picopico', { base: 783.99 });

        await tl.at(at[4]);
        wrap.classList.remove('is-shake');
        wrap.classList.add('is-open');
        caption.textContent = 'ポンッ！';
        audio.play('pon');
        fx.burst('star', 0.5, 0.45, 26, { speed: [90, 340], colors: CONFETTI, size: [4, 9], life: [0.9, 1.6], gravity: 220, drag: 0.8 });
        fx.burst('confetti', 0.5, 0.45, 34, { speed: [80, 300], colors: CONFETTI, size: [3, 6], life: [1.2, 2], gravity: 260, drag: 0.9 });

        await tl.at(at[5]);
        wrap.classList.add('is-prize');
        audio.play('fanfare');

        await tl.at(at[6]);
        caption.textContent = 'ゲットしたよ！';
        fx.burst('star', 0.5, 0.4, 18, { speed: [60, 240], colors: CONFETTI, size: [3, 8], life: [1, 1.7], gravity: 200, drag: 0.8 });

        await tl.at(remain);
        if (ctx.holdBegin) {
            caption.classList.add('is-hide');
            await holdCss(ctx, wrap);
        }
    }

    root.StagePopFallback = { playCss, DURATION }; // テスト用: CSS 版を直接動かせるように

    root.StageThemes.register({
        id: 'pop',
        label: 'ポップガチャ',
        shortLabel: 'ガチャ',
        description: 'カプセルがガタガタ揺れて、ポンッと弾けます。',
        themeColor: '#fbf1df',
        duration: DURATION,
        holdsForTap: true, // 自動演出のあと、タップで結果へ（controller が ctx.holdBegin を渡したときだけ）

        async play(ctx) {
            const T3D = root.StagePop3D;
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
                    console.warn('[stage] pop 3D failed; falling back to CSS', err);
                }
            }
            await playCss(ctx, performance.now() - t0);
        }
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
