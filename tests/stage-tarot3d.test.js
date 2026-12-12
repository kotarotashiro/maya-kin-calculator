/**
 * 星灯りタロット 3D 演出のテスト（node:test。外部パッケージ・外部接続なし）
 * 実行: node --test "tests/*.test.js"
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// DOM も THREE も無い状態で読み込めること（登録時に触らない）
['js/stage/stage-contract.js', 'js/stage/stage-effects.js', 'js/stage/themes/tarot-3d-face.js', 'js/stage/themes/tarot-3d-motion.js', 'js/stage/themes/tarot-3d-deck.js', 'js/stage/themes/tarot-3d-dust.js', 'js/stage/themes/tarot-3d.js', 'js/stage/themes/tarot.js']
    .forEach((f) => vm.runInThisContext(read(f), { filename: f }));

test('a) tarot は DOM・THREE なしで登録でき、duration は 7000・待機する（holdsForTap）、StageTarot3D も出ている', () => {
    const t = StageThemes.get('tarot');
    assert.ok(t);
    assert.equal(t.duration, 7000);
    assert.equal(t.holdsForTap, true);
    assert.equal(StageTarot3D.DURATION, 7000);
    assert.equal(typeof t.play, 'function');
    assert.equal(typeof StageTarot3D.isSupported, 'function');
    assert.equal(typeof StageTarot3D.play, 'function');
});

test('b) THREE が無ければ isSupported は false（例外も出さない）', () => {
    assert.equal(typeof globalThis.THREE, 'undefined');
    assert.equal(StageTarot3D.isSupported(), false);
});

/** 最小の偽 ctx。DOM の代わりに、使われた要素の className を記録する */
function fakeCtx(signal) {
    const made = [];
    const mkEl = (tag) => {
        const el = {
            tag, className: '', textContent: '', style: { setProperty() {} }, children: [], clientWidth: 200, attrs: {},
            classList: { add(...c) { el.className += ' ' + c.join(' '); made.push('+' + c.join(' ')); }, remove(...c) { made.push('-' + c.join(' ')); } },
            setAttribute(k, v) { el.attrs[k] = v; },
            append(...k) { el.children.push(...k); }, appendChild(k) { el.children.push(k); return k; },
            set innerHTML(v) { el._html = v; }
        };
        made.push(tag + ':' + el.className);
        return el;
    };
    const base = StageEffects;
    const E = Object.assign({}, base, {
        el: (tag, cls, text) => { const e = mkEl(tag); e.className = cls || ''; if (text !== undefined) e.textContent = text; made.push('el:' + (cls || tag)); return e; },
        // 待ち時間を 1ms に縮める（段取りの順番だけ確かめる）
        timeline: (sig) => ({ at: (ms) => base.sleep(1, sig), elapsed: () => 0 })
    });
    const calls = [];
    const stageEl = mkEl('div');
    return {
        made, calls,
        ctx: {
            stageEl, signal,
            result: { badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音' },
            audio: { play: (n) => { calls.push('audio:' + n); return true; } },
            effects: E,
            fx: { burst: () => calls.push('burst'), ambient: () => calls.push('ambient'), size: () => ({ w: 0, h: 0 }), destroy() {} }
        }
    };
}

test('c) THREE が無いとき、play は CSS 版に落ちて例外なく終わる（3D は呼ばれない）', async () => {
    const ac = new AbortController();
    const f = fakeCtx(ac.signal);
    await StageThemes.get('tarot').play(f.ctx);
    assert.ok(f.made.includes('el:tr-wrap') && f.made.includes('el:tr-card'), 'CSS 版の要素が作られる: ' + f.made.join(','));
    assert.ok(!f.made.includes('el:tr3d-caption'), '3D 版の字幕は作らない');
    assert.ok(f.made.includes('+is-flip'), '反転まで進む');
    ['audio:riffle', 'audio:bell', 'audio:harprise', 'audio:bellchord', 'audio:sparkle'].forEach((n) => assert.ok(f.calls.includes(n), n));
});

test('d) 3D が途中で失敗（play が reject）したら、警告を出して CSS 版へ切り替える。abort のときは何もせず抜ける', async () => {
    const real = { sup: StageTarot3D.isSupported, play: StageTarot3D.play };
    const warns = [];
    const ow = console.warn; console.warn = (...a) => warns.push(a.join(' '));
    try {
        StageTarot3D.isSupported = () => true;
        StageTarot3D.play = () => Promise.reject(new Error('webglcontextlost'));
        const f = fakeCtx(new AbortController().signal);
        await StageThemes.get('tarot').play(f.ctx);
        assert.equal(warns.length, 1);
        assert.ok(f.made.includes('el:tr-card'), 'CSS 版に切り替わる');
        assert.ok(f.made.includes('el:tr3d-caption'), '3D の字幕は一度作られている');

        const ac = new AbortController();
        const g = fakeCtx(ac.signal);
        StageTarot3D.play = () => { ac.abort(); return Promise.reject(StageEffects.abortError()); };
        await StageThemes.get('tarot').play(g.ctx);
        assert.ok(!g.made.includes('el:tr-card'), 'abort のときは CSS 版を流さない');
        assert.equal(warns.length, 1, 'abort では警告も出さない');
    } finally {
        StageTarot3D.isSupported = real.sup; StageTarot3D.play = real.play; console.warn = ow;
    }
});

test('e) tarot-textures.js: back/front は JPEG の Data URI で、正しい base64、合計 400KB 未満', () => {
    vm.runInThisContext(read('js/stage/assets/tarot-textures.js'), { filename: 'tarot-textures.js' });
    const T = StageTarotTextures;
    assert.ok(Object.isFrozen(T));
    assert.equal(T.width, 512);
    assert.equal(T.height, 768);
    let total = 0;
    ['back', 'front'].forEach((k) => {
        const uri = T[k];
        assert.ok(uri.startsWith('data:image/jpeg;base64,'), k);
        const b64 = uri.slice('data:image/jpeg;base64,'.length);
        assert.match(b64, /^[A-Za-z0-9+/]+={0,2}$/, k + ': base64 の文字だけ');
        const buf = Buffer.from(b64, 'base64');
        assert.equal(buf.toString('base64'), b64, k + ': 往復で一致');
        assert.equal(buf[0], 0xff); assert.equal(buf[1], 0xd8, k + ': JPEG の先頭 FFD8');
        total += uri.length;
    });
    assert.ok(total < 400 * 1024, '合計 ' + total);
});

test('e2) tarot-textures.js: bgNight は幅1280の横長 JPEG（base64 で250KB以内）。document があれば CSS変数 --tarot-bg-night に入れ、無ければ何もしない', () => {
    const T = StageTarotTextures;
    assert.equal(T.bgWidth, 1280);
    assert.equal(T.bgHeight, 720);
    assert.ok(T.bgNight.startsWith('data:image/jpeg;base64,') && T.bgNight.length <= 250 * 1024, 'bgNight ' + T.bgNight.length);
    const buf = Buffer.from(T.bgNight.slice('data:image/jpeg;base64,'.length), 'base64');
    assert.equal(buf[0], 0xff); assert.equal(buf[1], 0xd8);
    // JPEG の SOF から大きさを読む（幅1280・高さ720）
    let i = 2, w = 0, h = 0;
    while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { h = buf.readUInt16BE(i + 5); w = buf.readUInt16BE(i + 7); break; }
        i += 2 + buf.readUInt16BE(i + 2);
    }
    assert.deepEqual([w, h], [1280, 720]);
    const props = {};
    const sb = { globalThis: null, document: { documentElement: { style: { setProperty: (k, v) => { props[k] = v; } } } } };
    sb.globalThis = sb;
    vm.runInNewContext(read('js/stage/assets/tarot-textures.js'), sb);
    assert.ok(props['--tarot-bg-night'].startsWith('url("data:image/jpeg;base64,') && props['--tarot-bg-night'].endsWith('")'));
    assert.ok(sb.StageTarotTextures.bgNight);
    assert.match(read('css/stage/theme-tarot.css'), /var\(--tarot-bg-night/);
});

test('f2) 3D の飾りは金粉・火花・残光・金の縁と灯りの板だけ: リング・ドーナツ（明るい輪の帯）が無く、粒は金系だけで控えめ', () => {
    const src = ['tarot-3d', 'tarot-3d-dust', 'tarot-3d-deck', 'tarot-3d-motion'].map((n) => read('js/stage/themes/' + n + '.js')).join('\n');
    assert.equal(/TorusGeometry|RingGeometry|ringMat|ringAlpha/.test(src), false, 'リングが残っている');
    assert.equal(/0\.64/.test(read('js/stage/themes/tarot-3d-dust.js')), false, '残光のグラデーションに輪の帯（0.64）が残っている');
    const pal = /const PALETTE = \[([^\]]*)\]/.exec(read('js/stage/themes/tarot-3d-dust.js'))[1];
    assert.equal(/c9b2ff|a9c4ff|fff7df/i.test(pal), false, '白・青紫の粒は使わない');
    const sizes = [...read('js/stage/themes/tarot-3d-dust.js').matchAll(/makeLayer\((?:small \? (\d+) : (\d+))/g)].map((m) => Math.max(+m[1], +m[2]));
    assert.ok(sizes.length === 2 && sizes.every((n) => n <= 160), '粒の数は控えめ: ' + sizes);
    // 広く薄い残光は通常合成（加算だと縁が切れる）。加算にしてよいのは、小さな塵・火花・光沢の筋と、カードと同じ大きさの光の板だけ
    const glow = /const glow = new THREE\.Sprite\(new THREE\.SpriteMaterial\(\{[^}]*\}\)\)/.exec(read('js/stage/themes/tarot-3d-dust.js'));
    assert.ok(glow && !/AdditiveBlending/.test(glow[0]), '残光は通常合成');
    assert.ok(!/AdditiveBlending/.test(/const edge = [\s\S]*?edgeTexture[^\n]*\n/.exec(read('js/stage/themes/tarot-3d-deck.js'))[0]), '金の縁の灯りも通常合成');
});

