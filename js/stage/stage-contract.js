/**
 * Stage Edition: 計算エンジンと演出の「受け渡し形式」
 *
 * 演出側（テーマ・コントローラー）は StageResult だけを見る。
 * 計算エンジン（マヤ暦・将来の算命学など）は adapter として登録する。
 *
 * StageResult = {
 *   engine, key, badge, title, subtitle, lead, message,
 *   keywords: string[], accent: '#rrggbb',
 *   rarity: { score: 0-3, rank: 'R'|'SR'|'SSR'|'UR', tags: [{id,label}] },
 *   details: [{label, value}]
 * }
 */
(function (root) {
    'use strict';

    const RANKS = ['R', 'SR', 'SSR', 'UR'];
    const adapters = new Map();

    function rankFromScore(score) {
        const n = Math.floor(Number(score));
        const s = Number.isFinite(n) ? Math.max(0, Math.min(RANKS.length - 1, n)) : 0;
        return RANKS[s];
    }

    const StageEngines = {
        /** adapter = { id, label, validate(input)->{ok,message}, compute(input)->StageResult } */
        register(adapter) {
            if (!adapter || typeof adapter !== 'object') throw new TypeError('adapter must be an object');
            if (typeof adapter.id !== 'string' || !adapter.id) throw new TypeError('adapter.id is required');
            if (typeof adapter.label !== 'string' || !adapter.label) throw new TypeError('adapter.label is required');
            if (typeof adapter.validate !== 'function') throw new TypeError('adapter.validate must be a function');
            if (typeof adapter.compute !== 'function') throw new TypeError('adapter.compute must be a function');
            adapters.set(adapter.id, adapter);
            return adapter;
        },
        get(id) { return adapters.get(id) || null; },
        has(id) { return adapters.has(id); },
        list() { return Array.from(adapters.values()); }
    };

    const isStr = (v) => typeof v === 'string';
    const isNonEmptyStr = (v) => typeof v === 'string' && v.length > 0;

    /** StageResult の形式チェック。{ ok:boolean, errors:string[] } を返す。 */
    function validateStageResult(r) {
        const errors = [];
        if (!r || typeof r !== 'object') return { ok: false, errors: ['result is not an object'] };

        ['engine', 'key', 'badge', 'title', 'lead'].forEach((k) => {
            if (!isNonEmptyStr(r[k])) errors.push(k + ' must be a non-empty string');
        });
        ['subtitle', 'message'].forEach((k) => {
            if (!isStr(r[k])) errors.push(k + ' must be a string');
        });

        if (!Array.isArray(r.keywords) || !r.keywords.every(isStr)) {
            errors.push('keywords must be string[]');
        }
        if (!isStr(r.accent) || !/^#[0-9a-fA-F]{3,8}$/.test(r.accent)) {
            errors.push('accent must be a hex color');
        }

        const ra = r.rarity;
        if (!ra || typeof ra !== 'object') {
            errors.push('rarity is required');
        } else {
            if (!Number.isInteger(ra.score) || ra.score < 0 || ra.score > 3) {
                errors.push('rarity.score must be an integer 0-3');
            } else if (ra.rank !== RANKS[ra.score]) {
                errors.push('rarity.rank must match rarity.score');
            }
            if (!Array.isArray(ra.tags) || !ra.tags.every((t) => t && isNonEmptyStr(t.id) && isNonEmptyStr(t.label))) {
                errors.push('rarity.tags must be [{id,label}]');
            }
        }

        if (!Array.isArray(r.details) || !r.details.every((d) => d && isStr(d.label) && isStr(d.value))) {
            errors.push('details must be [{label,value}]');
        }
        return { ok: errors.length === 0, errors };
    }

    // ---------- テーマ（演出）の登録 ----------
    const themes = new Map();
    const MIN_DURATION = 3000;
    const MAX_DURATION = 10000;

    const StageThemes = {
        MIN_DURATION,
        MAX_DURATION,
        /**
         * theme = { id, label, shortLabel, description, duration(ms・最大の想定時間),
         *           durationFor?(result)->ms, async play(ctx) }
         * 登録時に DOM は触らないこと。
         */
        register(theme) {
            if (!theme || typeof theme !== 'object') throw new TypeError('theme must be an object');
            ['id', 'label', 'shortLabel', 'description'].forEach((k) => {
                if (typeof theme[k] !== 'string' || !theme[k]) throw new TypeError('theme.' + k + ' is required');
            });
            if (typeof theme.play !== 'function') throw new TypeError('theme.play must be a function');
            if (!Number.isFinite(theme.duration)) throw new TypeError('theme.duration (ms) is required');
            if (theme.duration < MIN_DURATION || theme.duration > MAX_DURATION) {
                throw new RangeError('theme.duration must be ' + MIN_DURATION + '-' + MAX_DURATION + 'ms: ' + theme.id);
            }
            if (themes.has(theme.id)) throw new Error('theme id is duplicated: ' + theme.id);
            themes.set(theme.id, theme);
            return theme;
        },
        get(id) { return themes.get(id) || null; },
        list() { return Array.from(themes.values()); },
        /** この結果での演出時間(ms) */
        durationOf(theme, result) {
            const ms = typeof theme.durationFor === 'function' ? theme.durationFor(result) : theme.duration;
            // NaN や範囲外が来ても、3〜10秒に収める（待機しないテーマは controller が5秒で打ち切る）
            if (!Number.isFinite(ms)) return theme.duration;
            return Math.min(MAX_DURATION, Math.max(MIN_DURATION, ms));
        }
    };

    root.StageEngines = StageEngines;
    root.validateStageResult = validateStageResult;
    root.StageThemes = StageThemes;
    root.StageContract = { RANKS, rankFromScore, validateStageResult };
})(typeof globalThis !== 'undefined' ? globalThis : this);
