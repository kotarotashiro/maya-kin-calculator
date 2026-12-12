/**
 * 結果ページの演出（js/stage/stage-result-fx.js・stage-result-hero.js・stage-result-ambient.js）の試験。
 * 偽の DOM・時計・rAF・IntersectionObserver の上で、本物のファイルを動かす（外部接続なし）。tests/helpers/result-world.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeEnv, flush, RESULT } = require('./helpers/result-world');

const THEMES = ['chrono', 'tarot', 'pop'];
async function go(E, o) {
    E.fx().capture();
    const r = E.fx().enter(Object.assign({ result: RESULT, themeId: 'chrono' }, o));
    await flush();
    return r;
}
const kids = (el, i) => el.children[i];
const faceOf = (hero) => kids(kids(kids(kids(hero, hero.children.length - 1), 0), 0), 0); // hero > …fly > bob > tilt > canvas

test('r1) 3テーマとも、結果ページに入るとヒーローが描かれる（描画関数が呼ばれ、カードの前に入り、縮小して定位置へ飛ぶ設定になる）', async () => {
    for (const id of THEMES) {
        const E = makeEnv();
        await go(E, { themeId: id });
        assert.equal(E.w.draws.length, 1, id + ': drawFront が1回呼ばれた');
        assert.equal(E.w.draws[0].id, id);
        assert.equal(E.w.draws[0].title, RESULT.title);
        const heroes = E.w.heroEls();
        assert.equal(heroes.length, 1, id);
        assert.equal(E.screen.children[0], heroes[0], id + ': カードの前（一番上）');
        const h = heroes[0], face = faceOf(h);
        assert.equal(h.getAttribute('aria-hidden'), 'true', '飾りなので読み上げない');
        assert.equal(h.dataset.kind, id);
        assert.equal(face.tagName, 'CANVAS');
        assert.ok(face.width > 0 && face.width <= 900 && face.height <= 900, id + ': 表示用 canvas の大きさ ' + face.width + 'x' + face.height);
        assert.ok(Math.abs(face.width / face.height - (id === 'tarot' ? 2 / 3 : 1)) < 0.01, id + ': 縦横比');
        assert.ok(h.classList.contains('is-ready') && h.classList.contains('is-fly'), id + ': 演出から来たので飛ぶ');
        const rest = Number(h.style.props['--rfx-rest']);
        assert.ok(rest > 0.2 && rest < 1, id + ': 縮小率 ' + rest);
        assert.ok(parseFloat(h.style.props['--rfx-bh']) > 170 * 1.1, id + ': 演出の最後の大きさで描いてから縮める');
        // 演出の最後の位置（#play-area の中心 195,368）→ 定位置の中心（195,155）: 下から上へ 213px
        assert.equal(h.style.props['--rfx-dx'], '0.0px');
        assert.equal(h.style.props['--rfx-dy'], '213.0px');
        // 大きい下絵の canvas は手放し、残るのは表示用の1枚だけ
        const live = E.w.canvases.filter((c) => c.width > 0 && c.getContext && c.ctx);
        assert.ok(E.w.canvases.filter((c) => c.width === 0).length >= 1, id + ': 下絵は 0x0 にした');
        assert.ok(live.includes(face) || face.width > 0);
    }
});

test('r1b) ポップのヒーローは candyColor(result.accent) で描く', async () => {
    const E = makeEnv();
    await go(E, { themeId: 'pop' });
    assert.equal(E.w.draws[0].cc, '#ff4558');
});

test('r2) 描けないとき（関数が例外・関数や画像のモジュールが無い・未対応のテーマ）はヒーローを出さず、今のカードだけで正しく表示する', async () => {
    for (const how of ['throw', 'missing']) {
        const E = makeEnv({ face: { chrono: how } });
        const before = E.w.notify;
        const r = await go(E, { themeId: 'chrono' });
        assert.equal(r, true, how + ': enter は続く');
        assert.equal(E.w.heroEls().length, 0, how + ': ヒーローは出ない');
        assert.equal(E.screen.children.length, 3, how + ': カード・誘導・ボタンだけ（今のまま）');
        assert.equal(E.w.els['rc-title'].textContent, RESULT.title);
        assert.ok(E.w.els['rc-title'].classList.contains('rfx-rise'), how + ': 順に現れるほうは動く');
        if (how === 'throw') {
            assert.ok(E.w.warns.some((x) => /result hero unavailable/.test(x)), 'warn を出す');
            assert.ok(E.w.notify > before, '高さが変わるので、親へ伝え直す');
            assert.equal(E.w.canvases.filter((c) => c.width > 0 && c.className === 'rfx-hero-face').length, 0);
        }
    }
    const E = makeEnv();
    await go(E, { themeId: 'unknown-theme' });
    assert.equal(E.w.heroEls().length, 0);
    assert.equal(E.w.draws.length, 0);
    assert.equal(E.w.els['rc-title'].textContent, RESULT.title);
});

test('r3) 順に現れる: バッジ→名前→音→ひとこと→メッセージ→キーワード（1つずつ）→印 の順に、0.08〜0.1 秒ずつ遅れ、全体で 1.5 秒以内。文字は最初から DOM にある', async () => {
    const E = makeEnv();
    const texts = Object.keys(E.w.els).filter((k) => /^rc-/.test(k)).map((k) => [k, E.w.els[k].textContent]);
    await go(E);
    const g = (id) => E.w.els[id];
    const order = [g('rc-badge').parentNode, g('rc-title'), g('rc-subtitle'), g('rc-lead'), g('rc-message'), ...g('rc-keywords').children, g('rc-tags')];
    assert.equal(order.length, 11);
    const delays = order.map((el) => { assert.ok(el.classList.contains('rfx-rise'), el.id || el.className); return parseFloat(el.style.props['--rfx-d']); });
    for (let i = 1; i < delays.length; i++) {
        const gap = delays[i] - delays[i - 1];
        assert.ok(gap >= 0.0795 && gap <= 0.1005, `隣との差 ${gap.toFixed(3)}（${i}）`);
    }
    assert.ok(delays[delays.length - 1] + 0.42 <= 1.5 + 1e-9, '全体で 1.5 秒以内: ' + (delays[delays.length - 1] + 0.42));
    assert.ok(delays[0] <= 0.3, '最初は主役が飛んでいる間に始まる');
    texts.forEach(([k, v]) => assert.equal(E.w.els[k].textContent, v, k + ' の文字は変わらない'));
    assert.equal(g('rc-keywords').children.map((c) => c.textContent).join(), RESULT.keywords.join());
    // 下のほうは今は何もしない（IntersectionObserver が見えたときに出す）。ボタンは押せない状態にしない
    ['btn-share', 'btn-again', 'btn-nexttheme'].forEach((id) => assert.equal(g(id).disabled, false, id));
    assert.equal(g('rc-title').getAttribute('data-rfx-text'), RESULT.title, '名前の光に使う属性');
    // キーワードが少ない・印が無いときも、順番と間隔は崩れない
    const E2 = makeEnv();
    E2.w.fill(Object.assign({}, RESULT, { keywords: ['a'], rarity: { score: 0, rank: 'R', tags: [] } }));
    await go(E2);
    assert.equal(E2.w.els['rc-tags'].classList.contains('rfx-rise'), false, '印が無ければ飛ばす');
    assert.equal(E2.fx().state().steps, 6);
    assert.ok(Math.abs(E2.fx().state().stepGap - 0.1) < 1e-9);
});

test('r4) 下のほうは IntersectionObserver で見えたときに現れ、ボタンは画面内にあれば押せる。キーボードのフォーカスでもすぐ出る。無い環境では最初から全部見える', async () => {
    const E = makeEnv();
    E.w.els['rc-brand'].hidden = false;
    await go(E);
    const late = ['rc-details', 'rc-brand'].map((id) => E.w.els[id]).concat([E.w.els['btn-share'].parentNode]);
    late.forEach((el) => assert.ok(el.classList.contains('rfx-late') && !el.classList.contains('rfx-in'), el.id || el.className));
    assert.equal(E.w.els['cta-box'].classList.contains('rfx-late'), false, '隠れている誘導は対象外');
    const io = E.w.ios[0]; // 下のほうの見張り（背景の見張りはあとから作られる）
    assert.deepEqual([...io.targets].length, 3);
    io.cb([{ target: late[0], isIntersecting: true }, { target: late[2], isIntersecting: false }], io);
    assert.ok(late[0].classList.contains('rfx-in') && !io.targets.has(late[0]), '見えたら出して、見張りをやめる');
    assert.ok(!late[2].classList.contains('rfx-in'));
    // フォーカスが先に来たら出す
    const sh = E.w.els['btn-share'];
    (E.w.els['screen-result'].L.focusin || []).forEach((f) => f({ target: sh }));
    assert.ok(late[2].classList.contains('rfx-in'), 'ボタンにフォーカスが来たら、見えないまま操作させない');
    assert.equal(sh.disabled, false);
    const N = makeEnv({ noIO: true });
    await go(N);
    ['rc-details', 'rc-brand', 'btn-share'].forEach((id) => assert.ok(!N.w.els[id].classList.contains('rfx-late')));
    assert.equal(N.w.els['btn-share'].parentNode.classList.contains('rfx-late'), false, 'IntersectionObserver が無ければ最初から見える');
    assert.equal(N.w.ios.length, 0);
    assert.ok(N.w.els['rc-title'].classList.contains('rfx-rise'), '上のほうの動きは CSS だけなので動く');
});

test('r5) 動きを減らす設定: 動かさず今と同じ即時表示（ヒーローは定位置に静止・順に現れる・背景・observer なし）', async () => {
    for (const id of THEMES) {
        const E = makeEnv({ reduced: true });
        await go(E, { themeId: id });
        assert.equal(E.sb.document.body.dataset.rfx, 'still');
        assert.deepEqual(E.fx().state().mode, 'still');
        const h = E.w.heroEls()[0];
        assert.ok(h.classList.contains('is-ready') && h.classList.contains('is-still'), id);
        assert.ok(!h.classList.contains('is-fly') && !h.classList.contains('is-settle'));
        assert.equal(E.w.els['rc-title'].classList.contains('rfx-rise'), false);
        assert.equal(E.w.els['rc-title'].getAttribute('data-rfx-text'), null);
        assert.equal(E.w.ios.length, 0);
        assert.equal(E.w.ambientEls().length, 0);
        assert.equal(E.w.rafs.size, 0, id + ': rAF を使わない');
        E.fx().leave();
    }
});

test('r6) スキップで来たときは短め: ヒーローは飛ばず定位置からふわっと、順に現れるのも速い（0.06 秒ずつ・0.05 秒から）', async () => {
    const E = makeEnv();
    await go(E, { skipped: true, themeId: 'tarot' });
    assert.equal(E.fx().state().mode, 'short');
    const h = E.w.heroEls()[0];
    assert.ok(h.classList.contains('is-settle') && !h.classList.contains('is-fly'));
    assert.equal(E.sb.document.body.dataset.rfxMode, 'short');
    assert.equal(parseFloat(E.w.els['rc-badge'].parentNode.style.props['--rfx-d']), 0.05);
    assert.ok(E.fx().state().stepGap <= 0.06 + 1e-9);
});

test('r6b) 絵の準備が遅れたとき（0.32 秒より後）は、結果の文字を待たせず、あとからその場でふわっと入れる', async () => {
    const E = makeEnv();
    E.sb.StageChronoFace.loadImage = () => new Promise((res) => E.sb.setTimeout(() => res({}), 500));
    await go(E);
    assert.equal(E.w.heroEls().length, 1, '場所は空けてある');
    assert.ok(!E.w.heroEls()[0].classList.contains('is-ready'), 'まだ');
    assert.ok(E.w.els['rc-title'].classList.contains('rfx-rise'), '文字の表示は待たない');
    await E.w.advance(600);
    const h = E.w.heroEls()[0];
    assert.ok(h.classList.contains('is-ready') && h.classList.contains('is-settle') && !h.classList.contains('is-fly'));
});

test('r7) 余韻の音: ヒーローが収まるころに1回だけ。離れたあとは鳴らさない。鳴らす部品が無くても落ちない', async () => {
    for (const [id, name] of [['chrono', 'rfxChrono'], ['tarot', 'rfxTarot'], ['pop', 'rfxPop']]) {
        const E = makeEnv();
        await go(E, { themeId: id });
        await E.w.advance(500);
        assert.deepEqual(E.w.audio, [], '早すぎない');
        await E.w.advance(100);
        assert.deepEqual(E.w.audio, [name]);
        await E.w.advance(5000);
        assert.deepEqual(E.w.audio, [name], '1回だけ');
    }
    const L = makeEnv();
    await go(L);
    L.fx().leave();
    await L.w.advance(3000);
    assert.deepEqual(L.w.audio, [], '離れたあとは鳴らさない');
    const N = makeEnv();
    delete N.sb.StageAudio;
    await go(N);
    await N.w.advance(1000);
    assert.equal(N.fx().isActive(), true);
});

test('r8) 埋め込みの高さ通知: 入った直後と、動きが終わってから、さらに絵が描けたあとにも呼ばれる', async () => {
    const E = makeEnv();
    const n0 = E.w.notify;
    await go(E);
    const n1 = E.w.notify;
    assert.ok(n1 >= n0 + 2, '入った直後＋ヒーロー準備のあと');
    await E.w.advance(2000);
    assert.ok(E.w.notify > n1, '動いたあとにもう一度');
});

test('r9) ヒーローはポインター・指で少し傾く（最大 約 7°・6°）。離れるとリスナーが外れる', async () => {
    const E = makeEnv();
    await go(E);
    const hero = E.w.heroEls()[0];
    const tilt = kids(kids(kids(hero, hero.children.length - 1), 0), 0); // hero > fly > bob > tilt
    E.w.fire('pointermove', { clientX: 390, clientY: 0 });
    E.w.frames(2);
    assert.equal(parseFloat(tilt.style.props['--rfx-ry']), 7);
    assert.equal(parseFloat(tilt.style.props['--rfx-rx']), 6);
    E.w.fire('pointerup', { pointerType: 'touch' });
    E.w.frames(2);
    assert.equal(parseFloat(tilt.style.props['--rfx-ry']), 0);
    E.w.fire('pointermove', { clientX: NaN, clientY: 5 }); // 不正な値は無視
    E.fx().leave();
    assert.equal((E.w.docL.pointermove || []).length, 0);
    assert.equal((E.w.docL.pointerup || []).length, 0);
});

test('r10) 背景: 粒は30個まで・タブが隠れたら止まる・画面外で止まる・紙吹雪は最初多め→だんだん減って数片になる', async () => {
    for (const id of THEMES) {
        const E = makeEnv();
        await go(E, { themeId: id });
        const amb = E.fx() && E.w.ambientEls();
        assert.equal(amb.length, 1, id + ': canvas は1つ');
        assert.equal(amb[0].getAttribute('aria-hidden'), 'true');
        E.w.frames(30);
        const n = E.sb.StageResultAmbient.MAX_PARTICLES;
        assert.equal(n, 30);
        assert.ok(amb[0].ctx.calls > 0, id + ': 描いている');
        // 隠れたら rAF が止まる → 戻ったら再開
        E.w.hidden = true; E.w.fire('visibilitychange');
        assert.equal(E.w.rafs.size, 0, id + ': 隠れたら止まる');
        E.w.hidden = false; E.w.fire('visibilitychange');
        assert.equal(E.w.rafs.size, 1, id + ': 戻ったら再開');
        // 画面外
        const io = E.w.ios.find((i) => i.targets.has(amb[0]));
        io.cb([{ target: amb[0], isIntersecting: false }]);
        assert.equal(E.w.rafs.size, 0, id + ': 画面外で止まる');
        io.cb([{ target: amb[0], isIntersecting: true }]);
        assert.equal(E.w.rafs.size, 1);
        E.fx().leave();
    }
    const P = makeEnv();
    await go(P, { themeId: 'pop' });
    P.w.frames(12);
    const early = P.w.ambientEls()[0].ctx.calls;
    assert.ok(early > 0);
    // 内部の粒の数は state に出さないので、再生成した小さな観測用の ambient で数える
    const A = P.sb.StageResultAmbient.create({ kind: 'pop' });
    P.sb.document.body.appendChild(A.el); A.start();
    P.w.frames(3);
    const c0 = A.count();
    assert.ok(c0 >= 14 && c0 <= 30, '最初は多め: ' + c0);
    P.w.frames(900); // 約 30 秒
    const c1 = A.count();
    assert.ok(c1 < c0 && c1 >= 3 && c1 <= 8, '数片だけ漂う: ' + c0 + ' → ' + c1);
    A.destroy();
});

test('r11) 後始末: 離れる・もう一度・テーマを変える をくり返しても、rAF・タイマー・observer・リスナー・canvas・追加の DOM・クラスが増えない', async () => {
    for (const id of THEMES) {
        const E = makeEnv();
        const base = E.w.pending();
        for (let i = 0; i < 12; i++) {
            await go(E, { themeId: THEMES[(THEMES.indexOf(id) + i) % 3], skipped: i % 3 === 0 });
            E.w.frames(5);
            assert.equal(E.w.heroEls().length, 1, '動いている間も1つだけ');
            assert.equal(E.w.ambientEls().length, 1);
            if (i % 2) E.fx().leave(); // 離れずに次の enter が来ても（enter が先に片付ける）増えない
        }
        E.fx().leave();
        assert.deepEqual(E.w.pending(), base, id + ': 待ち・見張り・リスナーが元に戻る');
        assert.equal(E.w.heroEls().length, 0);
        assert.equal(E.w.ambientEls().length, 0);
        assert.equal(E.sb.document.body.dataset.rfx, undefined);
        assert.equal(E.sb.document.body.dataset.rfxMode, undefined);
        assert.equal(E.fx().isActive(), false);
        assert.equal(E.w.canvases.filter((c) => c.width > 0 && /rfx-/.test(c.className)).length, 0, '追加した canvas は 0x0');
        assert.ok(E.w.canvases.every((c) => c.width === 0 || !/rfx-/.test(c.className)));
        const dirty = Object.keys(E.w.els).filter((k) => /\b(rfx-rise|rfx-late|rfx-in)\b/.test(E.w.els[k].className) || Object.keys(E.w.els[k].style.props).some((p) => /rfx/.test(p)));
        assert.deepEqual(dirty, [], 'クラスと変数が残らない');
        assert.equal(E.w.els['rc-title'].getAttribute('data-rfx-text'), null);
        assert.ok(E.w.ios.every((i) => i.disconnected), 'observer は全部 disconnect');
        assert.equal(E.fx().leave(), false, '2回目の leave は何もしない');
    }
});

test('r12) 入る前に別のことが起きても落ちない: 結果の DOM が無い・結果が無い・部品の一部が壊れていても enter は例外を出さない', async () => {
    const E = makeEnv();
    assert.equal(E.fx().enter(null), false);
    assert.equal(E.fx().enter({ themeId: 'chrono' }), false);
    delete E.w.els['result-card'];
    assert.equal(E.fx().enter({ result: RESULT, themeId: 'chrono' }), false);
    const F = makeEnv();
    F.sb.StageResultAmbient.create = () => { throw new Error('boom'); };
    F.sb.IntersectionObserver = class { constructor() { throw new Error('io boom'); } };
    await go(F);
    assert.equal(F.w.heroEls().length, 1, '背景と observer が壊れても、ヒーローと順に現れるほうは動く');
    assert.ok(F.w.els['rc-title'].classList.contains('rfx-rise'));
    F.fx().leave();
    assert.equal(F.w.pending().timers, 0);
    const G = makeEnv(); // 部品の途中で例外が出ても、あとの部品（背景・音）は続き、warn を出す
    G.w.els['rc-title'].setAttribute = () => { throw new Error('attr boom'); };
    await go(G);
    assert.ok(G.w.warns.some((x) => /part failed/.test(x)), '部品の失敗は warn');
    assert.equal(G.w.ambientEls().length, 1, '背景は動く');
    await G.w.advance(700);
    assert.deepEqual(G.w.audio, ['rfxChrono'], '音も鳴る');
    G.fx().leave();
    assert.deepEqual(G.w.pending(), makeEnv().w.pending(), '部品が壊れても後始末は済む');
});
