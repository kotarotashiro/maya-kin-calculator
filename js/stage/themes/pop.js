/**
 * テーマ: ポップガチャ（子ども・ファミリー向け）
 * 約7秒の3幕。第1幕: ハンドルを回し（ガリ、ガリ、ガチャン）、暗い中で奥の玉が転がる → あなたの玉が落ちて3回弾む →
 * 第2幕: 3段の揺れ（ガタ…、ガタ…、ガタガタガタッ。合わせ目の光が強くなる）→ フェイント（ぴたっと止まる。無音）→ 溜め（コトッ、ぐっとふくらむ）→
 * 第3幕: ポンッ！と開いてメダルが飛び出す（表の結果が初めて見えるのは、ここから）→ 余韻 → 待機。おもちゃ屋の楽しさ・間（ま）の笑い。
 * 指揮役: WebGL が使えれば pop-3d.js（Three.js）で流し、使えない・途中で失敗したときは
 * 従来の CSS 演出（playCss。同じ流れの簡易版）に、残り時間へ収めて切り替える。登録時に DOM・THREE は触らない（play の中でだけ触る）。
 * 待機: 自動演出（7秒）が終わっても結果へ進まず、「タップして結果をみる」で待つ（3D 版・CSS 版とも。tarot-3d-hold.js を使い回す）。
 * controller が ctx.holdBegin を渡したときだけ（低モーション設定のときは渡されない＝従来どおり自動で進む）。
 */
