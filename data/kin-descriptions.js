/**
 * マヤ暦KIN説明データ
 * KIN番号に対応する太陽の紋章、銀河の音、ウェイブスペル等の情報
 */

// 太陽の紋章（20種類）
const solarSeals = [
    "赤い竜", "白い風", "青い夜", "黄色い種", "赤い蛇",
    "白い世界の橋渡し", "青い手", "黄色い星", "赤い月", "白い犬",
    "青い猿", "黄色い人", "赤い空歩く人", "白い魔法使い", "青い鷲",
    "黄色い戦士", "赤い地球", "白い鏡", "青い嵐", "黄色い太陽"
];

// 銀河の音（13種類）
const galacticTones = [
    "磁気の", "極性の", "電気の", "自己存在の", "倍音の",
    "律動の", "共振の", "銀河の", "太陽の", "惑星の",
    "スペクトルの", "水晶の", "宇宙の"
];

// うるう年リスト
const leapYears = [
    1912, 1916, 1920, 1924, 1928, 1932, 1936, 1940, 1944, 1948,
    1952, 1956, 1960, 1964, 1968, 1972, 1976, 1980, 1984, 1988,
    1992, 1996, 2000, 2004, 2008, 2012, 2016, 2020, 2024, 2028,
    2032, 2036, 2040, 2044, 2048, 2052, 2056, 2060, 2064
];

// KIN番号を計算する関数
function getKinNumber(year, month, day, leapYearAdjust = false) {
    try {
        // 年と月が有効範囲内かチェック
        if (!kinTable[year] || !kinTable[year][month]) {
            throw new Error(`無効な年月です: ${year}年${month}月`);
        }

        // 基準KIN値を取得
        let baseKin = kinTable[year][month];
        
        // 日付を加算
        let kin = baseKin + day;
        
        // うるう年調整
        if (leapYearAdjust && isLeapYear(year) && month === 3) {
            kin += 1;
        }
        
        // 1-260の範囲に正規化
        while (kin > 260) {
            kin -= 260;
        }
        
        while (kin <= 0) {
            kin += 260;
        }
        
        return kin;
    } catch (error) {
        console.error("KIN計算エラー:", error);
        throw error;
    }
}

// KIN情報データベース
const KIN_DESCRIPTIONS = {};

// KIN情報を初期化する
for (let kin = 1; kin <= 260; kin++) {
    // 太陽の紋章を計算
    const sealIndex = (kin - 1) % 20;
    const solarSeal = solarSeals[sealIndex];
    
    // 銀河の音を計算
    const toneIndex = (kin - 1) % 13;
    const tone = toneIndex + 1; // 銀河の音 (1-13)
    const galacticTone = galacticTones[toneIndex];
    
    // ウェーブスペルを計算
    const wavespellNumber = Math.floor((kin - 1) / 13) + 1;
    const wavespellSeal = solarSeals[(wavespellNumber - 1) % 20];
    
    // ガイドKINを計算（すべての銀河の音に同じロジック）
    // 次の紋章のインデックス（現在のインデックス+1、20を超えたら0に戻る）
    const nextSealIndex = (sealIndex + 1) % 20;
    // 次の紋章から数えて4番目の紋章のインデックス
    const guideSealIndex = (nextSealIndex + 3) % 20;
    const guideSeal = solarSeals[guideSealIndex];
    const guideTone = (toneIndex + 4) % 13 + 1;
    const guideKin = guideSealIndex + 1 + (guideTone - 1) * 20;
    
    // 反対KINを計算
    // 自分の太陽の紋章から数えて11番目の紋章を計算
    const oppositeSealIndex = (sealIndex + 10) % 20;
    const oppositeSeal = solarSeals[oppositeSealIndex];
    const oppositeTone = (toneIndex + 11) % 13 + 1;
    const oppositeKin = oppositeSealIndex + 1 + (oppositeTone - 1) * 20;
    
    // 神秘KINを計算
    const mysticalKin = 261 - kin;
    
    // 類似KIN1を計算
    let similarKin1 = kin + 5;
    while (similarKin1 > 260) similarKin1 -= 260;
    
    // 鏡の向こうKINを計算
    const mirrorSealIndex = (19 - sealIndex) % 20;
    const mirrorKin = (toneIndex * 20) + mirrorSealIndex + 1;
    
    // 絶対反対KINを計算（旧ロジックを維持）
    const wavespellPosition = (kin - 1) % 13;
    const wavespellStart = kin - wavespellPosition;
    const oldOppositeKin = wavespellStart + 12 - wavespellPosition;
    const absoluteOppositeKin = 261 - oldOppositeKin;
    
    // 絶対拡張KINを計算
    const absoluteExtendedKin = 261 - mysticalKin;
    
    // KIN情報をデータベースに追加
    KIN_DESCRIPTIONS[kin] = {
        number: kin,
        name: solarSeal,
        tone: tone, // 銀河の音を数字で表記（1-13）
        wavespell: wavespellSeal,
        guideKin: {
            solarSeal: guideSeal,
            tone: null, // ガイドKINは太陽の紋章のみを使用
            number: null
        },
        oppositeKin: {
            solarSeal: oppositeSeal,
            tone: null, // 反対KINは太陽の紋章のみを使用
            number: null
        },
        mysticalKin: {
            number: mysticalKin,
            solarSeal: solarSeals[(mysticalKin - 1) % 20],
            tone: (mysticalKin - 1) % 13 + 1
        },
        similarKin1: {
            number: similarKin1,
            solarSeal: solarSeals[(similarKin1 - 1) % 20],
            tone: (similarKin1 - 1) % 13 + 1
        },
        mirrorKin: {
            number: mirrorKin,
            solarSeal: solarSeals[(mirrorKin - 1) % 20],
            tone: (mirrorKin - 1) % 13 + 1
        },
        absoluteOppositeKin: {
            number: absoluteOppositeKin,
            solarSeal: solarSeals[(absoluteOppositeKin - 1) % 20],
            tone: (absoluteOppositeKin - 1) % 13 + 1
        },
        absoluteExtendedKin: {
            number: absoluteExtendedKin,
            solarSeal: solarSeals[(absoluteExtendedKin - 1) % 20],
            tone: (absoluteExtendedKin - 1) % 13 + 1
        }
    };
}
