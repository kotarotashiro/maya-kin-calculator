/**
 * Stage Edition: 占い師向け「埋め込みコード」の組み立て（DOM を触らない純粋関数だけ）
 * 依存: StageParams（stage-params.js を先に読み込む）
 *
 * 入力（屋号・テーマ・公式LINEのURL など）はすべて StageParams で安全化してから
 * URLSearchParams でエンコードし、HTML に入れる値は escapeHtml で属性用にエスケープする。
 */
(function (root) {
    'use strict';

    const P = root.StageParams;
    const IFRAME_ID = 'maya-kin-stage';
    const HEIGHT = { min: 480, max: 1600, def: 820 };

    function escapeHtml(s) {
        return String(s).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
    }

    /** JS の文字列リテラルとして <script> 内に安全に埋め込む（</script> での脱出を防ぐ）。 */
    function jsString(s) {
        return JSON.stringify(String(s)).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
            .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    }

    /**
     * stage.html の設置先 URL を決める。http(s) なら公開用。file: は手元の確認用（警告つき）。
     * @returns {{ ok: boolean, url: string, isPublic: boolean, message: string }}
     */
    function resolveBase(href) {
        if (typeof href !== 'string' || !href.trim()) return { ok: false, url: '', isPublic: false, message: '設置先のURLを入れてください。' };
        let u;
        try { u = new URL(href.trim()); } catch (e) { return { ok: false, url: '', isPublic: false, message: 'URLの形が正しくありません。' }; }
        if (u.protocol === 'file:') {
            u.search = ''; u.hash = '';
            return { ok: true, url: u.href, isPublic: false, message: 'このページはパソコンの中のファイルとして開かれています。公開したURLで開き直すと、そのまま使えるコードになります。' };
        }
        const safe = P.safeHttpUrl(u.href);
        if (!safe) return { ok: false, url: '', isPublic: false, message: '設置先は https:// で始まるURLにしてください。' };
        const v = new URL(safe);
        v.search = ''; v.hash = '';
        const isHttps = v.protocol === 'https:';
        return { ok: true, url: v.href, isPublic: true, message: isHttps ? '' : 'https:// で公開すると、LINE やスマホでも安心して開けます。' };
    }

    /**
     * 画面の入力を安全な設定に直す。
     * form = { brand, theme, lockTheme, ctaText, ctaUrl }
     * @returns {{ config: {brand, theme, lockTheme, ctaText, ctaUrl}, errors: Object<string,string> }}
     */
    function normalizeConfig(form, themeIds) {
        const f = form && typeof form === 'object' ? form : {};
        const errors = {};
        const brandRaw = typeof f.brand === 'string' ? f.brand : '';
        const brand = P.sanitizeText(brandRaw, P.LIMITS.brand);
        if (Array.from(brandRaw.trim()).length > P.LIMITS.brand) errors.brand = '屋号は' + P.LIMITS.brand + '文字までです（超えた分は切ります）。';

        // 指定が無い・不正なときは主役テーマ（一覧の先頭。星巡りの刻）
        const theme = P.themeId(typeof f.theme === 'string' ? f.theme : '', themeIds) || (Array.isArray(themeIds) && themeIds.length ? themeIds[0] : P.DEFAULT_THEME_IDS[0]);
        const lockTheme = f.lockTheme === true || P.flag(String(f.lockTheme || ''));

        const urlRaw = typeof f.ctaUrl === 'string' ? f.ctaUrl.trim() : '';
        const ctaUrl = urlRaw ? P.safeHttpUrl(urlRaw) : '';
        if (urlRaw && !ctaUrl) errors.ctaUrl = 'https:// か http:// で始まるURLだけ使えます（例: https://lin.ee/xxxx）。';

        const textRaw = typeof f.ctaText === 'string' ? f.ctaText : '';
        const ctaText = P.sanitizeText(textRaw, P.LIMITS.ctaText);
        if (Array.from(textRaw.trim()).length > P.LIMITS.ctaText) errors.ctaText = 'ボタンの文言は' + P.LIMITS.ctaText + '文字までです（超えた分は切ります）。';
        if (ctaText && !ctaUrl && !errors.ctaUrl) errors.ctaUrl = 'ボタンを出すには、誘導先のURLも入れてください。';

        return { config: { brand, theme, lockTheme, ctaText: ctaUrl ? ctaText : '', ctaUrl }, errors };
    }

    /** 設定から stage.html の URL を作る。embed=true で HP 埋め込み用。 */
    function buildStageUrl(baseHref, config, opts) {
        const base = resolveBase(baseHref);
        if (!base.ok) return '';
        const c = normalizeConfig(config, opts && opts.themeIds).config;
        const u = new URL(base.url);
        const sp = new URLSearchParams();
        sp.set('theme', c.theme);
        if (c.lockTheme) sp.set('lockTheme', '1');
        if (opts && opts.embed) sp.set('embed', '1');
        if (c.brand) sp.set('brand', c.brand);
        if (c.ctaUrl) {
            if (c.ctaText) sp.set('ctaText', c.ctaText);
            sp.set('ctaUrl', c.ctaUrl);
        }
        u.search = sp.toString();
        return u.href;
    }

    function clampHeight(h) {
        const n = Math.round(Number(h));
        return Number.isFinite(n) ? Math.min(HEIGHT.max, Math.max(HEIGHT.min, n)) : HEIGHT.def;
    }

    /**
     * HP に貼る iframe コード。autoHeight=true なら高さ自動調整の小さなスクリプトも付ける
     * （受け取るのは「stage の配信元」から「この iframe」に届いた数値の高さだけ）。
     */
    function buildIframeCode(baseHref, config, opts) {
        const o = opts || {};
        const src = buildStageUrl(baseHref, config, { embed: true, themeIds: o.themeIds });
        if (!src) return '';
        const height = clampHeight(o.height);
        const c = normalizeConfig(config, o.themeIds).config;
        const title = (c.brand ? c.brand + ' ' : '') + 'マヤ暦KIN診断';
        const iframe = '<iframe id="' + IFRAME_ID + '" src="' + escapeHtml(src) + '"'
            + ' title="' + escapeHtml(title) + '"'
            + ' style="display:block;width:100%;max-width:480px;height:' + height + 'px;margin:0 auto;border:0;border-radius:16px;"'
            + ' loading="lazy" allow="web-share" referrerpolicy="strict-origin-when-cross-origin"'
            + ' sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"></iframe>';
        const origin = new URL(src).origin;
        if (o.autoHeight === false || origin === 'null' || !/^https?:/.test(origin)) return iframe;
        const script = '<script>(function(){var f=document.getElementById(' + jsString(IFRAME_ID) + '),o=' + jsString(origin) + ';'
            + 'window.addEventListener("message",function(e){if(!f||e.origin!==o||e.source!==f.contentWindow)return;'
            + 'var d=e.data;if(!d||d.type!=="stage:height")return;var h=Number(d.height);'
            + 'if(h>=' + HEIGHT.min + '&&h<=' + (HEIGHT.max * 3) + ')f.style.height=Math.ceil(h)+"px";});})();<\/script>';
        return iframe + '\n' + script;
    }

    root.StageEmbed = { IFRAME_ID, HEIGHT, escapeHtml, jsString, resolveBase, normalizeConfig, buildStageUrl, buildIframeCode, clampHeight };
})(typeof globalThis !== 'undefined' ? globalThis : this);
