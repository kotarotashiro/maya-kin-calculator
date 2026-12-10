/**
 * Stage Edition: シェア用の結果カード画像のモーダル（プレビュー・保存・シェア）。
 * 公開: StageShareUI = { async open({ result, themeId, brand }), close() }
 * DOM はこの JS が createElement で作る（結果の文字は textContent / alt 属性だけで入れる）。
 * 必要: stage-sharecard-themes.js, stage-sharecard-pop.js（ポップの絵柄）, stage-sharecard.js, css/stage/share.css
 */
(function (root) {
    'use strict';

    const FAIL_TEXT = '画像を作れませんでした。もう一度お試しください。';
    const SHARE_FAIL_TEXT = '共有できませんでした。「画像を保存」をお使いください。';
    let state = null; // 開いている間だけ { overlay, url, prev, onKey }

    function mk(tag, cls, text) {
        const e = root.document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    /** result.key の英数字だけを使う */
    function fileName(key) {
        const k = String(key === undefined || key === null ? '' : key).replace(/[^A-Za-z0-9]/g, '');
        return 'maya-kin-' + (k || 'card') + '.png';
    }

    const labelOf = (r) => [r && r.badge, r && r.title].filter((s) => typeof s === 'string' && s).join(' ');

    function focusables(el) {
        return Array.from(el.querySelectorAll('a[href], button')).filter((n) => !n.disabled && !n.closest('[hidden]'));
    }

    function close() {
        if (!state) return;
        const st = state;
        state = null;
        const doc = root.document;
        doc.removeEventListener('keydown', st.onKey, true);
        if (st.url) root.URL.revokeObjectURL(st.url);
        st.overlay.remove();
        doc.body.classList.remove('share-lock');
        if (st.prev && typeof st.prev.focus === 'function' && doc.contains(st.prev)) st.prev.focus();
    }

    function build(titleId) {
        const overlay = mk('div', 'share-overlay'); // 背景だけ（名前・役割は持たない。dialog が二重にならないように）
        const panel = mk('div', 'share-panel');
        // 開いた直後のフォーカス先は panel。名前と役割（dialog）をここに付ける。ボタンに枠が出ない。Tab を押すと最初のボタンへ進む
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-labelledby', titleId);
        panel.setAttribute('tabindex', '-1');
        const heading = mk('h2', 'share-title', '結果カード画像');
        heading.id = titleId;
        const status = mk('p', 'share-status', '画像を作っています…');
        status.setAttribute('role', 'status');
        const img = mk('img', 'share-img');
        img.hidden = true;
        img.setAttribute('draggable', 'false');
        const actions = mk('div', 'share-actions');
        const save = mk('a', 'share-btn share-btn-primary', '画像を保存');
        save.hidden = true;
        const share = mk('button', 'share-btn share-btn-primary', 'シェアする');
        share.type = 'button';
        share.hidden = true;
        const closeBtn = mk('button', 'share-btn share-btn-ghost', '閉じる');
        closeBtn.type = 'button';
        actions.append(save, share, closeBtn);
        const hint = mk('p', 'share-hint', '画像を長押しでも保存できます（LINEのアプリ内ブラウザでは長押し保存をお使いください）');
        panel.append(heading, status, img, actions, hint);
        overlay.appendChild(panel);
        return { overlay, panel, status, img, save, share, closeBtn, hint };
    }

    /**
     * HP の iframe（高さ自動調整で縦に長い）では、fixed のモーダルが iframe の中央＝見えていない位置に出る。
     * 押したボタンの近くにパネルを置き、親ページ側もそこへスクロールさせる。
     */
    function placeForEmbed(ui, anchor) {
        const doc = root.document;
        if (!doc.body || !doc.body.dataset || doc.body.dataset.embed !== '1') return;
        const vh = root.innerHeight || 0;
        let top = 12;
        try {
            if (anchor && typeof anchor.getBoundingClientRect === 'function') top = anchor.getBoundingClientRect().top - 260;
        } catch (e) { /* 位置が取れなければ上から */ }
        top = Math.max(12, Math.min(top, vh - 760));
        ui.overlay.classList.add('is-embed');
        ui.panel.style.setProperty('--share-offset', Math.round(top) + 'px');
        try { ui.panel.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 古い環境は何もしない */ }
    }

    async function open(args) {
        const doc = root.document;
        if (state || !doc || !doc.body) return;
        const a = args || {};
        const result = a.result || {};
        const ui = build('stage-share-title');
        const st = state = { overlay: ui.overlay, url: '', prev: doc.activeElement, onKey: null };

        st.onKey = (e) => {
            if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); e.stopPropagation(); close(); return; }
            if (e.key !== 'Tab') return;
            const list = focusables(ui.overlay);
            if (!list.length) return;
            const first = list[0], last = list[list.length - 1], cur = doc.activeElement;
            if (!ui.overlay.contains(cur)) { e.preventDefault(); first.focus(); }
            else if (cur === ui.panel) { e.preventDefault(); (e.shiftKey ? last : first).focus(); } // panel は最初のボタンの手前にある
            else if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
        };
        ui.overlay.addEventListener('click', (e) => { if (e.target === ui.overlay) close(); });
        ui.closeBtn.addEventListener('click', close);
        doc.addEventListener('keydown', st.onKey, true);
        doc.body.classList.add('share-lock');
        doc.body.appendChild(ui.overlay);
        placeForEmbed(ui, st.prev);
        try { ui.panel.focus({ preventScroll: true }); } catch (e) { ui.panel.focus(); }

        try {
            const card = root.StageShareCard;
            const canvas = await card.render(result, { themeId: a.themeId, brand: a.brand });
            if (state !== st) return;
            const blob = await card.toBlob(canvas);
            canvas.width = 1; canvas.height = 1; // 大きな画像のメモリを早めに手放す
            if (state !== st) return;
            const name = fileName(result.key);
            st.url = root.URL.createObjectURL(blob);
            ui.img.src = st.url;
            ui.img.alt = labelOf(result) + ' の結果カード';
            ui.save.href = st.url;
            ui.save.setAttribute('download', name);
            ui.save.hidden = false;
            ui.img.hidden = false;
            ui.status.hidden = true;
            let file = null;
            try { file = new root.File([blob], name, { type: 'image/png' }); } catch (e) { file = null; }
            const nav = root.navigator;
            if (file && nav && typeof nav.canShare === 'function' && typeof nav.share === 'function' && nav.canShare({ files: [file] })) {
                ui.share.hidden = false;
                ui.share.addEventListener('click', async () => {
                    try { await nav.share({ files: [file], title: '結果カード ' + labelOf(result) }); }
                    catch (e) { if (!e || e.name !== 'AbortError') { ui.status.textContent = SHARE_FAIL_TEXT; ui.status.hidden = false; } }
                });
            }
        } catch (e) {
            if (state === st) { ui.status.textContent = FAIL_TEXT; ui.status.hidden = false; }
        }
    }

    root.StageShareUI = { open, close };
})(typeof globalThis !== 'undefined' ? globalThis : this);
