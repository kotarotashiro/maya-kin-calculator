/**
 * 星巡りの刻: メダリオン表面の文字の当てはめ（chrono-3d-face.js）。偽の 2D コンテキストで、文字が濃紺の円の中に収まるか・長い名前で字が小さくなるかを確かめる。
 * 外部接続なし。実際の見た目は Chrome headless の画像で別に確かめる。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { read } = require('./helpers/chrono-world');

const CX = 512, CY = 512, NAVY = 346; // 下絵の濃紺の円（1024 の絵の中心と半径）

/** 偽の 2D コンテキスト。文字の幅 = 文字数 x (字の大きさ x wk + 字間)。fillText は rec に記録する */
function fakeCtx(rec, wk) {
    return {
        font: '', letterSpacing: '0px', textAlign: '', textBaseline: '', shadowBlur: 0, shadowColor: '', fillStyle: '', imageSmoothingQuality: '',
        measureText(s) { const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(this.font)[1]); const ls = parseFloat(this.letterSpacing) || 0; return { width: Array.from(s).length * (size * wk + ls) }; },
        fillText(text, x, y, maxW) { rec.push({ text, x, y, maxW, size: parseFloat(/(\d+(?:\.\d+)?)px/.exec(this.font)[1]), w: this.measureText(text).width }); },
        createLinearGradient() { return { addColorStop() {} }; },
        drawImage() {}, fillRect() {}, beginPath() {}, arc() {}, fill() {}, save() {}, restore() {}, translate() {}, rotate() {}
    };
}
function world(wk) {
    const rec = [], canvases = [];
    const sb = { document: { createElement: () => { const cv = { width: 0, height: 0, getContext: () => fakeCtx(rec, wk) }; canvases.push(cv); return cv; } }, Image: class {} };
    sb.globalThis = sb;
    vm.createContext(sb);
    vm.runInContext(read('js/stage/themes/chrono-3d-face.js'), sb, { filename: 'chrono-3d-face.js' });
    return { sb, F: sb.StageChronoFace, rec, canvases };
}

test('a) fitBlock: 名前が長いほど字が小さくなる。短い名前は1行・長い名前（8文字）は「い」の後ろで2行', () => {
    const { F } = world(1);
    const g = fakeCtx([], 1);
    const sizes = [3, 4, 5, 6, 7, 8, 10, 14].map((n) => F.fitBlock(g, '星'.repeat(n), 'serif', 700, 560, 196, 124, 40).size);
    // 1行から2行へ切り替わる所（7→8文字）でだけ、2px ほど戻ることがある
    for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] <= sizes[i - 1] + 4, '長くなると大きくならない: ' + sizes.join(','));
    assert.ok(sizes[0] > sizes[sizes.length - 1] * 1.4 && sizes[2] > sizes[4], '短い名前ほど大きく、長い名前ほど小さい: ' + sizes.join(','));
    const short = F.fitBlock(g, '青い手', 'serif', 700, 560, 196, 124, 40);
    assert.equal(short.lines.length, 1);
    const long = F.fitBlock(g, '白い世界の橋渡し', 'serif', 700, 560, 196, 124, 40);
    assert.deepEqual(Array.from(long.lines), ['白い', '世界の橋渡し']);
    assert.ok(long.size >= 70, '8文字でも読める大きさ: ' + long.size);
    const huge = F.fitBlock(g, '長'.repeat(40), 'serif', 700, 560, 196, 124, 40);
    assert.equal(huge.size, 40, '収まらないほど長くても最小サイズの1行で返す（描くとき幅を締める）');
});

test('b) fitLine: 幅に収まる最大サイズ。長いほど小さく、最小サイズを下回らない', () => {
    const { F } = world(1);
    const g = fakeCtx([], 1);
    const a = F.fitLine(g, '宇宙の音', 'serif', 700, 300, 54, 26), b = F.fitLine(g, 'スペクトルの音', 'serif', 700, 300, 54, 26), c = F.fitLine(g, 'あ'.repeat(40), 'serif', 700, 300, 54, 26);
    assert.ok(a.size === 54 && b.size < a.size && b.size >= 26);
    assert.equal(c.size, 26);
});

test('c) 表面の文字は全部、濃紺の円（半径 346）の中に収まる。いちばん長い名前・音でも。画像が無くても描ける', () => {
    const cases = [
        ['KIN 247', '青い手', '宇宙の音'], ['KIN 206', '白い世界の橋渡し', 'スペクトルの音'], ['KIN 186', '白い世界の橋渡し', '自己存在の音'],
        ['KIN 260', '黄色い宇宙の戦士', 'スペクトルの音'], ['KIN 1', '赤い蛇', '磁気の音'], ['KIN 999', '長'.repeat(14), '音'.repeat(14)]
    ];
    for (const wk of [0.95, 1.05]) { // 字幅の見積もりを変えても収まる
        for (const [badge, title, subtitle] of cases) {
            for (const img of [{}, null]) {
                const { F, rec, canvases } = world(wk);
                const reg = [];
                const cv = F.drawFront(img, { badge, title, subtitle }, reg);
                assert.equal(cv.width, 1024); assert.equal(cv.height, 1024);
                assert.ok(reg.includes(cv), '作った canvas は reg に入る（後始末で 0x0 にする）');
                assert.ok(canvases.length === 1);
                const texts = rec.map((r) => r.text);
                assert.ok(texts.includes(badge) && texts.includes(subtitle), '番号と音を描く');
                assert.equal(texts.join('').includes(title), true, '名前（2行なら続けて）を描く');
                rec.forEach((r) => {
                    const w = Math.min(r.w, r.maxW || r.w), h = r.size * 0.55;
                    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
                        const d = Math.hypot(r.x + sx * w / 2 - CX, r.y + sy * h - CY);
                        assert.ok(d <= NAVY, `${title}/${subtitle} wk=${wk}: 「${r.text}」の角が円の外（${d.toFixed(0)}）`);
                    });
                });
            }
        }
    }
});

test('d) 上から バッジ → 名前 → 音 の順に並び、重ならない', () => {
    const { F, rec } = world(1);
    F.drawFront({}, { badge: 'KIN 206', title: '白い世界の橋渡し', subtitle: 'スペクトルの音' }, []);
    const ys = rec.map((r) => r.y);
    assert.ok(ys.every((y, i) => i === 0 || y > ys[i - 1]), '上から下へ: ' + ys.join(','));
    for (let i = 1; i < rec.length; i++) assert.ok(rec[i].y - rec[i].size * 0.5 > rec[i - 1].y + rec[i - 1].size * 0.4, '行が重ならない: ' + rec[i - 1].text + ' / ' + rec[i].text);
});
