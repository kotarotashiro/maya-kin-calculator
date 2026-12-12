/**
 * Stage Edition: 結果ページを「演出の続き」にする（見せ方だけ。結果の文字・内容は変えない）。
 *  1. つなぎ     : 演出の主役（メダリオン・カード・メダル）を、結果ページの一番上のヒーローとして連れてくる（stage-result-hero.js）。
 *  2. 順に現れる : バッジ → 名前 → 音 → ひとこと → メッセージ → キーワード → 印 を、0.08〜0.1 秒ずつずらして浮かび上がらせる。
 *                  名前の上を光が1回なでる。詳細の表・ボタンは、スクロールで見えたときに現れる（IntersectionObserver。無ければ最初から全部見える）。
 *  3. 背景       : カードの後ろでテーマの空気がゆっくり動く（stage-result-ambient.js）。
 *  - 動かすのは opacity / transform だけ。文字は最初から DOM にある（読み上げ・検索・コピーは今まどおり）。
 *  - 動きを減らす設定（prefers-reduced-motion）では、動かさず今と同じ即時表示（ヒーローは定位置に静止）。
 *  - スキップ（Escape・スキップボタン）で来たときは短め（ヒーローは飛ばず、定位置からふわっと）。
 *  - controller からは prepare()（待機に入った時。主役の画像とフォントの先読み）・capture()（演出画面が見えている間に主役の位置を測る）・enter()・leave() だけ呼ぶ。leave() は何度呼んでもよく、
 *    rAF・タイマー・observer・リスナー・canvas・追加した DOM・追加したクラスを全部手放す。何度くり返しても増えない。
 * 読み込み時に DOM を触らない。
 */
