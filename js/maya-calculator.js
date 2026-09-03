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
    const wavespellNumber = Math.floor((kin - 1) / 13) + 1;
    const wavespellSeal = solarSeals[(wavespellNumber - 1) % 20];
    return wavespellSeal;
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
        const wavespellNumber = Math.floor((kin - 1) / 13) + 1;
        const wavespellSeal = solarSeals[(wavespellNumber - 1) % 20];
        
        kin_data[`KIN${kin}`] = {
            "太陽の紋章": solarSeal,
            "銀河の音": galacticTone,
            "ウェーブスペル": wavespellSeal
        };
    }
}

/**
 * 関連するKIN番号を計算する関数群
 */

/**
 * ガイドKINを計算する
 * @param {number} kin - KIN番号
 * @returns {string} ガイドKINの太陽の紋章
 */
function calculateGuideKin(kin) {
    // 太陽の紋章のインデックス (1-20)
    const sealNumber = ((kin - 1) % 20) + 1;
    
    // 次の紋章のインデックス（現在のインデックス+1、20を超えたら1に戻る）
    const nextSealIndex = (sealNumber % 20) + 1;
    // 次の紋章から数えて4番目の紋章のインデックス
    const guideSealIndex = ((nextSealIndex + 3) % 20) + 1;
    
    // ガイドKINの太陽の紋章を返す
    return solarSeals[guideSealIndex - 1];
}

/**
 * 反対KINを計算する
 * @param {number} kin - KIN番号
 * @returns {string} 反対KINの太陽の紋章
 */
function calculateOppositeKin(kin) {
    // 太陽の紋章のインデックス (1-20)
    const sealNumber = ((kin - 1) % 20) + 1;
    
    // 自分の太陽の紋章から数えて11番目の紋章を計算
    const oppositeSealIndex = ((sealNumber + 10) % 20) + 1;
    
    // 反対KINの太陽の紋章を返す
    return solarSeals[oppositeSealIndex - 1];
}

/**
 * 神秘KINを計算する
 * @param {number} kin - KIN番号
 * @returns {number} 神秘KIN番号
 */
function calculateMysticalKin(kin) {
    // 太陽の紋章のインデックス (1-20)を取得
    const sealNumber = ((kin - 1) % 20) + 1;
    
    // 神秘KINの太陽の紋章の番号 = 21 - 元の太陽の紋章の番号
    const mysticalSealNumber = 21 - sealNumber;
    
    // 神秘KINの太陽の紋章のインデックス (1-20)
    const mysticalSealIndex = (mysticalSealNumber % 20) + 1;
    
    // 銀河の音のインデックス (0-12)
    const toneIndex = (kin - 1) % 13;
    
    // 新しいKIN番号を計算（銀河の音は保持）
    let mysticalKin = toneIndex * 20 + mysticalSealIndex - 1;
    
    // 1-260の範囲に正規化
    while (mysticalKin > 260) mysticalKin -= 260;
    while (mysticalKin <= 0) mysticalKin += 260;
    
    return mysticalKin;
}

/**
 * 類似KIN1を計算する (同じ太陽の紋章、異なる銀河の音)
 * @param {number} kin - KIN番号
 * @returns {number} 類似KIN1番号
 */
function calculateSimilarKin1(kin) {
    // 太陽の紋章のインデックス (1-20)
    const sealNumber = ((kin - 1) % 20) + 1;
    // 銀河の音のインデックス (0-12)
    const toneIndex = (kin - 1) % 13;
    
    // 類似KIN1: 同じ太陽の紋章、銀河の音+5 (mod 13)
    const similarToneIndex = (toneIndex + 5) % 13;
    
    // KIN番号に変換
    let similarKin = similarToneIndex * 20 + sealNumber - 1;
    return similarKin > 260 ? similarKin - 260 : similarKin;
}

/**
 * 類似KIN2を計算する (同じ太陽の紋章、異なる銀河の音)
 * @param {number} kin - KIN番号
 * @returns {number} 類似KIN2番号
 */
function calculateSimilarKin2(kin) {
    // 太陽の紋章のインデックス (1-20)
    const sealNumber = ((kin - 1) % 20) + 1;
    // 銀河の音のインデックス (0-12)
    const toneIndex = (kin - 1) % 13;
    
    // 類似KIN2: 同じ太陽の紋章、銀河の音+9 (mod 13)
    const similarToneIndex = (toneIndex + 9) % 13;
    
    // KIN番号に変換
    let similarKin = similarToneIndex * 20 + sealNumber - 1;
    return similarKin > 260 ? similarKin - 260 : similarKin;
}

