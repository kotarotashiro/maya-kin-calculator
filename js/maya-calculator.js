/**
 * マヤ暦計算ロジック
 */

// 全KINテーブルをマージする関数
function mergeKinTables() {
    const allKinTables = {};
    
    // 各時代のKINテーブルをマージ
    Object.assign(allKinTables, kinTable1910to1929);
    Object.assign(allKinTables, kinTable1930to1949);
    Object.assign(allKinTables, kinTable1950to1969);
    Object.assign(allKinTables, kinTable1970to1989);
    Object.assign(allKinTables, kinTable1990to2009);
    Object.assign(allKinTables, kinTable2010to2029);
    
    // 2030-2065のデータは既存のkinTable2030to2065オブジェクトから取得
    if (typeof kinTable2030to2065 !== 'undefined') {
        Object.assign(allKinTables, kinTable2030to2065);
    }
    
    return allKinTables;
}

// マージされたKINテーブル
const kinTable = mergeKinTables();

// KIN情報データ（関係性KIN計算用）
const kin_data = {};

/**
 * KIN番号を計算する
 * @param {number} year - 年
 * @param {number} month - 月
 * @param {number} day - 日
 * @param {boolean} leapYearAdjust - うるう年調整を行うかどうか
 * @returns {number} KIN番号 (1-260)
 */
function calculateKin(year, month, day, leapYearAdjust = false) {
    try {
        // デバッグ: kinTableの内容を確認
        console.log('kinTable:', kinTable);
        console.log('年月:', year, month);
        console.log('kinTable[year]:', kinTable[year]);
        
        // 年と月が有効範囲内かチェック
        if (!kinTable[year] || !kinTable[year][month]) {
            throw new Error(`無効な年月です: ${year}年${month}月`);
        }

        // 基準KIN値を取得
        let baseKin = kinTable[year][month];
        console.log('基準KIN値:', baseKin);
        
        // 日付を加算
        let kin = baseKin + day;
        console.log('日付加算後:', kin);
        
        // うるう年調整
        if (leapYearAdjust && isLeapYear(year) && month === 3) {
            kin += 1;
            console.log('うるう年調整後:', kin);
        }
        
        // 1-260の範囲に正規化
        while (kin > 260) {
            kin -= 260;
        }
        
        while (kin <= 0) {
            kin += 260;
        }
        
        console.log('最終KIN値:', kin);
        return kin;
    } catch (error) {
        console.error("KIN計算エラー:", error);
        return null;
    }
}

/**
 * うるう年かどうかを判定する
 * @param {number} year - 年
 * @returns {boolean} うるう年の場合true
 */
function isLeapYear(year) {
    return leapYears.includes(year);
}

/**
 * KIN番号から太陽の紋章を取得する
 * @param {number} kin - KIN番号
 * @returns {string} 太陽の紋章
 */
function getSolarSeal(kin) {
    const sealIndex = ((kin - 1) % 20) + 1;
    return solarSeals[sealIndex - 1];
}

/**
 * KIN番号から銀河の音を取得する
 * @param {number} kin - KIN番号
 * @returns {string} 銀河の音
 */
function getGalacticTone(kin) {
    const toneIndex = (kin - 1) % 13;
    return (toneIndex + 1).toString(); // 数字のみを返す (1-13)
}

/**
 * KIN番号からウェーブスペルを取得する
 * @param {number} kin - KIN番号
 * @returns {string} ウェーブスペル
 */
function getWavespell(kin) {
    const toneIndex = (kin - 1) % 13;
    const wsStartKin = kin - toneIndex;
    const wsSealIndex = (wsStartKin - 1) % 20;
    return solarSeals[wsSealIndex];
}

/**
 * 紋章インデックスと音インデックスからKIN番号を逆算する
 * @param {number} sealIndex - 0-19
 * @param {number} toneIndex - 0-12
 * @returns {number} KIN番号 (1-260)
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
 * KIN番号の詳細情報を取得する
 * @param {number} kin - KIN番号
 * @returns {object} KIN詳細情報
 */
function getKinDetails(kin) {
    if (kin < 1 || kin > 260 || !Number.isInteger(kin)) {
        return null;
    }
    
    const solarSeal = getSolarSeal(kin);
    const galacticTone = getGalacticTone(kin);
    const wavespell = getWavespell(kin);
    
    // 関連KINを計算
    const relatedKins = calculateRelatedKins(kin);
    
    return {
        kin: kin,
        solarSeal: solarSeal,
        galacticTone: parseInt(galacticTone), // 銀河の音の数字を返す
        wavespell: wavespell,
        relatedKins: relatedKins
    };
}

