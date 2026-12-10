/**
 * テーマ: 星巡りの刻（主役テーマ。天体観測・アンティーク天球儀 × 時の巻き戻し）
 * 星空が過去へ巻き戻り、3重の真鍮リングが正面で重なる瞬間に、真鍮のメダリオンが浮かんで結果（KIN・紋章・音）が初めて現れる。
 * 指揮役: WebGL が使えれば chrono-3d.js（Three.js）で流し、使えない・途中で失敗したときは
 * 従来の CSS 演出（playCss）に、残り時間へ収めて切り替える。登録時に DOM・THREE は触らない（play の中でだけ触る）。
 * 年号カウンター（.ch3d-clock）: ctx.input（生年月日）があれば「今日の日付 → 生年月日」へ加速しながら巻き戻り、3.0 秒でぴたりと止まる。
 * 無いときは年だけ巻き戻して KIN 番号。3.0 秒より前に結果（KIN・紋章・音）は一切出さない。
 * 待機: 自動演出（4.5秒）が終わっても結果へ進まず、「タップして鑑定結果を見る」で待つ（3D 版・CSS 版とも。tarot-3d-hold.js を使い回す）。
 * controller が ctx.holdBegin を渡したときだけ（低モーション設定のときは渡されない＝従来どおり自動で進む）。
 */
