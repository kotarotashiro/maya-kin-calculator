/**
 * テーマ: 星巡りの刻（主役テーマ。天体観測・アンティーク天球儀 × 時の巻き戻し）
 * 約7秒の3幕。第1幕 年（星空が過去へ巻き戻り、年号が生年月日で止まり、外輪がカチッと止まる）→ 第2幕 紋章（中輪の20の目印を光が走り、あなたの紋章で止まる）→
 * 第3幕 音（内輪の13の目盛りが灯り、あなたの音の数で止まる）→ 3本のリングが正面で重なり、カメラが寄る → 溜め（星空も光も音も止まる）→
 * 真鍮のメダリオンが浮かんで結果（KIN・紋章名・音）が初めて現れる（5.2 秒より前は一瞬も見えない。紋章の名前も音の名前も、メダリオンが出るまで出さない）。
 * 指揮役: WebGL が使えれば chrono-3d.js（Three.js）で流し、使えない・途中で失敗したときは
 * 従来の CSS 演出（playCss。同じ3幕の簡易版）に、残り時間へ収めて切り替える。登録時に DOM・THREE は触らない（play の中でだけ触る）。
 * 年号カウンター（.ch3d-clock）: ctx.input（生年月日）があれば「今日の日付 → 生年月日」へ加速しながら巻き戻り、2.0 秒でぴたりと止まる。
 * 無いときは年だけ巻き戻して、止まった年のまま（KIN 番号は出さない）。字幕は「あなた」が主語（生年月日が入力されていれば、日付も入る）。
 * 待機: 自動演出（7秒）が終わっても結果へ進まず、「タップして鑑定結果を見る」で待つ（3D 版・CSS 版とも。tarot-3d-hold.js を使い回す）。
 * controller が ctx.holdBegin を渡したときだけ（低モーション設定のときは渡されない＝従来どおり自動で進む）。
 */