// KIN情報データを初期化する
function initKinData() {
    for (let kin = 1; kin <= 260; kin++) {
        const solarSeal = getSolarSeal(kin);
        const galacticTone = getGalacticTone(kin);
        const wavespell = getWavespell(kin);
        
        kin_data[`KIN${kin}`] = {
            "太陽の紋章": solarSeal,
            "銀河の音": galacticTone,
            "ウェーブスペル": wavespell
        };
    }
}

/**
 * 関連するKIN番号を計算する関数群
 */

/**
 * ガイドKINを計算する（銀河の音によってステップ数が決まる）
 * @param {number} kin - KIN番号
 * @returns {string} ガイドKINの太陽の紋章
 */
function calculateGuideKin(kin) {
    const sealIndex = (kin - 1) % 20;
    const tone = ((kin - 1) % 13) + 1;
    
    let guideStep = 0;
    if (tone === 1 || tone === 6 || tone === 11) {
        guideStep = 0; // 自分の紋章と同じ
    } else if (tone === 2 || tone === 7 || tone === 12) {
        guideStep = 12; // 12番目
    } else if (tone === 3 || tone === 8 || tone === 13) {
        guideStep = 4; // 4番目
    } else if (tone === 4 || tone === 9) {
        guideStep = 16; // 16番目
    } else if (tone === 5 || tone === 10) {
        guideStep = 8; // 8番目
    }
    
    const guideSealIndex = (sealIndex + guideStep) % 20;
    return solarSeals[guideSealIndex];
}

/**
 * 反対KINを計算する（背中合わせ・10番違い）
 * @param {number} kin - KIN番号
 * @returns {string} 反対KINの太陽の紋章
 */
function calculateOppositeKin(kin) {
    const sealIndex = (kin - 1) % 20;
    const oppositeSealIndex = (sealIndex + 10) % 20;
    return solarSeals[oppositeSealIndex];
}

/**
 * 神秘KINを計算する（足して261になるKIN番号）
 * @param {number} kin - KIN番号
 * @returns {number} 神秘KIN番号
 */
function calculateMysticalKin(kin) {
    return 261 - kin;
}

/**
 * 類似KINを計算する（足して19になる紋章ペア、同じ音を持つKIN番号）
 * @param {number} kin - KIN番号
 * @returns {number} 類似KIN番号
 */
function calculateSimilarKin1(kin) {
    const sealIndex = (kin - 1) % 20;
    const sealNum = sealIndex + 1; // 1-20
    const toneIndex = (kin - 1) % 13;
    
    let similarSealIndex;
    if (sealNum === 19) {
        similarSealIndex = 19; // 黄色い太陽(20番)
    } else if (sealNum === 20) {
        similarSealIndex = 18; // 青い嵐(19番)
    } else {
        similarSealIndex = (19 - sealNum) - 1;
    }
    
    return getKinBySealAndTone(similarSealIndex, toneIndex);
}

/**
 * 鏡の向こうKINを計算する（足して261になるKIN番号）
 * @param {number} kin - KIN番号
 * @returns {number} 鏡の向こうKIN番号
 */
function calculateMirrorKin(kin) {
    return 261 - kin;
}

/**
 * 絶対反対KINを計算する（KIN番号 ± 130）
 * @param {number} kin - KIN番号
 * @returns {number} 絶対反対KIN番号
 */
function calculateAbsoluteOppositeKin(kin) {
    return kin <= 130 ? kin + 130 : kin - 130;
}

/**
 * 絶対拡張KINかどうかを判定する（19の倍数）
 * @param {number} kin - KIN番号
 * @returns {number|null} 19の倍数の場合はkin、そうでなければnull
 */
function calculateAbsoluteExtendedKin(kin) {
    return kin % 19 === 0 ? kin : null;
}

/**
 * すべての関連KINを計算する
 * @param {number} kin - KIN番号
 * @returns {object} 関連KIN情報
 */
