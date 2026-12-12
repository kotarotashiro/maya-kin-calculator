/**
 * 結果ページの演出（stage-result-fx / hero / ambient）のテスト用の、偽の DOM・時計・rAF・IntersectionObserver・描画関数の世界。
 * 外部接続なし。vm の中に本物のファイルを読み込み、結果ページの DOM（#screen-result の中身）を組み立てる。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

const RESULT = {
    engine: 'maya', key: '114', badge: 'KIN 114', title: '白い魔法使い', subtitle: '惑星の音', lead: 'どんなことも丸ごと受け止める人', message: 'メッセージ本文。',
    keywords: ['魔法', '受容', '仕上げ', '余白', '直感'], accent: '#c0a050', rarity: { score: 0, rank: 'R', tags: [{ id: 'x', label: '印' }] }, details: [{ label: 'L', value: 'V' }]
};

/** 偽の世界を作る。opts = { reduced, noIO, face: { chrono|tarot|pop: 'ok'|'throw'|'throwlate'|'missing' } }（throwlate = 下絵の canvas を作って reg に入れたあとで例外） */
function makeEnv(opts) {
    const o = opts || {};
    const w = { t: 0, seq: 0, timers: [], rafs: new Map(), docL: {}, winL: {}, ios: [], canvases: [], els: {}, draws: [], bigs: [], loads: [], audio: [], notify: 0, warns: [], scrolls: [], focused: [], hidden: false };
    const count = (l) => Object.keys(l).reduce((n, k) => n + l[k].length, 0);
    w.listeners = () => count(w.docL) + count(w.winL);

    class El {
        constructor(tag) {
            this.tagName = String(tag).toUpperCase(); this.className = ''; this.textContent = ''; this.hidden = false; this.disabled = false;
            this.dataset = {}; this.attrs = {}; this.children = []; this.parentNode = null; this.width = 300; this.height = 150; this.L = {};
            const st = { props: {}, setProperty(k, v) { if (v === '' || v == null) delete st.props[k]; else st.props[k] = String(v); }, getPropertyValue: (k) => st.props[k] || '' };
            this.style = st;
            const el = this;
            const arr = () => el.className.split(/\s+/).filter(Boolean);
            this.classList = {
                add(...k) { const a = arr(); k.forEach((x) => { if (!a.includes(x)) a.push(x); }); el.className = a.join(' '); },
                remove(...k) { el.className = arr().filter((x) => !k.includes(x)).join(' '); },
                contains: (k) => arr().includes(k)
            };
            if (this.tagName === 'CANVAS') w.canvases.push(this);
        }
        get firstChild() { return this.children[0] || null; }
        appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); this.children.push(c); c.parentNode = this; return c; }
        insertBefore(c, ref) {
            if (c.parentNode) c.parentNode.removeChild(c);
            const i = ref ? this.children.indexOf(ref) : -1;
            if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
            c.parentNode = this; return c;
        }
        removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
        setAttribute(k, v) { this.attrs[k] = String(v); }
        getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
        removeAttribute(k) { delete this.attrs[k]; }
        addEventListener(t, f) { (this.L[t] = this.L[t] || []).push(f); }
        removeEventListener(t, f) { this.L[t] = (this.L[t] || []).filter((x) => x !== f); }
        listenerCount() { return count(this.L); }
        focus(op) { w.focused.push(this.id || this.tagName); }
        getBoundingClientRect() {
            if (this.rect) return this.rect;
            if (/\brfx-hero\b/.test(this.className)) return { left: 20, top: 70, width: 350, height: 170 };
            if (this.id === 'play-area') return { left: 20, top: 64, width: 350, height: 608 };
            return { left: 0, top: 0, width: 0, height: 0 };
        }
        getContext(t) {
            if (this.tagName !== 'CANVAS' || t !== '2d') return null;
            const g = { calls: 0, clears: 0 };
            ['drawImage', 'fillRect', 'save', 'restore', 'translate', 'rotate', 'scale', 'setTransform', 'fillText', 'beginPath', 'arc', 'fill'].forEach((k) => { g[k] = () => { g.calls++; }; });
            g.clearRect = () => { g.calls++; g.clears++; };
            g.createRadialGradient = () => ({ addColorStop() {} });
            this.ctx = g;
            return g;
        }
    }
    const mk = (tag, id, cls, text) => { const e = new El(tag); if (id) { e.id = id; w.els[id] = e; } if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

    // ---- 結果ページの DOM（stage.html の #screen-result と同じ構造）----
    const screen = mk('section', 'screen-result'), card = mk('article', 'result-card', 'result-card');
    const top = mk('div', '', 'rc-top'); top.append = (...k) => k.forEach((x) => top.appendChild(x));
    top.append(mk('span', 'rc-badge'), mk('span', 'rc-rank'));
    const kw = mk('ul', 'rc-keywords'), tags = mk('ul', 'rc-tags'), brand = mk('p', 'rc-brand'), cta = mk('div', 'cta-box');
    brand.hidden = true; cta.hidden = true;
    [top, mk('h2', 'rc-title'), mk('p', 'rc-subtitle'), mk('p', 'rc-lead'), mk('blockquote', 'rc-message'), kw, tags, mk('dl', 'rc-details'), brand].forEach((x) => card.appendChild(x));
    const actions = mk('div', '', 'result-actions');
    ['btn-share', 'btn-again', 'btn-nexttheme'].forEach((id) => actions.appendChild(mk('button', id)));
    [card, cta, actions].forEach((x) => screen.appendChild(x));
    const body = mk('body'); body.appendChild(screen);
    const playArea = mk('div', 'play-area');
    ['btn-skip', 'btn-start'].forEach((id) => mk('button', id));

    /** renderResult と同じ内容を DOM に入れる（文字は textContent のみ） */
    w.fill = (r) => {
        w.els['rc-badge'].textContent = r.badge; w.els['rc-title'].textContent = r.title; w.els['rc-subtitle'].textContent = r.subtitle;
        w.els['rc-lead'].textContent = r.lead; w.els['rc-message'].textContent = r.message;
        kw.children = []; r.keywords.forEach((k) => kw.appendChild(mk('li', '', 'rc-keyword', k)));
        tags.children = []; tags.hidden = r.rarity.tags.length === 0; r.rarity.tags.forEach((t) => tags.appendChild(mk('li', '', 'rc-tag', t.label)));
    };
    w.fill(RESULT);

    // ---- 偽の時計・rAF ----
    const sb = {
        console: { log() {}, warn: (...a) => w.warns.push(a.join(' ')), error: (...a) => w.warns.push('E:' + a.join(' ')) }, AbortController, DOMException,
        performance: { now: () => w.t }, devicePixelRatio: 2, innerWidth: 390, innerHeight: 844,
        setTimeout: (fn, ms) => { const id = ++w.seq; w.timers.push({ id, at: w.t + Math.max(0, ms || 0), fn }); return id; },
        clearTimeout: (id) => { w.timers = w.timers.filter((x) => x.id !== id); },
        requestAnimationFrame: (fn) => { const id = ++w.seq; w.rafs.set(id, fn); return id; },
        cancelAnimationFrame: (id) => { w.rafs.delete(id); },
        matchMedia: (q) => ({ matches: !!w.reduced && /reduced-motion/.test(q) }),
        document: {
            body, documentElement: { clientWidth: 390, clientHeight: 844 }, get hidden() { return w.hidden; },
            getElementById: (id) => w.els[id] || null, createElement: (t) => new El(t), createElementNS: (ns, t) => new El(t),
            addEventListener(t, f) { (w.docL[t] = w.docL[t] || []).push(f); }, removeEventListener(t, f) { w.docL[t] = (w.docL[t] || []).filter((x) => x !== f); }
        },
        addEventListener(t, f) { (w.winL[t] = w.winL[t] || []).push(f); }, removeEventListener(t, f) { w.winL[t] = (w.winL[t] || []).filter((x) => x !== f); },
        scrollTo(x, y) { w.scrolls.push([x, y]); },
        StageEmbedUI: { notifyHeight() { w.notify++; } },
        StageAudio: { play(n) { w.audio.push(n); return true; } }
    };
    sb.globalThis = sb;
    w.reduced = !!o.reduced;
    if (!o.noIO) {
        sb.IntersectionObserver = class {
            constructor(cb, op) { this.cb = cb; this.op = op; this.targets = new Set(); this.disconnected = false; w.ios.push(this); }
            observe(t) { this.targets.add(t); } unobserve(t) { this.targets.delete(t); } disconnect() { this.targets.clear(); this.disconnected = true; }
        };
    }
    // ---- 偽の描画関数（本物の drawFront の代わり。呼ばれたか・どんな canvas を返したかを記録する）----
    const face = (id, mod, tex, key, dims) => {
        const mode = (o.face && o.face[id]) || 'ok';
        if (mode === 'missing') return;
        const m = {
            loadImage: (uri, signal) => { w.loads.push({ id, what: 'image', signal }); return Promise.resolve({ uri }); },
            loadFonts: () => { w.loads.push({ id, what: 'fonts' }); return Promise.resolve(); },
            drawFront(img, r, a, b) {
                w.draws.push({ id, img, title: r.title, cc: a && a.hex });
                if (mode === 'throw') throw new Error('draw boom');
                const reg = Array.isArray(a) ? a : b, cv = new El('canvas'); cv.width = dims[0]; cv.height = dims[1];
                if (reg) reg.push(cv);
                w.bigs.push(cv); // 大きい下絵の canvas（手放したか確かめる用）
                if (mode === 'throwlate') throw new Error('draw boom late');
                return cv;
            }
        };
        if (id === 'pop') m.candyColor = () => ({ hex: '#ff4558' });
        sb[mod] = m; sb[tex] = { [key]: 'data:image/jpeg;base64,AAAA' };
    };
    face('chrono', 'StageChronoFace', 'StageChronoTextures', 'medallion', [1024, 1024]);
    face('tarot', 'StageTarotFace', 'StageTarotTextures', 'front', [1024, 1536]);
    face('pop', 'StagePopMedal', 'StagePopTextures', 'medal', [1024, 1024]);
    vm.createContext(sb);
    ['js/stage/stage-result-hero.js', 'js/stage/stage-result-ambient.js', 'js/stage/stage-result-fx.js'].forEach((f) => vm.runInContext(read(f), sb, { filename: f }));

    /** 偽の時計を ms 進める（期限の来たタイマーを順に実行し、そのたびに非同期を流す） */
    w.advance = async (ms) => {
        const end = w.t + ms;
        for (;;) {
            const due = w.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
            if (!due) break;
            w.timers = w.timers.filter((x) => x !== due);
            w.t = Math.max(w.t, due.at); due.fn(); await flush();
        }
        w.t = end; await flush();
    };
    /** rAF を n フレーム（dt ms ずつ）進める */
    w.frames = (n, dt) => { for (let i = 0; i < n; i++) { w.t += dt || 33; const list = [...w.rafs.values()]; w.rafs.clear(); list.forEach((f) => f(w.t)); } };
    w.fire = (type, ev) => (w.docL[type] || []).slice().forEach((f) => f(ev));
    w.pending = () => ({ timers: w.timers.length, rafs: w.rafs.size, ios: w.ios.filter((i) => !i.disconnected).length, listeners: w.listeners() });
    w.heroEls = () => screen.children.filter((c) => /\brfx-hero\b/.test(c.className));
    w.ambientEls = () => body.children.filter((c) => /\brfx-ambient\b/.test(c.className));
    return { w, sb, mk, screen, card, body, fx: () => sb.StageResultFx };
}

module.exports = { makeEnv, read, flush, RESULT };
