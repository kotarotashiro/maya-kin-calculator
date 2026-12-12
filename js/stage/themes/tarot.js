/**
 * テーマ: 星灯りタロット（大人の女性向け）
 * 濃紺 x シャンパンゴールド。静かな儀式: 約7秒の3幕。
 * 第1幕 切る（裏向きの5枚が扇形に浮かび、ゆっくり入れ替わる）→ 選ぶ（真ん中の1枚が前へ・ほかは闇へ沈む）→ 第2幕 満ちる（金粉が渦を巻いて吸い込まれ、裏の模様が下から灯る）→
 * 溜め（すべて静止・無音・字幕も消える）→ 第3幕 めくる（表＝結果が初めて見える。ベルの和音）→ 余韻（光沢の筋）。表は溜めが終わるまで一瞬も見えない（CSS 版は aria-hidden も付ける）。
 * 指揮役: WebGL が使えれば tarot-3d.js（Three.js）で流し、使えない・途中で失敗したときは
 * 同じ3幕の簡易版（CSS 演出 playCss）に、残り時間へ収めて切り替える。字幕の主語は「あなた」。
 * 登録時に DOM・THREE は触らない（play の中でだけ触る）。
 * 待機: 自動演出（7秒）が終わっても結果へ進まず、「タップして鑑定結果を見る」で待つ（3D 版・CSS 版とも。tarot-3d-hold.js）。
 * controller が ctx.holdBegin を渡したときだけ（低モーション設定のときは渡されない＝従来どおり自動で進む）。
 */