(function (root) {
    'use strict';

    const DURATION = 7000; // ms（3D 版の総時間。CSS 版もこの枠に収める）
    // 3D 版（pop-3d-motion.js の T）と同じ名前・同じ時刻（秒）。CSS 版はこれを ms にして縮めて使う（テストで一致を確かめる）
    const STAGES = [['crank', 0], ['crank2', 0.35], ['gachan', 0.7], ['drop', 1.0], ['land', 1.38], ['bounce2', 1.7], ['bounce3', 1.88], ['shake', 2.0], ['shake2', 2.7], ['shake3', 3.3], ['feint', 4.0], ['tilt', 4.5], ['swell', 4.7], ['open', 4.95], ['prize', 5.1], ['linger', 5.7], ['shimmer', 6.25]];
    const CSS_START = 30; // ms。CSS 版の最初の音（crank）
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

    /**
     * フェーズごとの音と字幕（3D 版・CSS 版で共通）。フレームが飛んで phase をまとめて越えたときは、字幕は全部反映し、音は最新の phase だけ鳴らす（二重に鳴らさない）。
     * ただし見せ場の音（ガチャン・開封のポン・ファンファーレ）は、最新でなくても必ず鳴らす。フェイント（4.0〜4.5 秒）は無音
     */
    function phaseHandler(audio, caption) {
        return (name, latest) => {
            const sound = latest !== false;
            if (name === 'crank') { if (sound) audio.play('crank', { step: 1 }); }
            else if (name === 'crank2') { if (sound) audio.play('crank', { step: 2 }); }
            else if (name === 'gachan') audio.play('gachan');
            else if (name === 'land') { if (sound) audio.play('pon'); }
            else if (name === 'bounce2') { if (sound) audio.play('pon', { vol: 0.5 }); }
            else if (name === 'bounce3') { if (sound) audio.play('pon', { vol: 0.28 }); }
            else if (name === 'shake') { if (sound) { audio.play('shake', { count: 3 }); audio.play('picopico', { base: 523.25 }); } }
            else if (name === 'shake2') { caption.textContent = 'なにが出るかな？'; if (sound) { audio.play('shake', { count: 4 }); audio.play('picopico', { base: 659.25 }); } }
            else if (name === 'shake3') { if (sound) { audio.play('shake', { count: 8 }); audio.play('picopico', { base: 783.99 }); } }
            else if (name === 'feint') caption.textContent = '…あれ？'; // 音は鳴らさない（間の笑い）
            else if (name === 'tilt') { if (sound) audio.play('koto'); }
            else if (name === 'swell') { if (sound) audio.play('swell'); }
            else if (name === 'open') { caption.textContent = 'ポンッ！'; audio.play('pon'); }
            else if (name === 'prize') audio.play('fanfare');
            else if (name === 'linger') caption.textContent = 'ゲットしたよ！';
            else if (name === 'shimmer') caption.classList.add('is-hide');
        };
    }

    /** 3D 版。フェーズごとに音と字幕を合わせる。失敗したら reject（呼び出し側が CSS 版へ切り替える） */
    async function play3d(ctx, T3D, hold) {
        const { stageEl, audio, effects: E, signal } = ctx;
        const caption = E.el('p', 'pp3d-caption', 'ガチャガチャ…');
        stageEl.appendChild(caption);
        try {
            await T3D.play({ stageEl, result: ctx.result, signal, audio, fx: ctx.fx, onPhase: phaseHandler(audio, caption), onHold: hold });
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

    const mixCss = (a, b, k) => { // '#rrggbb' を k だけ b へ寄せる
        const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16);
        return '#' + [16, 8, 0].map((sh) => Math.round(((p >> sh) & 255) * (1 - k) + ((q >> sh) & 255) * k).toString(16).padStart(2, '0')).join('');
    };

    /**
     * CSS 演出（3D が使えないとき）。同じ流れの簡易版: 落ちる（3回弾む）→ 3段の揺れ（合わせ目の光が強くなる）→ 止まる（…あれ？）→ コトッ → ふくらむ → 開く。
     * 奥の玉と暗い膜は省く。景品（結果）は開封まで aria-hidden・opacity 0 で、開いた瞬間に初めて出す。
     * usedMs = すでに使った時間。残りが少なければ間隔を詰め、ほぼ無ければ景品だけ見せる
     */
    async function playCss(ctx, usedMs) {
        const { stageEl, result, audio, effects: E, fx, signal } = ctx;
        const remain = Math.max(0, DURATION - usedMs);
        const instant = remain < 800;
        const k = Math.min(1, Math.max(0.35, remain / DURATION));
        const at = STAGES.map((s) => Math.max(0, Math.min(s[1] * 1000 * k, remain - 40)));
        at[0] = Math.max(0, Math.min(CSS_START, remain - 40));
        const tl = E.timeline(signal);

        const wrap = E.el('div', 'pp-wrap');
        const capHex = candy(result.accent);
        wrap.style.setProperty('--cap', capHex);
        wrap.style.setProperty('--light', mixCss(/^#[0-9a-f]{6}$/i.test(capHex) ? capHex : '#ff8fc0', '#fff0b8', 0.55)); // 合わせ目の光は玉の色を暖かい白へ寄せた色
        wrap.style.setProperty('--pp-k', k.toFixed(3)); // 時間を縮めたときは、動きも同じ割合で速くする
        const cap = E.el('div', 'pp-capsule');
        const body = E.el('div', 'pp-body');
        body.append(E.el('div', 'pp-half pp-top'), E.el('div', 'pp-half pp-bot'), E.el('div', 'pp-leak'));
        cap.append(body);
        const prize = E.el('div', 'pp-prize');
        prize.setAttribute('aria-hidden', 'true'); // 開封までは読み上げにも出さない（ネタバレ防止）
        const name = E.el('div', 'pp-p-name', result.title);
        prize.append(E.el('div', 'pp-p-badge', result.badge), name, E.el('div', 'pp-p-sub', result.subtitle));
        const caption = E.el('p', 'pp-caption', 'ガチャガチャ…');
        wrap.append(cap, prize, caption);
        stageEl.appendChild(wrap);
        // 見出しは1行に収める（長い名前は小さく）
        name.style.fontSize = E.fitSize(Array.from(result.title).length, prize.clientWidth - 40, 52, 24) + 'px';
        const reveal = () => { if (typeof prize.removeAttribute === 'function') prize.removeAttribute('aria-hidden'); };

        if (instant) { // ほぼ時間が残っていない: 景品を出した状態をそのまま見せる
            wrap.classList.add('is-open', 'is-prize', 'is-fast');
            reveal();
            caption.classList.add('is-hide');
            audio.play('fanfare');
            await tl.at(remain);
            if (ctx.holdBegin) await holdCss(ctx, wrap);
            return;
        }

        const H = phaseHandler(audio, caption);
        const cls = wrap.classList;
        const PARTS = { // 段ごとの見た目（クラス）。揺れは段ごとに入れ替える
            drop: () => cls.add('is-drop'),
            shake: () => cls.add('is-shake1'),
            shake2: () => { cls.remove('is-shake1'); cls.add('is-shake2'); },
            shake3: () => { cls.remove('is-shake2'); cls.add('is-shake3'); },
            feint: () => { cls.remove('is-shake3'); cls.add('is-feint'); }, // ぴたっと止まる。光も小さくなる
            tilt: () => cls.add('is-tilt'),
            swell: () => cls.add('is-swell'),
            open: () => {
                cls.remove('is-swell', 'is-tilt', 'is-feint'); cls.add('is-open');
                reveal();
                fx.burst('star', 0.5, 0.45, 26, { speed: [90, 340], colors: CONFETTI, size: [4, 9], life: [0.9, 1.6], gravity: 220, drag: 0.8 });
                fx.burst('confetti', 0.5, 0.45, 34, { speed: [80, 300], colors: CONFETTI, size: [3, 6], life: [1.2, 2], gravity: 260, drag: 0.9 });
            },
            prize: () => cls.add('is-prize'),
            linger: () => fx.burst('star', 0.5, 0.4, 18, { speed: [60, 240], colors: CONFETTI, size: [3, 8], life: [1, 1.7], gravity: 200, drag: 0.8 })
        };
        for (let i = 0; i < STAGES.length; i++) {
            await tl.at(at[i]);
            const nm = STAGES[i][0];
            if (PARTS[nm]) PARTS[nm]();
            H(nm, true);
        }

        await tl.at(remain);
        if (ctx.holdBegin) {
            caption.classList.add('is-hide');
            await holdCss(ctx, wrap);
        }
    }

    root.StagePopFallback = { playCss, DURATION, STAGES }; // テスト用: CSS 版を直接動かせるように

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
