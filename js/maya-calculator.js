/**
 * マヤ暦コア計算エンジン
 * 1910〜2065年対応、KIN算出、関連KIN、逆算生年月日検索
 */

// 全年代のKINテーブルを安全に統合
function mergeKinTables() {
    const all = {};
    if (typeof kinTable1910to1929 !== 'undefined') Object.assign(all, kinTable1910to1929);
    if (typeof kinTable1930to1949 !== 'undefined') Object.assign(all, kinTable1930to1949);
    if (typeof kinTable1950to1969 !== 'undefined') Object.assign(all, kinTable1950to1969);
    if (typeof kinTable1970to1989 !== 'undefined') Object.assign(all, kinTable1970to1989);
    if (typeof kinTable1990to2009 !== 'undefined') Object.assign(all, kinTable1990to2009);
    if (typeof kinTable2010to2029 !== 'undefined') Object.assign(all, kinTable2010to2029);
    if (typeof kinTable2030to2065 !== 'undefined') Object.assign(all, kinTable2030to2065);
    return all;
}

// 統合テーブル
const kinTable = mergeKinTables();

/**
 * 生年月日からKIN番号を計算
 * @param {number} year - 西暦年 (1910-2065)
 * @param {number} month - 月 (1-12)
 * @param {number} day - 日 (1-31)
 * @param {boolean} leapYearAdjust - うるう年調整（3月のみ+1日）
 * @returns {number} KIN番号 (1-260)
 */
function calculateKin(year, month, day, leapYearAdjust = false) {
    if (!kinTable[year] || typeof kinTable[year][month] === 'undefined') {
        throw new Error(`対応範囲外の年月です（1910〜2065年）: ${year}年${month}月`);
    }

    const baseKin = kinTable[year][month];
    let kin = baseKin + day;

    // うるう年調整
    if (leapYearAdjust && isLeapYear(year) && month === 3) {
        kin += 1;
    }

    // 1-260に正規化
    while (kin > 260) kin -= 260;
    while (kin <= 0) kin += 260;

    return kin;
}

// 互換エイリアス
const getKinNumber = calculateKin;

/**
 * 紋章インデックス (0-19) と 音インデックス (0-12) から KIN番号 (1-260) を逆算
 * @param {number} sealIndex - 0〜19
 * @param {number} toneIndex - 0〜12
 * @returns {number|null} KIN番号
 */
function getKinBySealAndTone(sealIndex, toneIndex) {
    for (let k = 1; k <= 260; k++) {
        if ((k - 1) % 20 === sealIndex && (k - 1) % 13 === toneIndex) {
            return k;
        }
    }
    return null;
}

/**
 * うるう年判定
 */
function isLeapYear(year) {
    if (typeof leapYears !== 'undefined' && Array.isArray(leapYears)) {
        return leapYears.includes(year);
    }
    return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
}

/**
 * KIN番号から該当する生年月日を逆算（基準年の前後10年以内から抽出）
 * @param {number} kin - KIN番号 (1-260)
 * @param {number} referenceYear - 基準年
 * @param {number} count - 抽出件数
 * @returns {Array<{year: number, month: number, day: number}>}
 */
function findPossibleBirthDates(kin, referenceYear, count = 3) {
    const possibleDates = [];
    const startYear = Math.max(1910, referenceYear - 10);
    const endYear = Math.min(2065, referenceYear + 10);

    for (let y = startYear; y <= endYear; y++) {
        if (!kinTable[y]) continue;
        for (let m = 1; m <= 12; m++) {
            if (typeof kinTable[y][m] === 'undefined') continue;
            const baseKin = kinTable[y][m];
            const maxDays = getDaysInMonth(y, m);

            for (let d = 1; d <= maxDays; d++) {
                let k = baseKin + d;
                if (isLeapYear(y) && m === 3) {
                    k += 1;
                }
                while (k > 260) k -= 260;
                while (k <= 0) k += 260;

                if (k === kin) {
                    possibleDates.push({ year: y, month: m, day: d });
                }
            }
        }
    }

    // Fisher-Yates shuffle
    const shuffled = [...possibleDates];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled.slice(0, count);
}

/**
 * 指定年月の日数を取得
 */
function getDaysInMonth(year, month) {
    if (month === 2) {
        return isLeapYear(year) ? 29 : 28;
    }
    if ([4, 6, 9, 11].includes(month)) {
        return 30;
    }
    return 31;
}

/**
 * 日付オブジェクトのフォーマット
 */
function formatDate(date) {
    return `${date.year}年${date.month}月${date.day}日`;
}