function calculateRelatedKins(kin) {
    if (kin < 1 || kin > 260 || !Number.isInteger(kin)) {
        return null;
    }
    
    const guideSeal = calculateGuideKin(kin);
    const oppositeSeal = calculateOppositeKin(kin);
    const mysticalKin = calculateMysticalKin(kin);
    const similarKin = calculateSimilarKin1(kin);
    const mirrorKin = calculateMirrorKin(kin);
    const absoluteOppositeKin = calculateAbsoluteOppositeKin(kin);
    const absoluteExtendedKin = calculateAbsoluteExtendedKin(kin);
    
    // 紋章を取得
    const mysticalSealIndex = 19 - ((kin - 1) % 20);
    const mysticalSeal = solarSeals[mysticalSealIndex];
    
    const similarSealIndex = (similarKin - 1) % 20;
    const similarSeal = solarSeals[similarSealIndex];
    
    const mirrorSealIndex = (mirrorKin - 1) % 20;
    const mirrorSeal = solarSeals[mirrorSealIndex];
    
    const absoluteOppositeSealIndex = (absoluteOppositeKin - 1) % 20;
    const absoluteOppositeSeal = solarSeals[absoluteOppositeSealIndex];
    
    const isExtended = kin % 19 === 0;
    const absoluteExtendedSeal = isExtended ? solarSeals[(kin - 1) % 20] : null;
    
    return {
        guideKin: {
            solarSeal: guideSeal,
            number: null
        },
        oppositeKin: {
            solarSeal: oppositeSeal,
            number: null
        },
        mysticalKin: {
            solarSeal: mysticalSeal,
            number: mysticalKin
        },
        similarKin1: {
            solarSeal: similarSeal,
            number: similarKin
        },
        mirrorKin: {
            solarSeal: mirrorSeal,
            number: mirrorKin
        },
        absoluteOppositeKin: {
            solarSeal: absoluteOppositeSeal,
            number: absoluteOppositeKin
        },
        absoluteExtendedKin: {
            solarSeal: absoluteExtendedSeal,
            number: absoluteExtendedKin,
            isExtended: isExtended
        }
    };
}

/**
 * KIN番号から可能な生年月日を逆算する（診断者の誕生日の前後10年以内）
 * @param {number} kin - KIN番号
 * @param {number} referenceYear - 基準年（診断者の誕生年）
 * @param {number} count - 取得する日付の数
 * @returns {Array} 可能な生年月日の配列 [{year, month, day}, ...]
 */
function findPossibleBirthDates(kin, referenceYear, count = 3) {
    const possibleDates = [];
    const startYear = Math.max(1910, referenceYear - 10);
    const endYear = Math.min(2065, referenceYear + 10);
    
    // 各年月日の組み合わせをチェック
    for (let year = startYear; year <= endYear; year++) {
        if (!kinTable[year]) continue;
        
        for (let month = 1; month <= 12; month++) {
            if (!kinTable[year][month]) continue;
            
            const baseKin = kinTable[year][month];
            const daysInMonth = getDaysInMonth(year, month);
            
            for (let day = 1; day <= daysInMonth; day++) {
                // KINを計算
                let calculatedKin = baseKin + day;
                
                // うるう年調整（3月のみ）
                if (isLeapYear(year) && month === 3) {
                    calculatedKin += 1;
                }
                
                // 1-260の範囲に正規化
                while (calculatedKin > 260) calculatedKin -= 260;
                while (calculatedKin <= 0) calculatedKin += 260;
                
                // 目的のKINと一致する場合、日付を追加
                if (calculatedKin === kin) {
                    possibleDates.push({year, month, day});
                }
            }
        }
    }
    
    // 結果をランダムに並べ替えて指定数返す
    return shuffleArray(possibleDates).slice(0, count);
}

/**
 * 配列をランダムに並べ替える（Fisher-Yates shuffle）
 * @param {Array} array - 並べ替える配列
 * @returns {Array} シャッフルされた配列
 */
function shuffleArray(array) {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

/**
 * 月の日数を取得
 * @param {number} year - 年
 * @param {number} month - 月
 * @returns {number} 日数
 */
function getDaysInMonth(year, month) {
    if (month === 4 || month === 6 || month === 9 || month === 11) {
        return 30;
    } else if (month === 2) {
        return isLeapYear(year) ? 29 : 28;
    } else {
        return 31;
    }
}

/**
 * 日付を文字列にフォーマット
 * @param {Object} date - {year, month, day}の形式のオブジェクト
 * @returns {string} フォーマットされた日付文字列
 */
function formatDate(date) {
    return `${date.year}年${date.month}月${date.day}日`;
}

// 初期化（すべての関数定義後に実行）
initKinData();