(function (root) {
    'use strict';

    const DURATION = 4500; // ms（3D 版の総時間。CSS 版もこの枠に収める）
    const T_ALIGN = 3.0;   // 秒。リングが重なり、年号がぴたりと止まり、メダリオンが出る
    const CSS_PLAN = [30, 1800, 3000, 3600]; // CSS 版の段取り（開始・収束・重なり・余韻）
    const HOLD_LABEL = 'タップして鑑定結果を見る', HOLD_CLASS = 'ch-hold-btn';
    const CAP = { rewind: '時をさかのぼっています', converge: '生まれた日の星へ、近づいています', align: '星が、重なります' };

    // ---- 年号カウンター（3D 版・CSS 版で共通。純粋な計算だけ） ----
    const pad2 = (n) => (n < 10 ? '0' : '') + n;
    const fmtDate = (y, m, d) => y + ' . ' + pad2(m) + ' . ' + pad2(d);
    const dayNum = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000;
    function fromDayNum(n) { const dt = new Date(Math.round(n) * 86400000); return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()]; }
    const lerp = (a, b, k) => a + (b - a) * k;
    /** 3D の動きと同じ時間の進み方（chrono-3d-parts.js）。無ければなめらかな代わり */
    function warp(u) {
        const P = root.StageChronoParts;
        if (P && typeof P.warpAt === 'function') return P.warpAt(u);
        const k = Math.min(1, Math.max(0, u));
        return k * k * (3 - 2 * k);
    }
    /** ctx.input（年・月・日。文字列でも可）→ { y, m, d }。数にならない・範囲外なら null（カウンターは代わりの表示にする） */
    function normInput(inp) {
        if (!inp || typeof inp !== 'object') return null;
        const y = Number(inp.year), m = Number(inp.month), d = Number(inp.day);
        if (![y, m, d].every(Number.isInteger)) return null;
        if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return null;
        return { y, m, d };
    }
    /** 今日（ctx.now = Date か ミリ秒。無ければ今）。端末の日付 */
    function todayOf(now) {
        let dt;
        if (now && typeof now.getFullYear === 'function') dt = now;
        else if (Number.isFinite(now)) dt = new Date(now);
        else dt = new Date();
        return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() };
    }
    /** カウンターの材料: { today, birth|null, badge } */
    function clockInfo(ctx) {
        return { today: todayOf(ctx.now), birth: normInput(ctx.input), badge: String(ctx.result && ctx.result.badge || '') };
    }
    /** 演出の t 秒目のカウンターの文字。3.0 秒以降は必ず入力どおり（入力が無ければ KIN 番号） */
    function clockAt(t, info) {
        const b = info.birth;
        if (t >= T_ALIGN) return b ? fmtDate(b.y, b.m, b.d) : info.badge;
        const g = warp(Math.max(0, t) / T_ALIGN);
        if (b) { const n = fromDayNum(lerp(dayNum(info.today.y, info.today.m, info.today.d), dayNum(b.y, b.m, b.d), g)); return fmtDate(n[0], n[1], n[2]); }
        return String(Math.round(lerp(info.today.y, info.today.y - 40, g)));
    }

    /** 画面の演出エリアに出す飾り（字幕・年号）。どちらも固定の文言か日付だけ（textContent） */
    function makeOverlay(ctx) {
        const { stageEl, effects: E } = ctx;
        const caption = E.el('p', 'ch3d-caption', CAP.rewind);
        const clock = E.el('p', 'ch3d-clock', '');
        clock.setAttribute('aria-hidden', 'true'); // 日付がパラパラ変わるのを読み上げさせない
        stageEl.appendChild(caption); stageEl.appendChild(clock);
        const info = clockInfo(ctx);
        let last = null;
        const show = (t) => { const s = clockAt(t, info); if (s !== last) { last = s; clock.textContent = s; } };
        show(0);
        const remove = () => { [caption, clock].forEach((x) => { if (x.parentNode) x.parentNode.removeChild(x); }); };
        return { caption, clock, show, remove };
    }

    // フレームが飛んで phase をまとめて越えたときは、字幕・見た目は全部反映し、音は最新の phase だけ鳴らす（二重に鳴らさない）
    function phaseHandler(ctx, ov) {
        const { audio } = ctx;
        return (name, latest) => {
            const sound = latest !== false;
            if (name === 'rewind') { if (sound) { audio.play('chime'); audio.play('rewind'); } }
            else if (name === 'converge') { ov.caption.textContent = CAP.converge; if (sound) audio.play('bell', { freq: 523.25 }); }
            else if (name === 'align') { ov.caption.textContent = CAP.align; ov.show(T_ALIGN); ov.clock.classList.add('is-glow'); if (sound) { audio.play('unison'); audio.play('sparkle', { count: 5 }); } }
            else if (name === 'shimmer') { ov.caption.classList.add('is-hide'); ov.clock.classList.add('is-hide'); if (sound) audio.play('sparkle', { count: 3 }); }
        };
    }

    /** 3D 版。失敗したら reject（呼び出し側が CSS 版へ切り替える） */
    async function play3d(ctx, T3D, hold) {
        const { stageEl, result, audio, fx, signal } = ctx;
        const ov = makeOverlay(ctx);
        try {
            await T3D.play({ stageEl, result, signal, audio, fx, onPhase: phaseHandler(ctx, ov), onTime: ov.show, onHold: hold });
        } finally { ov.remove(); }
    }

    /** CSS 版の待機: メダリオンをふわふわ浮かせ、「タップして鑑定結果を見る」で結果へ（450msでフェードアウト） */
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

    /** 従来の CSS 演出。usedMs = すでに使った時間。残りが少なければ間隔を詰め、ほぼ無ければメダリオンだけ見せる */
    async function playCss(ctx, usedMs) {
        const { stageEl, result, audio, effects: E, signal } = ctx;
        const remain = Math.max(0, DURATION - usedMs);
        const instant = remain < 800;
        const k = Math.min(1, Math.max(0.35, remain / DURATION));
        const at = CSS_PLAN.map((v) => Math.max(0, Math.min(v * k, remain - 40)));
        const tl = E.timeline(signal);

        const wrap = E.el('div', 'ch-wrap');
        wrap.style.setProperty('--ch-dur', ((T_ALIGN * k).toFixed(2)) + 's');
        const rings = E.el('div', 'ch-rings');
        rings.append(E.el('div', 'ch-ring ch-r1'), E.el('div', 'ch-ring ch-r2'), E.el('div', 'ch-ring ch-r3'));
        const medal = E.el('div', 'ch-medal');
        medal.setAttribute('aria-hidden', 'true'); // 3.0 秒の出現までは読み上げにも出さない（ネタバレ防止）
        const name = E.el('div', 'ch-m-name', result.title);
        medal.append(E.el('div', 'ch-m-badge', result.badge), E.el('div', 'ch-m-rule'), name, E.el('div', 'ch-m-sub', result.subtitle));
        wrap.append(rings, medal);
        stageEl.appendChild(wrap);
        const ov = makeOverlay(ctx);
        // 名前は円の中に収める（7文字以上は2行、長い名前ほど小さく）
        const nChars = Array.from(result.title).length, nLines = nChars > 6 ? 2 : 1;
        name.style.fontSize = E.fitSize(Math.ceil(nChars / nLines), medal.clientWidth * 0.62, nLines === 2 ? 26 : 30, 14) + 'px';

        // カウンターは、いま何秒目か（演出の時計）に合わせて動かす。rAF が無い・止まっていても、3.0 秒の段で必ず最終の文字になる
        let raf = 0, alive = true;
        const t0 = performance.now();
        const loop = () => {
            raf = 0;
            if (!alive) return;
            ov.show(Math.min(T_ALIGN - 0.001, (performance.now() - t0) / 1000 / k));
            if (typeof root.requestAnimationFrame === 'function') raf = root.requestAnimationFrame(loop);
        };
        try {
            if (instant) { // ほぼ時間が残っていない: メダリオンを出した状態をそのまま見せる
                wrap.classList.add('is-start', 'is-reveal', 'is-fast'); medal.removeAttribute('aria-hidden');
                ov.show(T_ALIGN);
                ov.caption.classList.add('is-hide'); ov.clock.classList.add('is-hide');
                audio.play('unison');
                await tl.at(remain);
                if (ctx.holdBegin) await holdCss(ctx, wrap);
                return;
            }

            await tl.at(at[0]);
            wrap.classList.add('is-start');
            audio.play('chime'); audio.play('rewind');
            loop();

            await tl.at(at[1]);
            ov.caption.textContent = CAP.converge;
            audio.play('bell', { freq: 523.25 });

            await tl.at(at[2]);
            alive = false;
            wrap.classList.add('is-reveal'); medal.removeAttribute('aria-hidden');
            ov.caption.textContent = CAP.align;
            ov.show(T_ALIGN); ov.clock.classList.add('is-glow');
            audio.play('unison'); audio.play('sparkle', { count: 5 });

            await tl.at(at[3]);
            ov.caption.classList.add('is-hide'); ov.clock.classList.add('is-hide');
            audio.play('sparkle', { count: 3 });

            await tl.at(remain);
            if (ctx.holdBegin) await holdCss(ctx, wrap);
        } finally {
            alive = false;
            if (raf && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(raf);
            ov.remove();
        }
    }

    root.StageChronoFallback = { playCss, DURATION }; // テスト用: CSS 版を直接動かせるように
    root.StageChrono = { clockAt, clockInfo, normInput, fmtDate, DURATION, T_ALIGN }; // テスト用: 年号カウンターの計算

    root.StageThemes.register({
        id: 'chrono',
        label: '星巡りの刻',
        shortLabel: '星巡り',
        description: '星空が過去へ巻き戻り、生まれた瞬間の星が重なります。',
        themeColor: '#070a18',
        duration: DURATION,
        holdsForTap: true, // 自動演出のあと、タップで結果へ（controller が ctx.holdBegin を渡したときだけ）

        async play(ctx) {
            const T3D = root.StageChrono3D;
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
                    console.warn('[stage] chrono 3D failed; falling back to CSS', err);
                }
            }
            await playCss(ctx, performance.now() - t0);
        }
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