/**
 * 鏡の向こうKINを計算する
 * @param {number} kin - KIN番号
 * @returns {number} 鏡の向こうKIN番号
 */
function calculateMirrorKin(kin) {
    // 太陽の紋章のインデックス (1-20)
    const sealNumber = ((kin - 1) % 20) + 1;
    // 銀河の音のインデックス (0-12)
    const toneIndex = (kin - 1) % 13;
    
    // 鏡の向こうKIN: 太陽の紋章の反対側 (20-sealNumber)、同じ銀河の音
    const mirrorSealIndex = 20 - sealNumber + 1;
    
    // KIN番号に変換
    return (toneIndex * 20 + mirrorSealIndex - 1);
}

/**
 * 絶対反対KINを計算する
 * @param {number} kin - KIN番号
 * @returns {number} 絶対反対KIN番号
 */
function calculateAbsoluteOppositeKin(kin) {
    // 旧ロジックでの反対KINを計算
    const wavespellPosition = (kin - 1) % 13;
    const wavespellStart = kin - wavespellPosition;
    const oldOppositeKin = wavespellStart + 12 - wavespellPosition;
    
    // 絶対反対KINは神秘KINの反対KIN
    return 261 - oldOppositeKin;
}

/**
 * 絶対拡張KINを計算する
 * @param {number} kin - KIN番号
 * @returns {number} 絶対拡張KIN番号
 */
function calculateAbsoluteExtendedKin(kin) {
    // 絶対拡張KINは神秘KINの鏡の向こうKIN
    return calculateMirrorKin(calculateMysticalKin(kin));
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
    
    // ガイドKINを計算（すべての銀河の音に同じロジックを適用）
    const guideSeal = calculateGuideKin(kin);
    
    // 反対KINを計算
    const oppositeSeal = calculateOppositeKin(kin);
    
    const mysticalKin = calculateMysticalKin(kin);
    const similarKin1 = calculateSimilarKin1(kin);
    const similarKin2 = calculateSimilarKin2(kin);
    const mirrorKin = calculateMirrorKin(kin);
    
    const absoluteOppositeKin = calculateAbsoluteOppositeKin(kin);
    const absoluteExtendedKin = calculateAbsoluteExtendedKin(kin);
    
    // 神秘KINの太陽の紋章を取得
    const mysticalSealNumber = ((mysticalKin - 1) % 20) + 1;
    const mysticalSeal = solarSeals[mysticalSealNumber - 1];
    
    // 類似KIN1の太陽の紋章を取得
    const similarKin1SealNumber = ((similarKin1 - 1) % 20) + 1;
    const similarKin1Seal = solarSeals[similarKin1SealNumber - 1];
    
    // 類似KIN2の太陽の紋章を取得
    const similarKin2SealNumber = ((similarKin2 - 1) % 20) + 1;
    const similarKin2Seal = solarSeals[similarKin2SealNumber - 1];
    
    // 鏡の向こうKINの太陽の紋章を取得
    const mirrorKinSealNumber = ((mirrorKin - 1) % 20) + 1;
    const mirrorKinSeal = solarSeals[mirrorKinSealNumber - 1];
    
    // 絶対反対KINの太陽の紋章を取得
    const absoluteOppositeKinSealNumber = ((absoluteOppositeKin - 1) % 20) + 1;
    const absoluteOppositeKinSeal = solarSeals[absoluteOppositeKinSealNumber - 1];
    
    // 絶対拡張KINの太陽の紋章を取得
    const absoluteExtendedKinSealNumber = ((absoluteExtendedKin - 1) % 20) + 1;
    const absoluteExtendedKinSeal = solarSeals[absoluteExtendedKinSealNumber - 1];
    
    return {
        guideKin: {
            solarSeal: guideSeal,
            number: null  // KIN番号は不要だが、オブジェクト構造を統一するために追加
        },
        oppositeKin: {
            solarSeal: oppositeSeal,
            number: null  // KIN番号は不要だが、オブジェクト構造を統一するために追加
        },
        mysticalKin: {
            solarSeal: mysticalSeal,
            number: mysticalKin
        },
        similarKin1: {
            solarSeal: similarKin1Seal,
            number: similarKin1
        },
        similarKin2: {
            solarSeal: similarKin2Seal,
            number: similarKin2
        },
        mirrorKin: {
            solarSeal: mirrorKinSeal,
            number: mirrorKin
        },
        absoluteOppositeKin: {
            solarSeal: absoluteOppositeKinSeal,
            number: absoluteOppositeKin
        },
        absoluteExtendedKin: {
            solarSeal: absoluteExtendedKinSeal,
            number: absoluteExtendedKin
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
