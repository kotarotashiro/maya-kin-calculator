/**
 * Stage Edition: 鑑定文（lead / message）のテスト（node:test。外部パッケージ・外部接続なし）
 * 実行: node --test "tests/*.test.js"
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;

const FILES = [
    'data/kin-table-1910-1929.js', 'data/kin-table-1930-1949.js', 'data/kin-table-1950-1969.js',
    'data/kin-table-1970-1989.js', 'data/kin-table-1990-2009.js', 'data/kin-table-2010-2029.js',
    'data/kin-table-2030-2065.js', 'data/kin-quotes-260.js', 'data/kin-descriptions.js', 'js/maya-calculator.js',
    'js/stage/stage-contract.js', 'js/stage/stage-maya-copy.js', 'js/stage/adapter-maya.js'
];
FILES.forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }));

const maya = StageEngines.get('maya');
const COPY = StageMayaCopy;
const len = (s) => Array.from(s).length;
/** 句読点・かぎ括弧で区切った上で、a と b に共通する n 字以上の語句（最初の1つ。無ければ ''） */
function sharedPhrase(a, b, n) {
    const A = a.replace(/[、。「」？！]/g, '|'), B = b.replace(/[、。「」？！]/g, '|');
    for (let i = 0; i + n <= A.length; i++) {
        const g = A.slice(i, i + n);
        if (!g.includes('|') && B.includes(g)) return g;
    }
    return '';
}

// 直訳語（頭に付けた言い方）・怖がらせる言葉・断定の予言・AIっぽい言い回し
const NG = [
    '磁気の', '太陰の', '電気の', '自己存在の', '倍音の', '律動の', '共振の', '銀河の', '太陽の', '惑星の', 'スペクトルの', '水晶の', '宇宙の',
    '終わり', '終焉', '闇', '破滅', '滅び', '必ず', '絶対', '魂', '波動', '扉', '紡', '体現', 'という'
];
const NG_RE = new RegExp(NG.join('|'));

test('a) 全260KINで lead / message が揃い、文字数・文体・NG語の規則を守る', () => {
    let min = { lead: 999, message: 999 }, max = { lead: 0, message: 0 };
    for (let kin = 1; kin <= 260; kin++) {
        const c = COPY.build(kin);
        assert.ok(c && c.lead && c.message, `KIN ${kin}: 空`);
        const ll = len(c.lead), ml = len(c.message);
        assert.ok(ll >= 18 && ll <= 34, `KIN ${kin}: lead が ${ll} 字 "${c.lead}"`);
        assert.ok(ml >= 80 && ml <= 130, `KIN ${kin}: message が ${ml} 字`);
        min = { lead: Math.min(min.lead, ll), message: Math.min(min.message, ml) };
        max = { lead: Math.max(max.lead, ll), message: Math.max(max.message, ml) };
        assert.ok(c.lead.endsWith('人'), `KIN ${kin}: lead が「人」で終わらない`);
        assert.ok(c.message.endsWith('。'), `KIN ${kin}: message が「。」で終わらない`);
        const sents = c.message.match(/[^。]+。/g) || [];
        assert.equal(sents.join(''), c.message, `KIN ${kin}: 文の区切りが不正`);
        assert.ok(sents.length >= 2 && sents.length <= 3, `KIN ${kin}: ${sents.length} 文`);
        sents.forEach((s) => assert.ok(/(です|ます|ません|でしょう)。$/.test(s), `KIN ${kin}: です・ます調でない文 "${s}"`));
        [c.lead, c.message].forEach((t) => {
            assert.ok(!NG_RE.test(t), `KIN ${kin}: NG語 "${(NG_RE.exec(t) || [])[0]}" in "${t}"`);
            assert.ok(!/\p{Extended_Pictographic}/u.test(t), `KIN ${kin}: 絵文字`);
            assert.ok(!/[A-Za-z]/.test(t), `KIN ${kin}: 英字`);
        });
        assert.ok(!/(.{4,}).*\1/.test(c.lead.replace(/[、]/g, '')), `KIN ${kin}: lead に同じ言葉の繰り返し "${c.lead}"`);
        assert.equal((c.lead.match(/、/g) || []).length, 1, `KIN ${kin}: lead の読点が1つでない "${c.lead}"`);
        assert.equal(sharedPhrase(c.lead, c.message, 5), '', `KIN ${kin}: lead と message に共通する5字以上の語句 "${sharedPhrase(c.lead, c.message, 5)}"`);
    }
    // 260通りがすべて違う文になる（20 x 13 の組み合わせ）
    const all = Array.from({ length: 260 }, (_, i) => COPY.build(i + 1));
    assert.equal(new Set(all.map((c) => c.lead)).size, 260);
    assert.equal(new Set(all.map((c) => c.message)).size, 260);
    assert.ok(min.lead >= 18 && max.lead <= 34 && min.message >= 80 && max.message <= 130);
});

