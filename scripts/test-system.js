const path = require('path');

// ブラウザ環境のシミュレーション（window/global）
global.window = global;

console.log("=== Loading all data and calculator scripts ===");

const fs = require('fs');
const vm = require('vm');

const filesToLoad = [
    'data/kin-table-1910-1929.js',
    'data/kin-table-1930-1949.js',
    'data/kin-table-1950-1969.js',
    'data/kin-table-1970-1989.js',
    'data/kin-table-1990-2009.js',
    'data/kin-table-2010-2029.js',
    'data/kin-table-2030-2065.js',
    'data/kin-quotes-260.js',
    'data/kin-descriptions.js',
    'data/kin-compatibility.js',
    'data/kin-cycles.js',
    'js/maya-calculator.js',
    'data/kin-daily.js'
];

filesToLoad.forEach(file => {
    const code = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    vm.runInThisContext(code, { filename: file });
});

let errors = 0;

function assert(condition, message) {
    if (!condition) {
        console.error("FAIL:", message);
        errors++;
    }
}

// 1. KIN 1〜260の全データ検証
console.log("1. Checking KIN 1 to 260 descriptions and quotes...");
for (let k = 1; k <= 260; k++) {
    const desc = KIN_DESCRIPTIONS[k];
    const quote = KIN_QUOTES_260[k];

    assert(desc, `KIN_DESCRIPTIONS[${k}] exists`);
    assert(quote, `KIN_QUOTES_260[${k}] exists`);
    if (!desc || !quote) continue;

    assert(desc.number === k, `KIN ${k} number matches`);
    assert(desc.name, `KIN ${k} seal name exists: ${desc.name}`);
    assert(desc.tone >= 1 && desc.tone <= 13, `KIN ${k} tone is valid: ${desc.tone}`);
    assert(desc.wavespell, `KIN ${k} wavespell exists: ${desc.wavespell}`);
    assert(desc.sealDetail, `KIN ${k} sealDetail exists`);
    assert(desc.toneDetail, `KIN ${k} toneDetail exists`);
    assert(quote.quote, `KIN ${k} quote exists: ${quote.quote}`);
    assert(quote.castle && quote.castle.name, `KIN ${k} castle exists: ${quote.castle ? quote.castle.name : 'null'}`);
}

// 2. 20紋章の新フィールド検証
console.log("2. Checking 20 Solar Seals rich fields...");
const sealNames = Object.keys(SOLAR_SEALS_DATA);
assert(sealNames.length === 20, `20 seals defined (found ${sealNames.length})`);
sealNames.forEach(name => {
    const s = SOLAR_SEALS_DATA[name];
    assert(s.cosmicSymbol, `Seal ${name} has cosmicSymbol`);
    assert(s.metaphor, `Seal ${name} has metaphor`);
    assert(s.light, `Seal ${name} has light`);
    assert(s.shadow, `Seal ${name} has shadow`);
    assert(s.excess, `Seal ${name} has excess`);
    assert(s.deficiency, `Seal ${name} has deficiency`);
    assert(s.prescription, `Seal ${name} has prescription`);
    assert(s.oneLiner, `Seal ${name} has oneLiner`);
    assert(s.polarity, `Seal ${name} has polarity`);
});

// 3. 13音の新フィールド検証
console.log("3. Checking 13 Galactic Tones rich fields...");
for (let t = 1; t <= 13; t++) {
    const tone = TONES_DATA[t];
    assert(tone, `Tone ${t} exists`);
    assert(tone.cosmicRhythm, `Tone ${t} has cosmicRhythm`);
    assert(tone.soundMetaphor, `Tone ${t} has soundMetaphor`);
    assert(tone.question, `Tone ${t} has question`);
    assert(tone.stage, `Tone ${t} has stage`);
    assert(tone.light, `Tone ${t} has light`);
    assert(tone.shadow, `Tone ${t} has shadow`);
}

// 4. GAPキン判定検証
console.log("4. Checking GAP KINs...");
let gapCount = 0;
for (let k = 1; k <= 260; k++) {
    if (isGapKin(k)) gapCount++;
}
assert(gapCount === 52, `GAP KIN count is exactly 52 (found ${gapCount})`);
assert(isGapKin(1) === true, "KIN 1 is GAP kin");
assert(isGapKin(2) === false, "KIN 2 is not GAP kin");
assert(isGapKin(106) === true, "KIN 106 is GAP kin");
assert(isGapKin(260) === true, "KIN 260 is GAP kin");

// 5. 人生の城＆年回りバイオリズム検証
console.log("5. Checking Life Castles and Yearly Cycles...");
assert(getLifeCastle(5).name.includes("第1の城"), "Age 5 is Castle 1");
assert(getLifeCastle(20).name.includes("第2の城"), "Age 20 is Castle 2");
assert(getLifeCastle(30).name.includes("第3の城"), "Age 30 is Castle 3");
assert(getLifeCastle(45).name.includes("第4の城"), "Age 45 is Castle 4");
assert(getLifeCastle(55).name.includes("大還暦"), "Age 55 is Return / Castle 1");

const cycle1995 = calculateYearlyCycle(1995, 8, 15, 2026);
assert(cycle1995, "calculateYearlyCycle returned result");
assert(cycle1995.yearlyKin, "yearlyKin exists");
assert(cycle1995.lifeCastle, "lifeCastle exists");
assert(cycle1995.age === 31, "Age 31 calculated");

// 6. デイリー情報取得検証
console.log("6. Checking Daily Maya Info...");
const daily = getDailyMayaInfo(new Date(2026, 8, 9)); // 2026-09-09
assert(daily, "Daily info generated");
assert(daily.kinNumber >= 1 && daily.kinNumber <= 260, `Daily KIN valid: ${daily.kinNumber}`);
assert(daily.plasma, "Daily plasma exists");
assert(daily.kinQuote, "Daily quote exists");
assert(daily.plasma.metaphor, "Daily plasma metaphor exists");

console.log("\n==========================================");
if (errors === 0) {
    console.log("SUCCESS! All test assertions passed with 0 errors.");
} else {
    console.error(`FAILED with ${errors} errors.`);
    process.exit(1);
}