(function (root) {
    'use strict';

    const SOUNDS = { chrono: 'rfxChrono', tarot: 'rfxTarot', pop: 'rfxPop' }; // stage-sounds.js の末尾の区画
    const SOUND_AT = { full: 520, short: 120, still: 150 };                   // ヒーローが収まるころ（ms）
    const NOTIFY_AGAIN_MS = 1900;                                              // 動きが終わってから、親へ高さをもう一度伝える
    const SHINE_CLEAR_MS = 2400;                                               // 名前の光が終わったら、光に使う属性を外す
    const LATE_SAFETY_MS = 3500;                                               // IntersectionObserver が一度も知らせない下のほうは、このころ全部見せる（透明のまま残さない）
    const QUIET_MS = 28000;                                                    // 結果ページに長くいたら、回る輪を止める（背景の粒もこのころ静かに消える）

    let origin = null; // capture() の結果（演出の最後の主役のいた位置）
    let cur = null;    // いま動いている演出

    const $ = (id) => root.document.getElementById(id);
    const num = (v, d) => (Number.isFinite(v) ? v : d);
    const reduced = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function notify() {
        const E = root.StageEmbedUI;
        if (E && typeof E.notifyHeight === 'function') { try { E.notifyHeight(); } catch (e) { /* noop */ } }
    }

    /** 演出画面がまだ見えている間に呼ぶ（結果画面に切り替えると測れない）。測れなければ画面の中央から入る */
    function capture() {
        origin = null;
        try {
            const doc = root.document, pa = $('play-area');
            if (!pa) return;
            const r = pa.getBoundingClientRect();
            const vw = num(root.innerWidth, doc.documentElement.clientWidth), vh = num(root.innerHeight, doc.documentElement.clientHeight);
            if (!r || !(r.width > 0) || !(r.height > 0)) { origin = { vw, vh }; return; }
            // play-area の高さは 画面の 72%（埋め込みでは 440px 固定）。主役の大きさは、この演出エリアから逆算した高さを基準にする
            origin = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, vw, vh, refH: Math.min(vh, r.height / 0.72) };
        } catch (e) { origin = null; }
    }

    // ---- 2. 順に現れる ----
    function setupReveal(st, mode, result) {
        const first = [];
        const push = (el) => { if (el && !el.hidden) first.push(el); };
        const badge = $('rc-badge');
        push(badge && badge.parentNode);
        ['rc-title', 'rc-subtitle', 'rc-lead', 'rc-message'].forEach((id) => push($(id)));
        const kw = $('rc-keywords');
        if (kw && !kw.hidden) Array.from(kw.children).forEach(push);
        push($('rc-tags'));

        const full = mode === 'full';
        const base = full ? 0.28 : 0.05, span = full ? 0.8 : 0.4, maxStep = full ? 0.1 : 0.06; // 全体で 1.5 秒以内（最後の開始 base+span ＋ 動き 0.42 秒）。11 個なら 0.08 秒ずつ
        const step = first.length > 1 ? Math.min(maxStep, span / (first.length - 1)) : 0;
        first.forEach((el, i) => {
            el.style.setProperty('--rfx-d', (base + step * i).toFixed(3) + 's');
            el.classList.add('rfx-rise');
        });
        st.undo.push(() => first.forEach((el) => { el.classList.remove('rfx-rise'); el.style.setProperty('--rfx-d', ''); }));
        st.steps = first.length;
        st.stepGap = step;

        // 名前の上を光が1回なでる（CSS の ::after が属性の文字を同じ位置に重ねて、光の帯だけを走らせる）
        const title = $('rc-title');
        if (title && result && typeof result.title === 'string') {
            title.setAttribute('data-rfx-text', result.title);
            st.undo.push(() => title.removeAttribute('data-rfx-text'));
            st.later(() => title.removeAttribute('data-rfx-text'), (base + step) * 1000 + SHINE_CLEAR_MS);
        }

        // 下のほう: スクロールで見えたときに現れる。IntersectionObserver が無い環境では何もしない（最初から全部見える）
        const late = [];
        const addLate = (el) => { if (el && !el.hidden) late.push(el); };
        addLate($('rc-details')); addLate($('rc-brand')); addLate($('cta-box'));
        const share = $('btn-share');
        addLate(share && share.parentNode); // .result-actions（ボタンは画面内にあれば最初から押せる。透明にするのは動きだけ）
        const IO = root.IntersectionObserver;
        if (late.length && typeof IO === 'function') {
            let io = null;
            const seen = new Set(); // observer が一度でも知らせた要素（動いている observer は、observe した全部に最初に1回は知らせる）
            try {
                io = new IO((es) => es.forEach((e) => {
                    seen.add(e.target);
                    if (e.isIntersecting) { e.target.classList.add('rfx-in'); io.unobserve(e.target); }
                }), { rootMargin: '0px 0px 14% 0px', threshold: 0.01 }); // 画面の下端より少し手前で始める（見えたときにはもう出ている）
            } catch (e) { io = null; }
            if (io) {
                late.forEach((el) => { el.classList.add('rfx-late'); io.observe(el); });
                // 保険: observer が何も知らせないまま残っている要素は、透明のまま押せる状態にしない
                st.later(() => late.forEach((el) => { if (!seen.has(el)) el.classList.add('rfx-in'); }), LATE_SAFETY_MS);
                const screen = $('screen-result');
                const onFocus = (e) => { // キーボードで先にフォーカスが来たら、すぐ見せる
                    for (let n = e && e.target; n && n !== screen; n = n.parentNode) {
                        if (n.classList && n.classList.contains('rfx-late')) { n.classList.add('rfx-in'); return; }
                    }
                };
                if (screen) screen.addEventListener('focusin', onFocus);
                st.undo.push(() => {
                    io.disconnect();
                    if (screen) screen.removeEventListener('focusin', onFocus);
                    late.forEach((el) => { el.classList.remove('rfx-late'); el.classList.remove('rfx-in'); });
                });
                st.lateCount = late.length;
            }
        }
    }

    // ---- 1. つなぎ（ヒーロー）----
    function setupHero(st, kind, mode, result) {
        const H = root.StageResultHero;
        if (!H || !H.supports(kind)) return;
        const card = $('result-card'), screen = $('screen-result');
        let hero = null;
        try { hero = H.create({ kind, result, mode, origin }); } catch (e) { hero = null; }
        if (!hero) return;
        screen.insertBefore(hero.el, card);
        st.hero = hero;
        st.undo.push(() => hero.destroy());
        hero.start().then(() => { if (cur === st) notify(); }); // 描けなければ el が外れて高さが変わる。描けたあとも伝え直す

        const onResize = () => { if (cur === st) hero.resize(); };
        root.addEventListener('resize', onResize);
        st.undo.push(() => root.removeEventListener('resize', onResize));
        if (mode === 'still') return;

        // ポインター・指で、ほんの少し傾く（待機のときと同じ考え。控えめ）
        const doc = root.document, raf = root.requestAnimationFrame ? root.requestAnimationFrame.bind(root) : null, caf = root.cancelAnimationFrame ? root.cancelAnimationFrame.bind(root) : null;
        let pending = null, rafId = 0;
        const apply = () => { rafId = 0; if (cur === st && pending) hero.setTilt(pending.x, pending.y); };
        const onMove = (e) => {
            if (!e || !Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
            pending = { x: (e.clientX / (num(root.innerWidth, 390) || 1) - 0.5) * 2, y: (e.clientY / (num(root.innerHeight, 844) || 1) - 0.5) * 2 };
            if (!rafId) { if (raf) rafId = raf(apply); else apply(); }
        };
        const onUp = (e) => { if (e && e.pointerType === 'touch') { pending = { x: 0, y: 0 }; if (!rafId) { if (raf) rafId = raf(apply); else apply(); } } }; // 指を離した・スクロールが始まった（pointercancel）ら、傾きを戻す
        doc.addEventListener('pointermove', onMove);
        doc.addEventListener('pointerup', onUp);
        doc.addEventListener('pointercancel', onUp);
        st.undo.push(() => {
            doc.removeEventListener('pointermove', onMove);
            doc.removeEventListener('pointerup', onUp);
            doc.removeEventListener('pointercancel', onUp);
            if (rafId && caf) caf(rafId);
            rafId = 0;
        });
    }

    // ---- 3. 背景 ----
    function setupAmbient(st, kind) {
        const A = root.StageResultAmbient;
        if (!A || !A.supports(kind)) return;
        let amb = null;
        try { amb = A.create({ kind, embed: root.document.body.dataset.embed === '1' }); } catch (e) { amb = null; }
        if (!amb) return;
        root.document.body.appendChild(amb.el);
        st.amb = amb;
        st.undo.push(() => amb.destroy());
        amb.start();
    }

    /**
     * 結果ページに入ったとき（renderResult → setScreen('result') → fitTitle のあと）に呼ぶ。
     * o = { result, themeId, skipped?: bool }。戻り値は始めたかどうか。どこかが失敗しても、結果の表示は今までどおり（部品ごとに握りつぶして続ける）。
     */
    function enter(o) {
        teardown(); // 先読みはここでは捨てない（このあと create が使う）
        const doc = root.document;
        if (!o || !o.result || !doc || !doc.body || !$('result-card') || !$('screen-result')) { origin = null; discardPrepared(); return false; }
        const mode = reduced() ? 'still' : (o.skipped ? 'short' : 'full');
        const kind = o.themeId;
        const st = { mode, undo: [], timers: [], hero: null, amb: null, steps: 0, stepGap: 0, lateCount: 0 };
        st.later = (fn, ms) => {
            const id = setTimeout(() => { st.timers = st.timers.filter((x) => x !== id); fn(); }, ms);
            st.timers.push(id);
        };
        cur = st;
        const body = doc.body;
        body.dataset.rfx = mode === 'still' ? 'still' : 'on';
        body.dataset.rfxMode = mode;
        st.undo.push(() => { delete body.dataset.rfx; delete body.dataset.rfxMode; });

        const parts = [
            () => setupHero(st, kind, mode, o.result),
            () => { if (mode !== 'still') setupReveal(st, mode, o.result); },
            () => { if (mode !== 'still') setupAmbient(st, kind); },
            () => { // 着いた瞬間の小さな余韻の音（音なし設定・まだ解錠前なら StageAudio.play が何もしない）
                const name = SOUNDS[kind], A = root.StageAudio;
                if (name && A && typeof A.play === 'function') st.later(() => { if (cur === st) A.play(name); }, SOUND_AT[mode]);
            }
        ];
        if (mode !== 'still') { // 長くいたら、回る輪を止める（CSS: body[data-rfx-quiet]）
            st.later(() => { body.dataset.rfxQuiet = '1'; }, QUIET_MS);
            st.undo.push(() => { delete body.dataset.rfxQuiet; });
        }
        parts.forEach((fn) => { try { fn(); } catch (err) { console.warn('[stage] result fx part failed', err); } });
        origin = null;
        discardPrepared(); // 使われなかった先読み（違う結果・テーマ・描けなかった）は捨てる
        notify();
        st.later(notify, NOTIFY_AGAIN_MS); // 動いたあとの高さをもう一度
        return true;
    }

    /** 先読みを捨てる（stage-result-hero.js の prepare で用意したもの） */
    function discardPrepared() {
        const H = root.StageResultHero;
        if (H && typeof H.discard === 'function') { try { H.discard(); } catch (e) { /* noop */ } }
    }

    /** 待機に入った時（まだ演出画面）に呼ぶ。o = { result, themeId }。主役の画像のデコードとフォントを済ませておく（待たない）。戻り値は始めたかどうか。失敗しても今までどおり */
    function prepare(o) {
        const H = root.StageResultHero;
        if (!o || !o.result || !H || typeof H.prepare !== 'function') return false;
        try { return H.prepare({ kind: o.themeId, result: o.result }) === true; } catch (e) { return false; }
    }

    /** 結果ページを離れるとき（入力へ戻る・次の再生の始まり）に呼ぶ。何も動いていなければ何もしない。先読みが残っていれば捨てる */
    function leave() {
        discardPrepared();
        return teardown();
    }

    function teardown() {
        const st = cur;
        cur = null;
        if (!st) return false;
        st.timers.forEach((id) => clearTimeout(id));
        st.timers = [];
        for (let i = st.undo.length - 1; i >= 0; i--) { try { st.undo[i](); } catch (e) { /* 後始末の失敗で止めない */ } }
        st.undo = [];
        return true;
    }

    root.StageResultFx = {
        capture, enter, leave, prepare,
        isActive() { return !!cur; },
        /** 試験・確認用: 今の状態の要約 */
        state() { return cur ? { mode: cur.mode, hero: !!cur.hero, ambient: !!cur.amb, steps: cur.steps, stepGap: cur.stepGap, late: cur.lateCount, timers: cur.timers.length } : null; }
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
