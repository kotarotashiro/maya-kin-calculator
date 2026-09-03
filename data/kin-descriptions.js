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

// 紋章と音からKIN番号を逆算するヘルパー関数
function getKinBySealAndTone(sealIndex, toneIndex) {
    for (let k = 1; k <= 260; k++) {
        if ((k - 1) % 20 === sealIndex && (k - 1) % 13 === toneIndex) {
            return k;
        }
    }
    return null;
}

// KIN情報を初期化する
for (let kin = 1; kin <= 260; kin++) {
    // 太陽の紋章を計算 (0-19)
    const sealIndex = (kin - 1) % 20;
    const solarSeal = solarSeals[sealIndex];
    const sealNum = sealIndex + 1; // 1-20
    
    // 銀河の音を計算 (0-12, 1-13)
    const toneIndex = (kin - 1) % 13;
    const tone = toneIndex + 1; // 1-13
    const galacticTone = galacticTones[toneIndex];
    
    // ウェーブスペルを計算（そのKINが属する13日サイクルの音1の日の太陽の紋章）
    const wsStartKin = kin - toneIndex;
    const wsSealIndex = (wsStartKin - 1) % 20;
    const wavespellSeal = solarSeals[wsSealIndex];
    
    // ガイドKINを計算（銀河の音によってステップ数が決まる）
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
    const guideSeal = solarSeals[guideSealIndex];
    
    // 反対KINを計算（紋章番号が10番違い・背中合わせ）
    const oppositeSealIndex = (sealIndex + 10) % 20;
    const oppositeSeal = solarSeals[oppositeSealIndex];
    
    // 神秘KINを計算（足して21になる紋章ペア。KIN番号なら足して261）
    const mysticalKin = 261 - kin;
    const mysticalSealIndex = 19 - sealIndex; // 1番(index 0)なら20番(index 19)
    const mysticalSeal = solarSeals[mysticalSealIndex];
    
    // 類似KINを計算（足して19になる紋章ペア。19番青い嵐と20番黄色い太陽はペア）
    let similarSealIndex;
    if (sealNum === 19) {
        similarSealIndex = 19; // 黄色い太陽(20番)
    } else if (sealNum === 20) {
        similarSealIndex = 18; // 青い嵐(19番)
    } else {
        similarSealIndex = (19 - sealNum) - 1;
    }
    const similarSeal = solarSeals[similarSealIndex];
    const similarKin = getKinBySealAndTone(similarSealIndex, toneIndex);
    
    // 鏡の向こうKINを計算（足して261になるKINナンバー）
    const mirrorKin = 261 - kin;
    const mirrorSealIndex = (mirrorKin - 1) % 20;
    const mirrorSeal = solarSeals[mirrorSealIndex];
    const mirrorTone = (mirrorKin - 1) % 13 + 1;
    
    // 絶対反対KINを計算（KIN番号 ± 130）
    const absoluteOppositeKin = kin <= 130 ? kin + 130 : kin - 130;
    const absoluteOppositeSealIndex = (absoluteOppositeKin - 1) % 20;
    const absoluteOppositeSeal = solarSeals[absoluteOppositeSealIndex];
    const absoluteOppositeTone = (absoluteOppositeKin - 1) % 13 + 1;
    
    // 絶対拡張KINを計算（19の倍数）
    const isExtended = kin % 19 === 0;
    
    // KIN情報をデータベースに追加
    KIN_DESCRIPTIONS[kin] = {
        number: kin,
        name: solarSeal,
        tone: tone, // 銀河の音を数字で表記（1-13）
        wavespell: wavespellSeal,
        guideKin: {
            solarSeal: guideSeal,
            tone: null,
            number: null
        },
        oppositeKin: {
            solarSeal: oppositeSeal,
            tone: null,
            number: null
        },
        mysticalKin: {
            number: mysticalKin,
            solarSeal: mysticalSeal,
            tone: (mysticalKin - 1) % 13 + 1
        },
        similarKin1: {
            number: similarKin,
            solarSeal: similarSeal,
            tone: tone
        },
        mirrorKin: {
            number: mirrorKin,
            solarSeal: mirrorSeal,
            tone: mirrorTone
        },
        absoluteOppositeKin: {
            number: absoluteOppositeKin,
            solarSeal: absoluteOppositeSeal,
            tone: absoluteOppositeTone
        },
        absoluteExtendedKin: {
            number: isExtended ? kin : null,
            isExtended: isExtended,
            solarSeal: isExtended ? solarSeal : null,
            tone: isExtended ? tone : null
        }
    };
}
