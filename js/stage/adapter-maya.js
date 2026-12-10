/**
 * Stage Edition: マヤ暦アダプター
 * 既存の calculateKin / KIN_DESCRIPTIONS / KIN_QUOTES_260 / isGapKin を「呼ぶだけ」。
 * lead と message は stage-maya-copy.js（StageMayaCopy）の自然な鑑定文。無いときは従来の quote。
 * 演出側はこのファイルを経由した StageResult しか見ない。
 */
(function (root) {
    'use strict';

    const MIN_YEAR = 1910;
    const MAX_YEAR = 2065;

    // 全角数字（１９９０）も受け付ける。数字以外（16進の 0x… など）は不正として扱う
    const num = (v) => {
        if (v === '' || v === null || v === undefined) return NaN;
        if (typeof v === 'number') return v;
        const s = String(v).normalize('NFKC').trim();
        return /^\d+$/.test(s) ? Number(s) : NaN;
    };

    function daysInMonth(y, m) {
        if (m === 2) return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
        return [4, 6, 9, 11].indexOf(m) >= 0 ? 30 : 31;
    }

    function validate(input) {
        const i = input || {};
        const y = num(i.year), m = num(i.month), d = num(i.day);
        if (![y, m, d].every(Number.isInteger)) {
            return { ok: false, message: '生年月日（年・月・日）をすべて入力してください。' };
        }
        if (y < MIN_YEAR || y > MAX_YEAR) {
            return { ok: false, message: MIN_YEAR + '年〜' + MAX_YEAR + '年の範囲で入力してください。' };
        }
        if (m < 1 || m > 12) {
            return { ok: false, message: '月は1〜12で入力してください。' };
        }
        if (d < 1 || d > daysInMonth(y, m)) {
            return { ok: false, message: y + '年' + m + '月' + d + '日は存在しない日付です。ご確認ください。' };
        }
        return { ok: true, message: '' };
    }

    function buildRarity(kin, desc) {
        const tags = [];
        if (typeof isGapKin === 'function' && isGapKin(kin)) tags.push({ id: 'gap', label: '黒KIN' });
        if (desc.absoluteExtendedKin && desc.absoluteExtendedKin.isExtended) tags.push({ id: 'extended', label: '絶対拡張KIN' });
        if (desc.tone === 1) tags.push({ id: 'tone1', label: '音1' });
        const score = tags.length;
        return { score, rank: root.StageContract.rankFromScore(score), tags };
    }

    function compute(input) {
        const v = validate(input);
        if (!v.ok) throw new Error(v.message);
        const leap = input.leapYearAdjust === undefined ? true : !!input.leapYearAdjust;
        const kin = calculateKin(num(input.year), num(input.month), num(input.day), leap);

        const desc = KIN_DESCRIPTIONS[kin];
        const quote = KIN_QUOTES_260[kin];
        if (!desc || !quote) throw new Error('KIN ' + kin + ' のデータが見つかりません。');

        // lead と message は自然な日本語の鑑定文を使う。無い・失敗したときは従来の quote に戻す
        let copy = null;
        try {
            copy = root.StageMayaCopy ? root.StageMayaCopy.build(kin, { seal: desc.sealDetail.id, tone: desc.tone }) : null;
        } catch (e) { copy = null; }
        const okCopy = !!(copy && typeof copy.lead === 'string' && copy.lead && typeof copy.message === 'string' && copy.message);

        const toneName = String(desc.toneDetail.name).replace(/（.*?）/g, '');
        const guide = desc.guideKin || {};
        const details = [
            { label: 'マヤ名', value: String(desc.sealDetail.mayaName || desc.name) },
            { label: 'ウェイブスペル', value: String(desc.wavespell) },
            { label: '銀河の音', value: '音' + desc.tone + '（' + toneName + '）' },
            { label: '城', value: String(quote.castle && quote.castle.name || '') }
        ];
        if (guide.solarSeal) details.push({ label: 'ガイドKIN', value: guide.solarSeal + '（音' + guide.tone + '）' });

        return {
            engine: 'maya',
            key: String(kin),
            badge: 'KIN ' + kin,
            title: String(desc.name),
            subtitle: toneName,
            lead: okCopy ? copy.lead : String(quote.title),
            message: okCopy ? copy.message : String(quote.quote),
            keywords: (desc.sealDetail.keywords || []).slice(0, 5).map(String),
            accent: String(desc.colorAttr.colorCode),
            rarity: buildRarity(kin, desc),
            details
        };
    }

    root.StageEngines.register({
        id: 'maya',
        label: 'マヤ暦KIN',
        range: { minYear: MIN_YEAR, maxYear: MAX_YEAR },
        validate,
        compute
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