test('b) 同じ KIN なら同じ文（乱数・時刻を使わない）。紋章・音が KIN_DESCRIPTIONS と一致する', () => {
    for (let kin = 1; kin <= 260; kin++) {
        assert.deepEqual(COPY.build(kin), COPY.build(kin));
        const d = KIN_DESCRIPTIONS[kin];
        assert.equal(COPY.sealOf(kin), d.sealDetail.id, `KIN ${kin}: 紋章`);
        assert.equal(COPY.toneOf(kin), d.tone, `KIN ${kin}: 音`);
        assert.deepEqual(COPY.build(kin, { seal: d.sealDetail.id, tone: d.tone }), COPY.build(kin));
    }
    const src = fs.readFileSync(path.join(ROOT, 'js/stage/stage-maya-copy.js'), 'utf8');
    assert.ok(!/Math\.random|Date\.now|new Date|fetch\(|XMLHttpRequest|document\./.test(src));
    assert.ok(!/calculateKin|KIN_DESCRIPTIONS|KIN_QUOTES_260|isGapKin/.test(src), '演出側は計算エンジンの名前を書かない');
});

test('c) 範囲外の紋章・音は null（落ちない）', () => {
    assert.equal(COPY.build(1, { seal: 0, tone: 1 }), null);
    assert.equal(COPY.build(1, { seal: 21, tone: 1 }), null);
    assert.equal(COPY.build(1, { seal: 1, tone: 14 }), null);
    assert.equal(COPY.build(NaN), null);
    assert.equal(COPY.build('x'), null);
});

test('d) adapter: 1990-08-20（KIN 114）は新しい lead / message を返し、契約に通る。全260KINでも同じ', () => {
    const r = maya.compute({ year: 1990, month: 8, day: 20, leapYearAdjust: true });
    assert.equal(r.key, '114');
    assert.equal(r.title, '白い魔法使い');
    const c = COPY.build(114);
    assert.equal(r.lead, c.lead);
    assert.equal(r.message, c.message);
    assert.notEqual(r.lead, KIN_QUOTES_260[114].title);
    assert.notEqual(r.message, KIN_QUOTES_260[114].quote);
    assert.ok(validateStageResult(r).ok);
    // 全 KIN: 日付から計算した結果の lead / message が build と一致する
    const seen = new Set();
    for (let m = 1; m <= 12; m++) {
        for (let d = 1; d <= new Date(2001, m, 0).getDate(); d++) {
            const x = maya.compute({ year: 2001, month: m, day: d, leapYearAdjust: true });
            assert.ok(validateStageResult(x).ok, `${m}/${d}`);
            assert.equal(x.lead, COPY.build(Number(x.key)).lead);
            assert.equal(x.message, COPY.build(Number(x.key)).message);
            seen.add(x.key);
        }
    }
    assert.equal(seen.size, 260);
});

test('e) adapter: 鑑定文モジュールが無い・失敗する・空のときは従来の quote に戻り、落ちない', () => {
    const saved = globalThis.StageMayaCopy;
    const old = KIN_QUOTES_260[114];
    try {
        delete globalThis.StageMayaCopy;
        let r = maya.compute({ year: 1990, month: 8, day: 20 });
        assert.equal(r.lead, String(old.title));
        assert.equal(r.message, String(old.quote));
        assert.ok(validateStageResult(r).ok);
        globalThis.StageMayaCopy = { build() { throw new Error('boom'); } };
        r = maya.compute({ year: 1990, month: 8, day: 20 });
        assert.equal(r.lead, String(old.title));
        globalThis.StageMayaCopy = { build() { return { lead: '', message: '' }; } };
        r = maya.compute({ year: 1990, month: 8, day: 20 });
        assert.equal(r.message, String(old.quote));
        globalThis.StageMayaCopy = { build() { return null; } };
        assert.equal(maya.compute({ year: 1990, month: 8, day: 20 }).lead, String(old.title));
    } finally { globalThis.StageMayaCopy = saved; }
    assert.equal(maya.compute({ year: 1990, month: 8, day: 20 }).lead, COPY.build(114).lead);
});

test('f) 新規ファイルは500行以内', () => {
    ['js/stage/stage-maya-copy.js', 'tests/stage-maya-copy.test.js'].forEach((f) => {
        const n = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').length;
        assert.ok(n <= 500, `${f} が ${n} 行`);
    });
});