test('f) tarot-3d.js に後始末の呼び出しが入っている（書き忘れ防止）', () => {
    const src = ['tarot-3d', 'tarot-3d-face', 'tarot-3d-hold', 'tarot-3d-deck', 'tarot-3d-dust', 'tarot-3d-motion'].map((n) => read('js/stage/themes/' + n + '.js')).join('\n');
    ['.dispose()', 'forceContextLoss', 'cancelAnimationFrame', 'removeEventListener', 'webglcontextlost', 'WEBGL_lose_context', 'traverse'].forEach((w) => {
        assert.ok(src.includes(w), '見つからない: ' + w);
    });
    assert.ok(!/innerHTML|https?:\/\//.test(src), 'HTML 文字列・外部 URL を使わない');
    assert.ok(!/^\s*console\.warn\('Scripts "build/m.test(read('js/vendor/three.min.js').slice(0, 300)), '同梱の three から非推奨警告が消えている');
});

test('g) 配布ZIP: INCLUDE_ITEMS に js/vendor があり、three.min.js と LICENSE が実在。素材元の画像は入れない', () => {
    const zip = read('scripts/build-stage-zip.mjs');
    assert.match(zip, /INCLUDE_ITEMS = \[[\s\S]*"js\/vendor"[\s\S]*\];/);
    assert.ok(fs.existsSync(path.join(ROOT, 'js/vendor/three.min.js')));
    assert.ok(fs.existsSync(path.join(ROOT, 'js/vendor/three.LICENSE')));
    assert.ok(!zip.includes('build-tarot-textures'), '変換スクリプトは ZIP に入れない');
    const vendor = fs.readdirSync(path.join(ROOT, 'js/vendor'));
    assert.ok(!vendor.some((n) => /\.(jpe?g|png|webp)$/i.test(n)));
    // THREE が実際にグローバルを出すこと（先頭の警告を外しても壊れていない）
    const ctxObj = { console }; ctxObj.globalThis = ctxObj;
    vm.createContext(ctxObj);
    vm.runInContext(read('js/vendor/three.min.js'), ctxObj);
    assert.equal(ctxObj.THREE.REVISION, '159');
});

test('h) stage.html: three・素材は defer、tarot-3d 一式は tarot.js の前（face → hold → motion → deck → dust → 3d → tarot）、外部 CDN は無し', () => {
    const html = read('stage.html');
    assert.match(html, /<script src="js\/vendor\/three\.min\.js" defer><\/script>/);
    assert.match(html, /<script src="js\/stage\/assets\/tarot-textures\.js" defer><\/script>/);
    const at = (n) => html.indexOf('themes/' + n);
    const order = ['tarot-3d-face.js', 'tarot-3d-hold.js', 'tarot-3d-motion.js', 'tarot-3d-deck.js', 'tarot-3d-dust.js', 'tarot-3d.js', 'tarot.js'].map(at);
    assert.ok(order[0] > 0 && order.every((n, i) => i === 0 || n > order[i - 1]), '読み込み順: ' + order);
    assert.equal(/<script[^>]+src="https?:/.test(html), false);
});

test('i) 自分が書いたファイルは500行以内', () => {
    ['js/stage/themes/tarot.js', 'js/stage/themes/tarot-3d.js', 'js/stage/themes/tarot-3d-face.js', 'js/stage/themes/tarot-3d-hold.js', 'js/stage/themes/tarot-3d-motion.js', 'js/stage/themes/tarot-3d-deck.js', 'js/stage/themes/tarot-3d-dust.js', 'tests/stage-tarot-acts.test.js', 'tests/stage-tarot-flow.test.js', 'tests/stage-tarot3d-play.test.js', 'tests/stage-hold.test.js', 'tests/helpers/tarot-world.js', 'js/stage/assets/tarot-textures.js', 'css/stage/theme-tarot.css',
        'scripts/build-tarot-textures.py', 'tests/stage-tarot3d.test.js'].forEach((f) => {
        const n = read(f).split('\n').length;
        assert.ok(n <= 500, `${f} が ${n} 行`);
    });
});

test('j) CSS 版への切り替え: 使った時間が 0〜7000ms のどこでも、段取りの時刻が残り時間を越えない', async () => {
    for (let used = 0; used <= 7000; used += 100) {
        const ac = new AbortController();
        const f = fakeCtx(ac.signal);
        const ats = [];
        f.ctx.effects = Object.assign({}, f.ctx.effects, { timeline: () => ({ at: (ms) => { ats.push(ms); return Promise.resolve(); }, elapsed: () => 0 }) });
        await StageTarotFallback.playCss(f.ctx, used);
        const remain = Math.max(0, 7000 - used);
        assert.ok(ats.length >= 1);
        ats.forEach((ms) => assert.ok(used + ms <= 7000, `used=${used} at=${ms}`));
        assert.ok(Math.max(...ats) <= remain, `used=${used}`);
        assert.deepEqual([...ats].sort((a, b) => a - b), ats, '時刻は増える順');
    }
});

test('k) 表面の絵: バッジは折り返さず縮め、画像が無くても（null）文字だけ描ける', () => {
    const F = StageTarotFace;
    const g = { font: '', measureText(s) { return { width: Array.from(s).length * Number(/(\d+)px/.exec(this.font)[1]) }; } };
    const b = F.fitLines(g, 'KIN 260 ABCDEFGHIJKLMNOP', 'x', 600, 84, 24, true);
    assert.equal(b.lines.length, 1);
    assert.ok(b.size <= 84 && b.size >= 24);
    assert.equal(F.fitLines(g, '白い世界の橋渡し', 'x', 600, 150, 64).lines.length, 1);
    assert.equal(F.fitLines(g, '青い水晶の世界の橋渡しをする人の名前', 'x', 600, 150, 64).lines.length, 2);
});
