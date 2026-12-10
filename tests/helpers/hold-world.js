/** 待機・controller のテスト用の、偽の DOM・偽の時計・読み込み済みモジュールの世界（stage-hold.test.js と共有） */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

/** 偽の時計・偽の DOM・読み込み済みのモジュールを持つ、独立した世界 */
function makeWorld(files, extra) {
    const w = { t: 0, seq: 0, timers: [], docL: {}, winL: {}, els: {} };
    const classList = (el) => ({ add: (...k) => k.forEach((x) => el.classes.add(x)), remove: (...k) => k.forEach((x) => el.classes.delete(x)), toggle() {}, contains: (k) => el.classes.has(k) });
    const mkEl = (tag) => {
        const el = {
            tagName: String(tag).toUpperCase(), className: '', textContent: '', value: '', checked: true, disabled: false, hidden: false, type: '',
            dataset: {}, style: { props: {}, setProperty(k, v) { this.props[k] = v; } }, children: [], parentNode: null, clientWidth: 300, listeners: 0, classes: new Set(),
            get firstChild() { return el.children[0] || null; },
            append(...k) { k.forEach((x) => el.appendChild(x)); },
            appendChild(k) { el.children.push(k); k.parentNode = el; return k; },
            removeChild(k) { el.children = el.children.filter((x) => x !== k); k.parentNode = null; return k; },
            replaceChildren() { el.children.forEach((k) => { k.parentNode = null; }); el.children = []; },
            addEventListener(t, f) { el.listeners++; (el.on = el.on || {})[t] = ((el.on || {})[t] || []).concat(f); }, removeEventListener() { el.listeners--; },
            setAttribute() {}, getAttribute() { return null; }, focus(o) { w.focus = (w.focus || []).concat([o]); }, closest() { return null; },
            set innerHTML(v) { el._html = v; }
        };
        el.classList = classList(el);
        return el;
    };
    const getEl = (id) => (w.els[id] = w.els[id] || mkEl('div'));
    const sb = {
        console, performance: { now: () => w.t }, DOMException, AbortController,
        setTimeout: (fn, ms) => { const id = ++w.seq; w.timers.push({ id, at: w.t + Math.max(0, ms || 0), fn }); return id; },
        clearTimeout: (id) => { w.timers = w.timers.filter((x) => x.id !== id); },
        requestAnimationFrame: () => 0, cancelAnimationFrame() {},
        document: {
            body: { dataset: {} }, documentElement: { clientWidth: 390, clientHeight: 844 },
            getElementById: getEl, querySelector: () => null, createElement: mkEl,
            addEventListener(t, f) { w.docL[t] = (w.docL[t] || []).concat(f); },
            removeEventListener(t, f) { w.docL[t] = (w.docL[t] || []).filter((x) => x !== f); }
        },
        addEventListener(t, f) { w.winL[t] = (w.winL[t] || []).concat(f); },
        removeEventListener() {}, scrollTo() {}, innerWidth: 390, innerHeight: 844
    };
    sb.globalThis = sb;
    Object.assign(sb, extra || {});
    vm.createContext(sb);
    files.forEach((f) => vm.runInContext(read(f), sb, { filename: f }));
    return { w, sb, mkEl };
}
/** 偽の時計を進める（期限の来たタイマーを順に実行） */
async function advance(W, ms) {
    const end = W.w.t + ms;
    for (;;) {
        const due = W.w.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!due) break;
        W.w.timers = W.w.timers.filter((x) => x !== due);
        W.w.t = Math.max(W.w.t, due.at);
        due.fn(); await flush();
    }
    W.w.t = end; await flush();
}
const fire = async (W, type, ev) => { (W.w.docL[type] || []).slice().forEach((f) => f(ev)); await flush(); };
const tap = (W, target) => fire(W, 'click', { target: target || { closest: () => null } });

function appWorld(reduced) {
    const W = makeWorld(['js/stage/stage-contract.js', 'js/stage/stage-effects.js'], {
        matchMedia: () => ({ matches: !!reduced })
    });
    const sb = W.sb;
    const logs = { errors: [] };
    sb.console = { log() {}, warn() {}, error: (...a) => logs.errors.push(a.join(' ')) };
    const NOOP = { burst() {}, ambient() {}, size: () => ({ w: 0, h: 0 }), destroy() {} };
    sb.StageEffects = Object.assign({}, sb.StageEffects, { createParticleField: () => NOOP });
    const $ = (id) => sb.document.getElementById(id);
    sb.StageUI = {
        $, initForm() {}, readForm: () => ({ year: '1990', month: '8', day: '20', leapYearAdjust: true }), writeForm() {}, showError(m) { logs.error = m; },
        renderChips() {}, markChip() {}, setSoundButton() {}, fitTitle() {}, renderResult(r) { logs.rendered = r.key; }
    };
    logs.audio = { stopAll: 0 };
    sb.StageAudio = { unlock() {}, play: () => true, stopAll() { logs.audio.stopAll++; }, toggleMuted: () => false, isMuted: () => false };
    vm.runInContext(read('js/stage/themes/wamodern.js'), sb);
    vm.runInContext(read('js/stage/themes/pop.js'), sb);
    vm.runInContext(read('js/stage/themes/fever.js'), sb);
    vm.runInContext(read('js/stage/themes/tarot.js'), sb);
    // 試験用: 待機するテーマと、待機しないテーマ（自動演出 4600ms）
    const seen = {};
    sb.StageThemes.register({
        id: 'holdy', label: 'h', shortLabel: 'h', description: 'h', duration: 4600, holdsForTap: true,
        async play(ctx) {
            seen.holdy = typeof ctx.holdBegin;
            await ctx.effects.sleep(4600, ctx.signal);
            ctx.holdBegin();
            seen.held = true;
            await new Promise((res) => { seen.release = res; ctx.signal.addEventListener('abort', res, { once: true }); });
        }
    });
    sb.StageThemes.register({
        id: 'plain', label: 'p', shortLabel: 'p', description: 'p', duration: 4600,
        async play(ctx) { seen.plain = typeof ctx.holdBegin; await ctx.effects.sleep(4600, ctx.signal); seen.plainEnded = true; }
    });
    sb.StageThemes.register({
        id: 'plain2', label: 'q', shortLabel: 'q', description: 'q', duration: 4600,
        async play(ctx) { await ctx.effects.sleep(60000, ctx.signal); } // 待機なしで止まったままのテーマ
    });
    sb.StageThemes.register({
        id: 'stuck', label: 's', shortLabel: 's', description: 's', duration: 4600, holdsForTap: true,
        async play(ctx) { await ctx.effects.sleep(60000, ctx.signal); } // 待機に入らない（holdBegin を呼ばない）まま止まるテーマ
    });
    sb.StageEngines.register({
        id: 'dummy', label: 'd', validate: () => ({ ok: true, message: '' }),
        compute: () => ({ engine: 'dummy', key: '114', badge: 'KIN 114', title: 't', subtitle: 's', lead: 'l', message: 'm', keywords: ['a'], accent: '#c0a050', rarity: { score: 0, rank: 'R', tags: [] }, details: [{ label: 'L', value: 'V' }] })
    });
    vm.runInContext(read('js/stage/stage-controller.js'), sb);
    return { W, sb, seen, logs };
}
const runApp = (A, theme) => {
    A.sb.StageApp.setTheme(theme);
    const o = { done: false };
    A.sb.StageApp.run({ engine: 'dummy' }).then((r) => { o.done = true; o.r = r; });
    return o;
};


module.exports = { read, flush, makeWorld, advance, fire, tap, appWorld, runApp };