(function (root) {
    'use strict';

    const DURATION = 7000; // ms（3D 版の総時間。CSS 版もこの枠に収める）
    // CSS 版の段取り（ms）: 入場・選ぶ・満ちる・溜め・めくる・余韻・光沢・終わり。3D 版の時刻表（tarot-3d-motion.js の T）と同じ時刻
    const CSS_PLAN = [80, 2200, 3000, 4600, 4950, 6000, 6200, 7000];
    // 字幕（主語は「あなた」。占いの押しつけにならない短い言葉）
    const CAP = { shuffle: 'あなたの一枚を、星が選んでいます', pick: 'あなたの一枚が、決まりました', gather: 'あなたの星が、満ちていきます' };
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

    /**
     * 3D 版・CSS 版で共通: フェーズごとに音と字幕を合わせる。音は、見せ場（選ぶ瞬間のベル・めくる瞬間の和音）はフレームが飛んでも必ず鳴らし、
     * それ以外は最新の phase だけ鳴らす（二重に鳴らさない）。字幕は全部反映する。溜め（hush）は無音で、字幕も消える。
     * 満ちる音（harprise。1.6 秒）は、予定（gatherAtMs。ハンドラを作った時刻から測る）より GATHER_LATE_MS 以上遅れて鳴りそうなら鳴らさない（溜めの無音に食い込むため）。
     */
    const GATHER_LATE_MS = 100;
    function phaseHandler(audio, caption, gatherAtMs) {
        const now = () => (root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now());
        const t0 = now();
        return (name, latest) => {
            const sound = latest !== false;
            if (name === 'shuffle') { caption.textContent = CAP.shuffle; if (sound) audio.play('riffle'); }
            else if (name === 'pick') { caption.textContent = CAP.pick; audio.play('bell', { freq: 784 }); }
            else if (name === 'gather') { caption.textContent = CAP.gather; if (sound && now() - t0 - gatherAtMs < GATHER_LATE_MS) audio.play('harprise'); }
            else if (name === 'hush') caption.classList.add('is-hide'); // 溜め: 字幕も音も止める
            else if (name === 'flip') { audio.play('bellchord'); if (sound) audio.play('sparkle', { count: 5 }); }
            else if (name === 'shimmer') { if (sound) audio.play('bell', { freq: 1318 }); }
        };
    }

    /** 3D 版。失敗したら reject（呼び出し側が CSS 版へ切り替える） */
    async function play3d(ctx, T3D, hold) {
        const { stageEl, result, audio, effects: E, fx, signal } = ctx;
        const caption = E.el('p', 'tr3d-caption', CAP.shuffle);
        stageEl.appendChild(caption);
        const onPhase = phaseHandler(audio, caption, CSS_PLAN[2]);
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

    /**
     * CSS 演出（3D が使えないとき）。3D 版と同じ3幕の簡易版: 5枚の裏向きカード（飾りの4枚は背後に扇形）→ 1枚が前へ出て金の縁が灯り、ほかは消える →
     * 光が下から満ちる → 溜め（すべて止まる・無音・字幕も消える）→ めくる（表が初めて見える）。usedMs = すでに使った時間。残りが少なければ間隔を詰め、ほぼ無ければ結果のカードだけ見せる
     */
    async function playCss(ctx, usedMs) {
        const { stageEl, result, audio, effects: E, fx, signal } = ctx;
        const remain = Math.max(0, DURATION - usedMs);
        const instant = remain < 800;
        const k = Math.min(1, Math.max(0.35, remain / CSS_PLAN[CSS_PLAN.length - 1]));
        // どの時刻も remain を越えさせない（k の下限で段取りが残りより長くなるのを防ぐ）
        const at = CSS_PLAN.map((v) => Math.max(0, Math.min(v * k, remain - 40)));
        const tl = E.timeline(signal);

        const wrap = E.el('div', 'tr-wrap');
        const card = E.el('div', 'tr-card');
        const mkBack = (cls) => { const b = E.el('div', cls); b.innerHTML = BACK_SVG; return b; }; // 固定SVGを入れる箇所はここ1つだけ（結果の文字は入れない）
        const back = mkBack('tr-face tr-back');
        const front = E.el('div', 'tr-face tr-front');
        front.setAttribute('aria-hidden', 'true'); // 表（結果）はめくるまで読み上げにも出さない（ネタバレ防止）
        const name = E.el('div', 'tr-f-name', result.title);
        front.append(
            E.el('div', 'tr-f-badge', result.badge),
            name,
            E.el('div', 'tr-f-rule'),
            E.el('div', 'tr-f-sub', result.subtitle)
        );
        card.append(back, front);
        const caption = E.el('p', 'tr-caption', CAP.shuffle);
        wrap.append(card, caption);
        // 飾りの4枚（裏面だけ。カードの背後に扇形。結果の文字は持たない）
        ['tr-d-l2', 'tr-d-l1', 'tr-d-r1', 'tr-d-r2'].forEach((c) => {
            const d = mkBack('tr-dcard ' + c);
            d.setAttribute('aria-hidden', 'true');
            wrap.appendChild(d);
        });
        wrap.style.setProperty('--tr-k', k.toFixed(3)); // 時間が足りないときは、動きの長さも同じ割合で縮める
        if (k < 0.8) wrap.classList.add('is-fast'); // 時間が足りないときは動きを速くする
        stageEl.appendChild(wrap);
        name.style.fontSize = E.fitSize(Array.from(result.title).length, card.clientWidth - 36, 28, 16) + 'px';
        const onPhase = phaseHandler(audio, caption, at[2]);
        const reveal = () => { front.setAttribute('aria-hidden', 'false'); card.classList.add('is-flip'); };

        if (instant) { // ほぼ時間が残っていない: 反転済みのカードをそのまま見せる
            wrap.classList.add('is-fast', 'is-in', 'is-pick');
            reveal();
            caption.classList.add('is-hide');
            audio.play('bellchord');
            await tl.at(remain);
            if (ctx.holdBegin) await holdCss(ctx, wrap, card);
            return;
        }

        fx.ambient({
            kind: 'dot', rate: 8, from: 'anywhere', colors: GOLD, size: [1.5, 4.5],
            life: [1.6, 3.2], speed: [3, 16], drag: 0.2, fadeIn: 0.5
        });
        onPhase('shuffle', true);

        await tl.at(at[0]);
        wrap.classList.add('is-in', 'is-shuffle'); // 5枚が現れ、ゆっくり左右に流れる

        await tl.at(at[1]); // 選ぶ: 真ん中の1枚が前へ出て金の縁が灯り、ほかは闇へ沈む
        wrap.classList.remove('is-shuffle');
        wrap.classList.add('is-pick');
        card.classList.add('is-edge');
        onPhase('pick', true);

        await tl.at(at[2]); // 満ちる: 光が下から上へ満ち、小さく震えが強まる。金粉が増える
        card.classList.add('is-glow', 'is-gather');
        fx.ambient({
            kind: 'dot', rate: 22, from: 'anywhere', colors: GOLD, size: [1.5, 4],
            life: [1.2, 2.2], speed: [10, 40], drag: 0.6, fadeIn: 0.3
        });
        onPhase('gather', true);

        await tl.at(at[3]); // 溜め: すべて止める（新しい粒も出さない・音も出さない・字幕も消す）
        wrap.classList.add('is-hush');
        fx.ambient(null);
        onPhase('hush', true);

        await tl.at(at[4]); // めくる: ここで初めて表が見える
        wrap.classList.remove('is-hush');
        reveal();
        onPhase('flip', true);
        fx.burst('dot', 0.5, 0.48, 14, { speed: [30, 150], colors: GOLD, size: [2, 5], life: [1, 1.9] });
        fx.burst('star', 0.5, 0.48, 6, { speed: [40, 180], colors: GOLD, size: [3, 6], life: [0.9, 1.6], drag: 0.8 });

        await tl.at(at[5]); // 余韻
        card.classList.remove('is-gather');
        fx.burst('dot', 0.5, 0.48, 10, { speed: [20, 110], colors: GOLD, size: [2, 4.5], life: [1.2, 2] });

        await tl.at(at[6]);
        onPhase('shimmer', true);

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
