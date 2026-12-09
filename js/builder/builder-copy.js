/**
 * 埋め込みコード生成ツール: クリップボードへのコピー（文字を DOM に入れる処理はしない）
 *
 * copyFrom(el) -> Promise<'ok' | 'manual'>
 *   'ok'     : コピーできた
 *   'manual' : 自動コピーが使えなかった。el の文字は選択済みなので、手でコピーしてもらう。
 */
(function (root) {
    'use strict';

    const doc = root.document;

    function selectAll(el) {
        try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
        try { el.select(); el.setSelectionRange(0, el.value.length); } catch (e) { /* 読み取り専用でも選択はできる */ }
    }

    function legacyCopy(el) {
        selectAll(el);
        try { return !!doc.execCommand('copy'); } catch (e) { return false; }
    }

    function copyFrom(el) {
        const text = el && typeof el.value === 'string' ? el.value : '';
        if (!text) return Promise.resolve('manual');
        const nav = root.navigator;
        if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
            return nav.clipboard.writeText(text).then(
                () => 'ok',
                () => (legacyCopy(el) ? 'ok' : (selectAll(el), 'manual'))
            );
        }
        if (legacyCopy(el)) return Promise.resolve('ok');
        selectAll(el);
        return Promise.resolve('manual');
    }

    root.BuilderCopy = { copyFrom };
})(typeof globalThis !== 'undefined' ? globalThis : this);
