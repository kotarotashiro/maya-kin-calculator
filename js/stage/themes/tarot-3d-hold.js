/**
 * 星灯りタロット: 演出が終わったあとの「タップして鑑定結果を見る」待機（3D 版・CSS 版で共通）。
 * - 本物の <button>（表示したらフォーカスを移す）と、画面のどこかのタップ／クリック、Enter / Space で先へ進む。
 * - 右上のコントロール（音・スキップ）の上のクリックでは進まない。スキップ・Escape は signal の abort が受け持つ（controller）。
 * - 待機に入った直後の 300ms は入力を受けない（演出の最後の一押しで、うっかり進まないように）。
 * - iOS Safari・LINE 内ブラウザは、クリックできない要素へのタップで click が出ないことがある。そのため
 *   演出エリア（container。あれば #screen-play ごと）の pointerup でも受け、待機中だけ cursor:pointer（.tr-holding）を付ける。二重に来ても1回だけ進む。
 * - マウスで 10px 以上ドラッグして離したとき、修飾キー付き・長押しのリピート・変換中の Enter / Space では進まない。
 * - ポインターの位置は tilt（-1〜1）として渡す。カードを傾ける側が使う。
 * 読み込み時に DOM を触らない（create の中でだけ触る）。結果の文字は入れない（固定の文言だけ）。
 * ポップガチャも使い回す（create の label / btnClass で文言とクラスを変える。待機中の .tr-holding はテーマ側の CSS で見た目を付ける）。
 */
(function (root) {
    'use strict';

    const LABEL = 'タップして鑑定結果を見る';
    const GRACE_MS = 300;
    const LEAVE_MS = 220; // 抜けるときのフェードアウト（3D 版・CSS 版とも、ここを使う。結果ページの主役がすぐ見えるよう短く。CSS 版 .is-leave の transition も同じ長さ）
    const DRAG_PX = 10;
    const INTERACTIVE = /^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY)$/i;
    const clamp = (v) => Math.min(1, Math.max(-1, v));

    /**
     * opts = { container, signal, flow?, onTilt?(x, y), label?, btnClass? }
     * label / btnClass: ボタンの文言とクラス（ポップガチャなど、他のテーマが変えるための任意の指定。省略時はタロットのまま）
     * 戻り値 = { promise, tilt, button, advance(), dispose() }
     * promise は 'click' | 'key' | 'abort' で解決する（reject しない）。dispose() は何度呼んでもよい。
     */
    function create(opts) {
        const doc = root.document;
        const { container, signal, flow, onTilt } = opts;
        const label = (typeof opts.label === 'string' && opts.label) ? opts.label : LABEL;
        const btnClass = (typeof opts.btnClass === 'string' && opts.btnClass) ? opts.btnClass : 'tr-hold-btn';
        const bornAt = performance.now();
        const tilt = { x: 0, y: 0 };
        let resolveFn = () => {};
        const promise = new Promise((r) => { resolveFn = r; });
        let done = false, disposed = false, down = null, dragged = false;
        const screenEl = (container && typeof container.closest === 'function') ? container.closest('#screen-play') : null;
        const marked = [container, screenEl].filter(Boolean);
        const upEl = screenEl || container; // 演出エリアを含む画面（#screen-play）で受ける。無ければ container 自身
        marked.forEach((el) => { if (el.classList) el.classList.add('tr-holding'); }); // cursor:pointer（iOS がタップを click にするため）

        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = btnClass + (flow ? '' : ' is-abs');
        btn.textContent = label;
        container.appendChild(btn);
        try { btn.focus({ preventScroll: true }); } catch (e) { /* フォーカスできなくても進める */ }

        const grace = () => performance.now() - bornAt < GRACE_MS;
        function advance(how) {
            if (done || disposed) return false;
            done = true;
            btn.classList.add('is-leave');
            resolveFn(how || 'click');
            return true;
        }
        const inControls = (t) => !!(t && typeof t.closest === 'function' && t.closest('.stage-controls'));
        function onDown(e) {
            dragged = false;
            down = (e && typeof e.clientX === 'number') ? { x: e.clientX, y: e.clientY } : null;
            onMove(e);
        }
        function onUp(e) { // 押した位置から離れて離した（ドラッグ）なら進めない。それ以外は click と同じ扱い
            if (e && e.button > 0) return;
            dragged = !!(down && e && typeof e.clientX === 'number' && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= DRAG_PX);
            down = null;
            if (!dragged) onClick(e, true);
        }
        function onClick(e, fromUp) {
            if (!fromUp) { const d = dragged; dragged = false; if (d) return; } // ドラッグのあとに出る click も無視
            if (grace() || inControls(e && e.target)) return;
            advance('click');
        }
        function onKey(e) {
            if (!e || (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar')) return;
            dragged = false;
            if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) return; // ショートカット・長押し・変換確定では進まない
            const t = e.target;
            if (t === btn) return; // 本物のボタン: ブラウザが click にしてくれる
            if (t && INTERACTIVE.test(t.tagName || '')) return; // 音・スキップなど別のボタンは、それ自身の働きをする
            if (grace()) return;
            if (typeof e.preventDefault === 'function') e.preventDefault(); // Space で画面が動かないように
            advance('key');
        }
        function onMove(e) {
            if (!e || typeof e.clientX !== 'number') return;
            const de = doc.documentElement || {};
            const w = de.clientWidth || root.innerWidth || 1, h = de.clientHeight || root.innerHeight || 1;
            tilt.x = clamp((e.clientX / w - 0.5) * 2);
            tilt.y = clamp((e.clientY / h - 0.5) * 2);
            if (onTilt) onTilt(tilt.x, tilt.y);
        }
        function onAbort() { resolveFn('abort'); dispose(); }
        function dispose() {
            if (disposed) return;
            disposed = true;
            doc.removeEventListener('click', onClick);
            doc.removeEventListener('keydown', onKey);
            doc.removeEventListener('pointermove', onMove);
            doc.removeEventListener('pointerdown', onDown);
            if (upEl && typeof upEl.removeEventListener === 'function') upEl.removeEventListener('pointerup', onUp);
            marked.forEach((el) => { if (el.classList && el.classList.remove) el.classList.remove('tr-holding'); });
            btn.removeEventListener('click', onClick);
            if (signal) signal.removeEventListener('abort', onAbort);
            if (btn.parentNode) btn.parentNode.removeChild(btn);
        }

        doc.addEventListener('click', onClick);
        doc.addEventListener('keydown', onKey);
        doc.addEventListener('pointermove', onMove);
        doc.addEventListener('pointerdown', onDown);
        if (upEl && typeof upEl.addEventListener === 'function') upEl.addEventListener('pointerup', onUp);
        btn.addEventListener('click', onClick);
        if (signal) {
            if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true });
        }
        return { promise, tilt, button: btn, advance, dispose };
    }

    root.StageTarotHold = { create, LABEL, GRACE_MS, LEAVE_MS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
