/**
 * Stage Edition のテスト（node:test。外部パッケージ・外部接続なし）
 * 実行: node --test tests/
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;

const DATA = [
    'data/kin-table-1910-1929.js', 'data/kin-table-1930-1949.js', 'data/kin-table-1950-1969.js',
    'data/kin-table-1970-1989.js', 'data/kin-table-1990-2009.js', 'data/kin-table-2010-2029.js',
    'data/kin-table-2030-2065.js', 'data/kin-quotes-260.js', 'data/kin-descriptions.js', 'js/maya-calculator.js'
];
const STAGE = [
    'js/stage/stage-contract.js', 'js/stage/stage-maya-copy.js', 'js/stage/adapter-maya.js', 'js/stage/stage-audio.js', 'js/stage/stage-sounds.js',
    'js/stage/stage-effects.js', 'js/stage/themes/chrono.js', 'js/stage/themes/tarot.js', 'js/stage/themes/wamodern.js',
    'js/stage/themes/pop.js', 'js/stage/themes/fever.js'
];
// テーマ・音・演出の読み込みは DOM なしでできること（登録時に DOM を触らない）
[...DATA, ...STAGE].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }));

const maya = StageEngines.get('maya');
const input = (y, m, d, leap) => ({ year: y, month: m, day: d, leapYearAdjust: leap });

test('a) StageResult が契約を満たし、key が calculateKin と一致する', () => {
    const samples = [[1990, 5, 15], [1985, 3, 10], [2012, 12, 21], [1910, 1, 1], [2065, 12, 31], [2000, 2, 29], [1975, 11, 2]];
    for (const [y, m, d] of samples) {
        const r = maya.compute(input(y, m, d, true));
        const chk = validateStageResult(r);
        assert.ok(chk.ok, `${y}-${m}-${d}: ${chk.errors.join(',')}`);
        assert.equal(r.key, String(calculateKin(y, m, d, true)));
        assert.equal(r.badge, 'KIN ' + r.key);
        assert.equal(r.engine, 'maya');
    }
    // 外部の確かな値（ドリームスペル: 2012-12-21 = KIN 207 青い水晶の手、1990-05-15 = KIN 17）
    assert.equal(maya.compute(input(2012, 12, 21, true)).key, '207');
    assert.equal(maya.compute(input(1990, 5, 15, true)).key, '17');
    assert.equal(maya.compute(input(2012, 12, 21, true)).title, '青い手');
    // うるう年調整の既定は ON
    const noFlag = maya.compute({ year: 2000, month: 3, day: 1 });
    assert.equal(noFlag.key, String(calculateKin(2000, 3, 1, true)));
    // 文字列入力（フォーム由来）でも動く
    assert.equal(maya.compute({ year: '1990', month: '5', day: '15', leapYearAdjust: true }).key, '17');
});

test('b) KIN 1〜260 すべてでレア度の規則どおりに作れる', () => {
    const byKin = {};
    for (let y = 1910; y <= 2065; y++) {
        for (const [m, d] of [[1, 1], [4, 10], [7, 20], [10, 30]]) {
            byKin[calculateKin(y, m, d, true)] = [y, m, d];
        }
    }
    // 日付から全 KIN が出るとは限らないので、足りない KIN は日を増やして探す
    for (let y = 1910; y <= 2065 && Object.keys(byKin).length < 260; y++) {
        for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) byKin[calculateKin(y, m, d, true)] = [y, m, d];
    }
    assert.equal(Object.keys(byKin).length, 260);

    const counts = { R: 0, SR: 0, SSR: 0, UR: 0 };
    for (let k = 1; k <= 260; k++) {
        const [y, m, d] = byKin[k];
        const r = maya.compute(input(y, m, d, true));
        assert.ok(validateStageResult(r).ok, 'KIN ' + k);
        assert.equal(r.key, String(k));
        const desc = KIN_DESCRIPTIONS[k];
        const ids = [];
        if (isGapKin(k)) ids.push('gap');
        if (desc.absoluteExtendedKin.isExtended) ids.push('extended');
        if (desc.tone === 1) ids.push('tone1');
        assert.deepEqual(r.rarity.tags.map((t) => t.id), ids, 'tags KIN ' + k);
        assert.equal(r.rarity.score, ids.length);
        assert.equal(r.rarity.rank, ['R', 'SR', 'SSR', 'UR'][ids.length]);
        counts[r.rarity.rank]++;
    }
    const r1 = maya.compute(input(...byKin[1], true));
    assert.ok(r1.rarity.score >= 2, 'KIN 1 は黒KIN かつ 音1');
    assert.deepEqual(r1.rarity.tags.map((t) => t.label).slice(0, 1), ['黒KIN']);
    assert.ok(counts.R > 0 && counts.SR > 0 && counts.SSR > 0, JSON.stringify(counts));
});

test('c) validate が範囲外・存在しない日付・未入力を日本語で弾く', () => {
    const bad = [
        input(1909, 12, 31), input(2066, 1, 1), input(1990, 2, 30), input(2001, 2, 29), input(1990, 4, 31),
        input(1990, 13, 1), input(1990, 0, 1), input('', 5, 15), input(1990, '', 15), input(1990, 5, ''),
        input(undefined, undefined, undefined), input('abc', 5, 15), input(1990.5, 5, 15), null
    ];
    bad.forEach((b) => {
        const v = maya.validate(b);
        assert.equal(v.ok, false, JSON.stringify(b));
        assert.match(v.message, /[ぁ-んァ-ン一-龥]/, '日本語のメッセージ');
        assert.throws(() => maya.compute(b));
    });
    assert.equal(maya.validate(input(2000, 2, 29)).ok, true);   // うるう日は OK
    assert.equal(maya.validate(input(1910, 1, 1)).ok, true);
    assert.equal(maya.validate(input(2065, 12, 31)).ok, true);
});

test('d) アダプターを差し替えられる（ダミーエンジンでも演出契約を満たす）', () => {
    assert.ok(StageEngines.get('maya'));
    assert.equal(StageEngines.get('nothing'), null);
    const dummy = {
        id: 'dummy', label: 'ダミー',
        validate: (i) => ({ ok: !!(i && i.name), message: i && i.name ? '' : '名前が必要です' }),
        compute: () => ({
            engine: 'dummy', key: 'x1', badge: '算命学', title: '天報星', subtitle: '中心星', lead: '天報星の人',
            message: 'ダミーのメッセージ', keywords: ['a', 'b'], accent: '#c0a050',
            rarity: { score: 1, rank: 'SR', tags: [{ id: 't', label: 'タグ' }] }, details: [{ label: 'L', value: 'V' }]
        })
    };
    StageEngines.register(dummy);
    assert.equal(StageEngines.get('dummy'), dummy);
    assert.ok(StageEngines.list().some((e) => e.id === 'dummy'));
    assert.ok(validateStageResult(StageEngines.get('dummy').compute({ name: 'x' })).ok);
    assert.throws(() => StageEngines.register({ id: 'broken' }));
    assert.throws(() => StageEngines.register(null));
});

test('d2) validateStageResult は壊れた結果を検出する', () => {
    const good = maya.compute(input(1990, 5, 15, true));
    assert.ok(validateStageResult(good).ok);
    const mutate = (fn) => { const c = JSON.parse(JSON.stringify(good)); fn(c); return validateStageResult(c); };
    assert.equal(validateStageResult(null).ok, false);
    assert.equal(mutate((c) => { c.title = ''; }).ok, false);
    assert.equal(mutate((c) => { c.accent = 'red'; }).ok, false);
    assert.equal(mutate((c) => { c.rarity.score = 5; }).ok, false);
    assert.equal(mutate((c) => { c.rarity.rank = 'UR'; c.rarity.score = 0; }).ok, false);
    assert.equal(mutate((c) => { c.keywords = 'x'; }).ok, false);
    assert.equal(mutate((c) => { c.details = [{ label: 1 }]; }).ok, false);
    assert.equal(mutate((c) => { delete c.rarity; }).ok, false);
});

test('e) 5テーマが登録され（星巡りの刻が先頭）、想定時間は待機する3テーマ（星巡りの刻・タロット・ポップ）が約7秒の3幕・和モダンとフィーバーは従来どおり3〜5秒で、id が重複しない', () => {
    const themes = StageThemes.list();
    assert.equal(themes[0].id, 'chrono', 'チップは登録順。主役テーマが先頭');
    assert.deepEqual(themes.map((t) => t.id).sort(), ['chrono', 'fever', 'pop', 'tarot', 'wamodern']);
    assert.equal(new Set(themes.map((t) => t.id)).size, themes.length);
    for (const t of themes) {
        if (['chrono', 'tarot', 'pop'].includes(t.id)) {
            assert.equal(t.duration, 7000, `${t.id}: 約7秒の3幕（契約の上限 10000 以内）`);
            assert.equal(t.holdsForTap, true, `${t.id}: 7秒にしてよいのは待機するテーマだけ（待機しないテーマは controller が5秒で打ち切る）`);
        } else {
            assert.ok(t.duration >= 3000 && t.duration <= 5000, `${t.id}: ${t.duration}`);
            const was = { wamodern: 4600, fever: 4820 }[t.id];
            assert.equal(t.duration, was, `${t.id}: 和モダン・フィーバーの時間は今までと同じ`);
        }
        assert.ok(t.duration >= StageThemes.MIN_DURATION && t.duration <= StageThemes.MAX_DURATION, `${t.id}: 契約の範囲`);
        assert.equal(typeof t.play, 'function');
        assert.ok(t.label && t.shortLabel && t.description);
    }
    assert.throws(() => StageThemes.register({ ...themes[0] }), /duplicated/);
    // fever は結果のレア度で時間が変わる。どのランクでも 3〜5 秒
    const fever = StageThemes.get('fever');
    const secs = [0, 1, 2, 3].map((s) => StageThemes.durationOf(fever, { rarity: { score: s } }));
    secs.forEach((ms) => assert.ok(ms >= 3000 && ms <= 5000, String(ms)));
    assert.ok(secs[3] > secs[0], 'UR のほうが長い');
    assert.ok(secs[3] <= 5000, 'UR でも5秒以内');
});

test('e2) 効果の部品: sleep は abort で即座に止まり、timeline が使える', async () => {
    const ac = new AbortController();
    const p = StageEffects.sleep(10000, ac.signal);
    setTimeout(() => ac.abort(), 20);
    const t0 = Date.now();
    await assert.rejects(p, (e) => StageEffects.isAbort(e));
    assert.ok(Date.now() - t0 < 1000);
    const done = new AbortController();
    await assert.rejects(async () => { done.abort(); await StageEffects.sleep(10, done.signal); }, (e) => StageEffects.isAbort(e));
    const tl = StageEffects.timeline(new AbortController().signal);
    await tl.at(30);
    assert.ok(tl.elapsed() >= 25);
});

test('e2b) 粒子: 描く粒が無くなったら requestAnimationFrame を止め、destroy で完全に止まる', () => {
    const queue = [];
    global.requestAnimationFrame = (fn) => { queue.push(fn); return queue.length; };
    global.cancelAnimationFrame = () => { queue.length = 0; };
    global.addEventListener = () => {};
    global.removeEventListener = () => {};
    const ctx2d = new Proxy({}, { get: (t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
    const canvas = { getContext: () => ctx2d, clientWidth: 300, clientHeight: 400, width: 0, height: 0 };
    const fx = StageEffects.createParticleField(canvas);
    assert.equal(fx.isRunning(), false);
    fx.burst('star', 0.5, 0.5, 12, { life: [0.2, 0.3] });
    assert.equal(fx.isRunning(), true);
    let t = performance.now();
    for (let i = 0; i < 60 && queue.length; i++) { t += 50; queue.shift()(t); }
    assert.equal(fx.activeCount(), 0, '粒子は消える');
    assert.equal(fx.isRunning(), false, '粒子が無ければ rAF を止める');
    fx.ambient({ kind: 'dot', rate: 30, from: 'top' });
    assert.equal(fx.isRunning(), true);
    fx.destroy();
    assert.equal(fx.isRunning(), false);
    assert.equal(queue.length, 0);
    fx.burst('dot', 0.5, 0.5, 5, {});
    assert.equal(fx.isRunning(), false, 'destroy 後は再開しない');
    ['requestAnimationFrame', 'cancelAnimationFrame', 'addEventListener', 'removeEventListener'].forEach((k) => delete global[k]);
});

test('e3) 音: ミュート中は何も鳴らさず、全レシピがエラーなく動く（偽の AudioContext）', () => {
    let nodes = 0;
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
    const node = () => { nodes++; return { connect() {}, disconnect() {}, start() {}, stop() {}, gain: param(), frequency: param(), Q: param(), type: '', buffer: null }; };
    global.AudioContext = class {
        constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'suspended'; this.destination = {}; }
        resume() { this.state = 'running'; return Promise.resolve(); }
        createGain() { return node(); } createOscillator() { return node(); } createBiquadFilter() { return node(); }
        createDynamicsCompressor() { return node(); } createBufferSource() { return node(); }
        createBuffer(c, len) { return { getChannelData: () => new Float32Array(len) }; }
    };
    assert.equal(StageAudio.play('chime'), false, 'unlock 前は鳴らさない');
    assert.equal(StageAudio.unlock(), true);
    StageAudio.setMuted(false);
    const names = StageAudio.soundNames();
    ['harp', 'bell', 'sparkle', 'suzu', 'hyoshigi', 'ton', 'shake', 'pon', 'picopico', 'fanfare', 'beep', 'sweep', 'chord', 'kira', 'chime']
        .forEach((n) => assert.ok(names.includes(n), 'レシピ ' + n));
    names.forEach((n) => assert.equal(StageAudio.play(n, { step: 2 }), true, n));
    StageAudio.stopAll();
    StageAudio.setMuted(true);
    const before = nodes;
    names.forEach((n) => assert.equal(StageAudio.play(n), false));
    assert.equal(nodes, before, 'ミュート中はノードを作らない');
    assert.equal(StageAudio.isMuted(), true);
    StageAudio.setMuted(false);
    assert.ok(StageAudio.MASTER_GAIN > 0 && StageAudio.MASTER_GAIN <= 0.35);
    delete global.AudioContext;
});

// ---- ファイルの検査 ----
function walk(dir, out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, out); else out.push(p);
    }
    return out;
}

test('f) stage 関係の新規ファイルがすべて500行以内', () => {
    const files = [
        path.join(ROOT, 'stage.html'),
        ...walk(path.join(ROOT, 'css/stage')), ...walk(path.join(ROOT, 'js/stage')), ...walk(path.join(ROOT, 'tests'))
    ];
    assert.ok(files.length >= 15, 'ファイル数: ' + files.length);
    files.forEach((f) => {
        const lines = fs.readFileSync(f, 'utf8').split('\n').length;
        assert.ok(lines <= 500, `${path.relative(ROOT, f)} が ${lines} 行`);
    });
});

test('g) stage.html が読み込むファイルがすべて実在する', () => {
    const html = fs.readFileSync(path.join(ROOT, 'stage.html'), 'utf8');
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
        .filter((u) => !/^(https?:|data:|#|\/\/)/.test(u));
    assert.ok(refs.length >= 25, '参照数: ' + refs.length);
    refs.forEach((u) => assert.ok(fs.existsSync(path.join(ROOT, u)), '見つからない: ' + u));
    // 外部 JS ライブラリ・画像・音声ファイルを使わない
    assert.equal(/<script[^>]+src="https?:/.test(html), false);
    assert.equal(/\.(png|jpe?g|gif|webp|mp3|wav|ogg|m4a)"/i.test(html), false);
    // 必須の meta
    assert.match(html, /<meta name="viewport"[^>]*viewport-fit=cover/);
    assert.match(html, /<meta name="theme-color"/);
    // 読み込み順: データ → 計算 → 契約 → アダプター → 画面
    const order = ['kin-descriptions.js', 'maya-calculator.js', 'stage-contract.js', 'adapter-maya.js', 'stage-controller.js'];
    const idx = order.map((n) => html.indexOf(n));
    assert.deepEqual([...idx].sort((a, b) => a - b), idx);
});

test('h) 演出側（テーマ・コントローラー・UI）は計算エンジンを直接触らない', () => {
    const files = walk(path.join(ROOT, 'js/stage')).filter((f) => !/adapter-maya\.js$/.test(f));
    files.forEach((f) => {
        const src = fs.readFileSync(f, 'utf8');
        assert.equal(/calculateKin|KIN_DESCRIPTIONS|KIN_QUOTES_260|isGapKin/.test(src), false, path.relative(ROOT, f));
    });
    // innerHTML に結果データを入れない（テーマの固定SVGだけ許可）
    walk(path.join(ROOT, 'js/stage')).forEach((f) => {
        const hits = (fs.readFileSync(f, 'utf8').match(/\.innerHTML\s*=/g) || []).length;
        if (hits) assert.ok(/themes[\\/]tarot\.js$/.test(f) && hits === 1, 'innerHTML は tarot の固定SVGだけ: ' + f);
    });
});

test('i) レビュー対応: 全角数字を受け付け、16進などは弾く', () => {
    const v = maya.validate({ year: '１９９０', month: '5', day: '15', leapYearAdjust: true });
    assert.equal(v.ok, true, '全角の年を受け付ける');
    assert.equal(maya.compute({ year: '１９９０', month: '5', day: '15', leapYearAdjust: true }).key,
        maya.compute(input(1990, 5, 15, true)).key);
    assert.equal(maya.validate({ year: '0x7C6', month: '5', day: '15' }).ok, false, '16進表記は不正');
    assert.equal(maya.validate({ year: '19.9', month: '5', day: '15' }).ok, false, '小数は不正');
});

test('j) レビュー対応: テーマの演出時間は契約の範囲（3〜10 秒）を外れたら登録できず、NaN でも約束を守る', () => {
    const base = { label: 'x', shortLabel: 'x', description: 'x', play: async () => {} };
    assert.throws(() => StageThemes.register({ ...base, id: 'too-short', duration: 1000 }), RangeError);
    assert.throws(() => StageThemes.register({ ...base, id: 'too-long', duration: 11000 }), RangeError);
    const nanTheme = { ...base, id: 'nan', duration: 4000, durationFor: () => NaN };
    assert.equal(StageThemes.durationOf(nanTheme, {}), 4000);
    const longTheme = { ...base, id: 'long', duration: 4000, durationFor: () => 99999 };
    assert.equal(StageThemes.durationOf(longTheme, {}), StageThemes.MAX_DURATION);
});
