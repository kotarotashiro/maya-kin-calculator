/**
 * Stage Edition: URL パラメータの読み取りと安全化（DOM を触らない純粋関数だけ）
 *
 * 占い師の HP・公式LINE から渡される値は「誰でも書き換えられる」前提で扱う。
 *  - 文字（brand / ctaText）: 制御文字・書字方向の制御文字を除き、長さを切る。表示は必ず textContent。
 *  - URL（ctaUrl）: http: / https: の絶対URLだけ許可。javascript: data: vbscript: 相対URL・認証情報つきは拒否。
 *  - テーマ: 登録済みの id だけ許可。フラグは '1' / 'true' だけを真とみなす。
 */
(function (root) {
    'use strict';

    const LIMITS = { brand: 30, ctaText: 24, url: 2048 };
    const DEFAULT_CTA_TEXT = '詳しく相談する';
    const DEFAULT_THEME_IDS = ['chrono', 'tarot', 'wamodern', 'pop', 'fever'];

    // C0/C1 制御文字、ゼロ幅文字、書字方向の上書き（Trojan Source 対策）、行・段落区切り、BOM
    const UNSAFE_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2028\u2029\uFEFF\uFFF9-\uFFFB]/g;
    const UNSAFE_IN_URL = /[\u0000-\u0020\u007F-\u009F\u00A0\u1680\u2000-\u200F\u2028-\u202F\u205F-\u206F\u3000\uFEFF\\]/;

    /** 表示用の文字を安全化する（HTML エスケープではない。表示側は textContent を使うこと）。 */
    function sanitizeText(value, max) {
        if (typeof value !== 'string') return '';
        let s = value;
        try { s = s.normalize('NFC'); } catch (e) { /* 古い環境はそのまま */ }
        s = s.replace(UNSAFE_CHARS, ' ').replace(/\s+/g, ' ').trim();
        const limit = Number.isInteger(max) && max > 0 ? max : LIMITS.brand;
        const chars = Array.from(s); // サロゲートペア（絵文字）を途中で切らない
        return chars.length > limit ? chars.slice(0, limit).join('').trim() : s;
    }

    /**
     * 外部リンク用の URL を検査する。安全なら正規化した href を、だめなら '' を返す。
     * http: / https: の絶対URLだけ。空白・制御文字・バックスラッシュ・認証情報（user:pass@）は拒否。
     */
    function safeHttpUrl(value) {
        if (typeof value !== 'string') return '';
        const s = value.trim();
        if (!s || s.length > LIMITS.url) return '';
        if (UNSAFE_IN_URL.test(s)) return '';
        if (!/^https?:\/\/[^/?#]/i.test(s)) return ''; // スキーム相対(//x)・相対パス・他スキームを先に落とす
        let u;
        try { u = new URL(s); } catch (e) { return ''; }
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
        if (!u.hostname || u.username || u.password) return '';
        if (u.href.length > LIMITS.url) return '';
        return u.href;
    }

    /** 表示用のホスト名（例: "lin.ee"）。安全でなければ ''。 */
    function urlHost(href) {
        const safe = safeHttpUrl(href);
        if (!safe) return '';
        try { return new URL(safe).hostname; } catch (e) { return ''; }
    }

    function flag(value) {
        return typeof value === 'string' && /^(1|true)$/i.test(value.trim());
    }

    function themeId(value, allowed) {
        if (typeof value !== 'string') return null;
        const id = value.trim().toLowerCase();
        const list = Array.isArray(allowed) && allowed.length ? allowed : DEFAULT_THEME_IDS;
        return /^[a-z][a-z0-9-]{0,31}$/.test(id) && list.indexOf(id) !== -1 ? id : null;
    }

    function toSearchParams(input) {
        if (input && typeof input === 'object' && typeof input.get === 'function') return input;
        const s = typeof input === 'string' ? input : '';
        try { return new URLSearchParams(s.charAt(0) === '?' ? s.slice(1) : s); } catch (e) { return new URLSearchParams(''); }
    }

    /** 同じ名前が複数あるときは最初の1つだけ使う（後ろから上書きされる混乱を防ぐ）。 */
    function first(sp, name) {
        const v = sp.get(name);
        return typeof v === 'string' ? v : null;
    }

    /**
     * location.search（または URLSearchParams）を読み、安全な設定にする。
     * @returns {{ theme: string|null, lockTheme: boolean, embed: boolean, brand: string,
     *             cta: null | { text: string, url: string, host: string } }}
     */
    function parse(search, options) {
        const sp = toSearchParams(search);
        const allowed = options && options.themeIds;
        const brand = sanitizeText(first(sp, 'brand') || '', LIMITS.brand);
        const url = safeHttpUrl(first(sp, 'ctaUrl') || '');
        const text = sanitizeText(first(sp, 'ctaText') || '', LIMITS.ctaText) || DEFAULT_CTA_TEXT;
        return {
            theme: themeId(first(sp, 'theme'), allowed),
            lockTheme: flag(first(sp, 'lockTheme')),
            embed: flag(first(sp, 'embed')),
            brand,
            cta: url ? { text, url, host: urlHost(url) } : null
        };
    }

    root.StageParams = {
        LIMITS, DEFAULT_CTA_TEXT, DEFAULT_THEME_IDS,
        sanitizeText, safeHttpUrl, urlHost, flag, themeId, parse
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
