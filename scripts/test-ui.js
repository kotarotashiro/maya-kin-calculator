const fs = require('fs');
const path = require('path');
const vm = require('vm');

console.log("=== Testing DOM and UI Controller ===");

// 簡易DOM環境のモック
const domElements = {};
function createMockElement(id, tag = 'div') {
    return {
        id: id,
        tagName: tag.toUpperCase(),
        innerHTML: '',
        textContent: '',
        value: '',
        style: {},
        classList: {
            classes: new Set(),
            add(c) { this.classes.add(c); },
            remove(c) { this.classes.delete(c); },
            contains(c) { return this.classes.has(c); }
        },
        attributes: {},
        getAttribute(name) { return this.attributes[name] || ''; },
        setAttribute(name, val) { this.attributes[name] = val; },
        appendChild(child) {},
        addEventListener(event, handler) {
            this.listeners = this.listeners || {};
            this.listeners[event] = this.listeners[event] || [];
            this.listeners[event].push(handler);
        },
        click() {
            if (this.listeners && this.listeners['click']) {
                this.listeners['click'].forEach(fn => fn({ preventDefault() {} }));
            }
        },
        querySelectorAll(selector) { return []; },
        querySelector(selector) {
            return createMockElement('sub', 'div');
        }
    };
}

const mockDoc = {
    addEventListener(event, handler) {
        if (event === 'DOMContentLoaded') this.domReady = handler;
    },
    getElementById(id) {
        if (!domElements[id]) {
            domElements[id] = createMockElement(id, id.includes('btn') ? 'button' : id.includes('input') || id.includes('select') ? 'select' : 'div');
        }
        return domElements[id];
    },
    querySelectorAll(selector) {
        return [];
    },
    createElement(tag) {
        return createMockElement('created-' + Math.random(), tag);
    },
    body: createMockElement('body', 'body')
};

mockDoc.body.appendChild = function() {};
mockDoc.body.removeChild = function() {};

// グローバルコンテキストに設定
global.window = global;
global.document = mockDoc;
global.localStorage = {
    getItem(k) { return null; },
    setItem(k, v) {}
};
global.alert = function(msg) { console.log("Alert called:", msg); };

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
    'data/kin-daily.js',
    'js/share-card.js',
    'js/ui-controller.js'
];

filesToLoad.forEach(file => {
    const code = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    vm.runInThisContext(code, { filename: file });
});

console.log("Scripts loaded. Triggering DOMContentLoaded...");
// セレクトボックスに初期値をセット
mockDoc.getElementById('user-year').value = '1995';
mockDoc.getElementById('user-month').value = '8';
mockDoc.getElementById('user-day').value = '15';
mockDoc.getElementById('cycle-target-year').value = '2026';
mockDoc.getElementById('partner-year').value = '1996';
mockDoc.getElementById('partner-month').value = '5';
mockDoc.getElementById('partner-day').value = '20';

if (mockDoc.domReady) {
    mockDoc.domReady();
}

console.log("Testing diagnosePersonalKin()...");
diagnosePersonalKin();
const personalHtml = mockDoc.getElementById('personal-result-area').innerHTML;
console.log("Personal result HTML length:", personalHtml.length);
if (personalHtml.includes("魂の刻印メッセージ") &&
    personalHtml.includes("三位一体のソウルシンセシス") &&
    personalHtml.includes("光の働き") &&
    personalHtml.includes("影の出方")) {
    console.log("PASS: Personal result contains all new sections!");
} else {
    console.error("FAIL: Personal result missing sections");
    process.exit(1);
}

console.log("Testing diagnoseCompatibility()...");
diagnoseCompatibility();
const compatHtml = mockDoc.getElementById('compatibility-result-area').innerHTML;
console.log("Compatibility HTML length:", compatHtml.length);
if (compatHtml.length > 50) {
    console.log("PASS: Compatibility result rendered!");
} else {
    console.error("FAIL: Compatibility rendering failed");
    process.exit(1);
}

console.log("Testing diagnoseYearlyCycle()...");
diagnoseYearlyCycle();
const cycleHtml = mockDoc.getElementById('cycle-result-area').innerHTML;
console.log("Cycle result HTML length:", cycleHtml.length);
if (cycleHtml.includes("52年の大周期：人生の城")) {
    console.log("PASS: Cycle result contains Life Castle!");
} else {
    console.error("FAIL: Cycle result missing Life Castle");
    process.exit(1);
}

console.log("Testing renderDailyMayaInfo()...");
renderDailyMayaInfo();
const dailyHtml = mockDoc.getElementById('daily-result-area').innerHTML;
console.log("Daily result HTML length:", dailyHtml.length);
if (dailyHtml.includes("今日の放射プラズマ") && dailyHtml.includes("今日の内省の問いかけ")) {
    console.log("PASS: Daily result contains plasma and inquiry!");
} else {
    console.error("FAIL: Daily result missing plasma or inquiry");
    process.exit(1);
}

console.log("\nALL UI & CONTROLLER TESTS PASSED!");
