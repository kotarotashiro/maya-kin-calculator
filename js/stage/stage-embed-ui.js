/**
 * Stage Edition: HP・公式LINE 向けの表示設定を画面に当てる（DOM を触る側）
 *  - URL パラメータは StageParams.parse でだけ読む（ここが唯一の入口）
 *  - 屋号・ボタン文言は textContent、誘導先は safeHttpUrl を通した href だけ
 *  - embed=1 で iframe の中にいるときは、親ページへ「高さ（数値）」だけを知らせる
 */
(function (root) {
    'use strict';

    const doc = root.document;
    const P = root.StageParams;
    const $ = (id) => doc.getElementById(id);
    const BASE_TITLE = doc.title;
    const EMPTY = { theme: null, lockTheme: false, embed: false, brand: '', cta: null };

    let params = EMPTY;
    let lastHeight = 0;
    let pending = false;

    function inFrame() {
        try { return root.parent && root.parent !== root; } catch (e) { return true; }
    }

    function setText(id, text) {
        const el = $(id);
        if (!el) return;
        el.textContent = text || '';
        el.hidden = !text;
    }

    function applyCta(cta) {
        const box = $('cta-box');
        const link = $('cta-link');
        if (!box || !link) return;
        const href = cta ? P.safeHttpUrl(cta.url) : '';
        if (!href) {
            link.removeAttribute('href');
            box.hidden = true;
            doc.body.dataset.hasCta = '0';
            return;
        }
        link.href = href;
        link.textContent = cta.text || P.DEFAULT_CTA_TEXT;
        link.setAttribute('aria-label', (cta.text || P.DEFAULT_CTA_TEXT) + '（' + P.urlHost(href) + ' を新しい画面で開きます）');
        setText('cta-host', P.urlHost(href) + ' へ移動します');
        box.hidden = false;
        doc.body.dataset.hasCta = '1';
    }

    function measure() {
        const stage = $('stage');
        const h = stage ? stage.getBoundingClientRect().height : doc.documentElement.scrollHeight;
        return Math.ceil(h);
    }

    /** 親ページ（占い師の HP）へ高さを知らせる。送るのは数値だけ。 */
    function notifyHeight() {
        if (!params.embed || !inFrame() || pending) return;
        pending = true;
        const raf = root.requestAnimationFrame || ((fn) => setTimeout(fn, 16));
        raf(() => {
            pending = false;
            const height = measure();
            if (!height || Math.abs(height - lastHeight) < 2) return;
            lastHeight = height;
            try { root.parent.postMessage({ type: 'stage:height', height }, '*'); } catch (e) { /* 送れなくても表示は続ける */ }
        });
    }

    function watchHeight() {
        if (!params.embed || !inFrame()) return;
        const stage = $('stage');
        if (root.ResizeObserver && stage) new root.ResizeObserver(notifyHeight).observe(stage);
        root.addEventListener('resize', notifyHeight);
        root.addEventListener('load', notifyHeight);
        notifyHeight();
    }

    const StageEmbedUI = {
        /** URL を読み、画面に当てる。戻り値は安全化済みの設定。 */
        init(themeIds) {
            params = root.StageParams.parse(root.location.search, { themeIds });
            const body = doc.body;
            body.dataset.embed = params.embed ? '1' : '0';
            body.dataset.lockTheme = params.lockTheme ? '1' : '0';
            setText('brand-line', params.brand);
            setText('rc-brand', params.brand ? '提供：' + params.brand : '');
            if (params.brand) doc.title = params.brand + ' | ' + BASE_TITLE;
            const block = $('theme-block');
            if (block) block.hidden = params.lockTheme;
            const next = $('btn-nexttheme');
            if (next) next.hidden = params.lockTheme;
            applyCta(params.cta);
            watchHeight();
            return StageEmbedUI.get();
        },
        get() {
            return { theme: params.theme, lockTheme: params.lockTheme, embed: params.embed, brand: params.brand, cta: params.cta ? Object.assign({}, params.cta) : null };
        },
        notifyHeight
    };

    root.StageEmbedUI = StageEmbedUI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