(function (root) {
    'use strict';

    const DURATION = 7000; // ms（3D 版の総時間。CSS 版もこの枠に収める）
    const T_STOP = 2.0;    // 秒。年号がぴたりと止まる（外輪がカチッと止まる）
    // 3D 版と同じ名前・同じ時刻（秒）。CSS 版はこれを ms にして縮めて使う
    const STAGES = [['year', 0], ['crest', 2.0], ['tone', 3.4], ['align', 4.6], ['hush', 4.85], ['birth', 5.2], ['glow', 6.0]];
    const CSS_START = 30, CSS_LOCK = [2.0, 3.4, 4.6]; // CSS 版: 回り始める時刻（ms）、外輪・中輪・内輪が止まる時刻（秒）
    const HOLD_LABEL = 'タップして鑑定結果を見る', HOLD_CLASS = 'ch-hold-btn';
    const CAP = { crest: '20の紋章から、あなたの印を', tone: '13の音から、あなたの響きを' };
    const capYear = (b) => (b ? b.y + '年' + b.m + '月' + b.d + '日。あなたが生まれた夜へ' : 'あなたが生まれた夜へ');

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
    /** カウンターの材料: { today, birth|null }（badge は互換のために残す。表示には使わない） */
    function clockInfo(ctx) {
        const today = todayOf(ctx.now);
        let birth = normInput(ctx.input);
        if (birth && dayNum(birth.y, birth.m, birth.d) > dayNum(today.y, today.m, today.d)) birth = null; // 未来の日付は「巻き戻し」にならないので、年だけの表示にする
        return { today, birth, badge: String(ctx.result && ctx.result.badge || '') };
    }
    /** 演出の t 秒目のカウンターの文字。2.0 秒以降は必ず入力どおり（入力が無ければ、巻き戻した先の年のまま。KIN 番号は出さない） */
    function clockAt(t, info) {
        const b = info.birth;
        if (t >= T_STOP) return b ? fmtDate(b.y, b.m, b.d) : String(info.today.y - 40);
        const g = warp(Math.max(0, t) / T_STOP);
        if (b) { const n = fromDayNum(lerp(dayNum(info.today.y, info.today.m, info.today.d), dayNum(b.y, b.m, b.d), g)); return fmtDate(n[0], n[1], n[2]); }
        return String(Math.round(lerp(info.today.y, info.today.y - 40, g)));
    }

    /** 画面の演出エリアに出す飾り（字幕・年号）。どちらも固定の文言か日付だけ（textContent） */
    function makeOverlay(ctx) {
        const { stageEl, effects: E } = ctx;
        const info = clockInfo(ctx);
        const caption = E.el('p', 'ch3d-caption', capYear(info.birth));
        const clock = E.el('p', 'ch3d-clock', '');
        clock.setAttribute('aria-hidden', 'true'); // 日付がパラパラ変わるのを読み上げさせない
        stageEl.appendChild(caption); stageEl.appendChild(clock);
        let last = null;
        const show = (t) => { const s = clockAt(t, info); if (s !== last) { last = s; clock.textContent = s; } };
        show(0);
        const remove = () => { [caption, clock].forEach((x) => { if (x.parentNode) x.parentNode.removeChild(x); }); };
        return { caption, clock, show, remove };
    }

    /** あなたの紋章・音の番号（result.key から。KIN 番号でなければ null）。目印の部品（chrono-3d-marks.js）が無ければ null */
    function calcOf(result) {
        const MK = root.StageChronoMarks;
        if (!MK) return { crest: null, tone: null, MK: null };
        return { crest: MK.crestOf(result && result.key), tone: MK.toneOf(result && result.key), MK };
    }
    // フレームが飛んで phase をまとめて越えたときは、字幕・見た目は全部反映し、音は最新の phase だけ鳴らす（二重に鳴らさない）。
    // 音: 巻き戻しの刻み → 各幕の止まる瞬間に「カチッ」（3回）→ 溜めは無音 → 誕生で和音。字幕を消すのは溜め、年号を消すのは余韻
    function phaseHandler(ctx, ov) {
        const { audio, result } = ctx;
        const c = calcOf(result), MK = c.MK;
        return (name, latest) => {
            const sound = latest !== false;
            if (name === 'year') { if (sound) audio.play('rewind'); }
            else if (name === 'crest') {
                ov.caption.textContent = CAP.crest; ov.show(T_STOP); ov.clock.classList.add('is-glow');
                if (sound) { audio.play('click', { step: 1 }); if (MK) audio.play('spin', { times: MK.crossTimes(c.crest === null ? 0 : c.crest - 1).map((x) => x - 2.0) }); }
            } else if (name === 'tone') {
                ov.caption.textContent = CAP.tone;
                if (sound) { audio.play('click', { step: 2 }); if (MK) audio.play('count', { times: MK.tickTimes(c.tone === null ? MK.TONE_N : c.tone).map((x) => x - 3.4) }); }
            } else if (name === 'align') { audio.play('click', { step: 3 }); } // 溜め（無音）と同時に越えても、3回目のカチッは鳴らす
            else if (name === 'hush') { ov.caption.classList.add('is-hide'); }
            else if (name === 'birth') { audio.play('unison'); if (sound) audio.play('sparkle', { count: 4 }); } // 誕生の和音は、余韻と同時に越えても必ず鳴らす
            else if (name === 'glow') { ov.clock.classList.add('is-hide'); if (sound) audio.play('sparkle', { count: 2 }); }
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

    /**
     * 従来の CSS 演出（3D が使えないとき）。同じ3幕の簡易版: 3本のリングが回り、外輪 → 中輪 → 内輪の順に止まる（20の目印・13の目盛りは省く）→
     * 5.2 秒にメダリオンが浮かぶ。usedMs = すでに使った時間。残りが少なければ間隔を詰め、ほぼ無ければメダリオンだけ見せる
     */
    async function playCss(ctx, usedMs) {
        const { stageEl, result, audio, effects: E, signal } = ctx;
        const remain = Math.max(0, DURATION - usedMs);
        const instant = remain < 800;
        const k = Math.min(1, Math.max(0.35, remain / DURATION));
        const at = STAGES.map((s) => Math.max(0, Math.min(s[1] * 1000 * k, remain - 40)));
        at[0] = Math.max(0, Math.min(CSS_START, remain - 40));
        const tl = E.timeline(signal);

        const wrap = E.el('div', 'ch-wrap');
        CSS_LOCK.forEach((sec, i) => wrap.style.setProperty('--ch-d' + (i + 1), (sec * k).toFixed(2) + 's'));
        const rings = E.el('div', 'ch-rings');
        const rs = [E.el('div', 'ch-ring ch-r1'), E.el('div', 'ch-ring ch-r2'), E.el('div', 'ch-ring ch-r3')];
        rings.append(rs[0], rs[1], rs[2]);
        const medal = E.el('div', 'ch-medal');
        medal.setAttribute('aria-hidden', 'true'); // 5.2 秒の出現までは読み上げにも出さない（ネタバレ防止）
        const name = E.el('div', 'ch-m-name', result.title);
        medal.append(E.el('div', 'ch-m-badge', result.badge), E.el('div', 'ch-m-rule'), name, E.el('div', 'ch-m-sub', result.subtitle));
        wrap.append(rings, medal);
        stageEl.appendChild(wrap);
        const ov = makeOverlay(ctx);
        const H = phaseHandler(ctx, ov);
        // 名前は円の中に収める（7文字以上は2行、長い名前ほど小さく）
        const nChars = Array.from(result.title).length, nLines = nChars > 6 ? 2 : 1;
        name.style.fontSize = E.fitSize(Math.ceil(nChars / nLines), medal.clientWidth * 0.62, nLines === 2 ? 26 : 30, 14) + 'px';

        // カウンターは、いま何秒目か（演出の時計）に合わせて動かす。rAF が無い・止まっていても、2.0 秒の段で必ず最終の文字になる
        let raf = 0, alive = true;
        const t0 = performance.now();
        const loop = () => {
            raf = 0;
            if (!alive) return;
            ov.show(Math.min(T_STOP - 0.001, (performance.now() - t0) / 1000 / k));
            if (typeof root.requestAnimationFrame === 'function') raf = root.requestAnimationFrame(loop);
        };
        const click = (i) => { rs[i].classList.add('is-click'); };
        try {
            if (instant) { // ほぼ時間が残っていない: メダリオンを出した状態をそのまま見せる
                wrap.classList.add('is-start', 'is-reveal', 'is-fast'); medal.removeAttribute('aria-hidden');
                ov.show(T_STOP);
                ov.caption.classList.add('is-hide'); ov.clock.classList.add('is-hide');
                audio.play('unison');
                await tl.at(remain);
                if (ctx.holdBegin) await holdCss(ctx, wrap);
                return;
            }

            await tl.at(at[0]);
            wrap.classList.add('is-start');
            H('year', true);
            loop();

            await tl.at(at[1]); // 第1幕の終わり: 年号が止まり、外輪がカチッ
            alive = false; click(0);
            H('crest', true);

            await tl.at(at[2]); // 第2幕の終わり: 中輪がカチッ
            click(1);
            H('tone', true);

            await tl.at(at[3]); // 第3幕の終わり: 内輪がカチッ。3本が重なる
            click(2);
            H('align', true);

            await tl.at(at[4]); // 溜め: 字幕が消え、すべて静止（音も出さない）
            H('hush', true);

            await tl.at(at[5]); // 誕生
            wrap.classList.add('is-reveal'); medal.removeAttribute('aria-hidden');
            H('birth', true);

            await tl.at(at[6]); // 余韻: 年号が静かに消える
            H('glow', true);

            await tl.at(remain);
            if (ctx.holdBegin) await holdCss(ctx, wrap);
        } finally {
            alive = false;
            if (raf && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(raf);
            ov.remove();
        }
    }

    root.StageChronoFallback = { playCss, DURATION }; // テスト用: CSS 版を直接動かせるように
    root.StageChrono = { clockAt, clockInfo, normInput, fmtDate, calcOf, capYear, STAGES, DURATION, T_STOP }; // テスト用: 年号カウンターの計算・番号・字幕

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
