/**
 * Stage Edition: シェアモーダルの初期フォーカスと Tab の循環（node:test。外部接続なし）
 * 開いた直後のフォーカスは panel（tabindex="-1"）。「閉じる」ボタンに枠が出ない。Tab・Shift+Tab・Esc・フォーカスの復帰は保つ。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

class El {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.ls = {}; this.parent = null; this.hidden = false; this.className = ''; this.textContent = ''; this.cls = new Set(); this.classList = { add: (c) => this.cls.add(c), remove: (c) => this.cls.delete(c), contains: (c) => this.cls.has(c) }; this.style = { setProperty() {} }; }
    appendChild(c) { c.parent = this; this.children.push(c); return c; }
    append(...cs) { cs.forEach((c) => this.appendChild(c)); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(t, f) { (this.ls[t] = this.ls[t] || []).push(f); }
    fire(t) { (this.ls[t] || []).slice().forEach((f) => f({ type: t, target: this, preventDefault() {}, stopPropagation() {} })); }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; }
    closest() { for (let x = this; x; x = x.parent) if (x.hidden) return x; return null; }
    all(out = []) { this.children.forEach((c) => { out.push(c); c.all(out); }); return out; }
    querySelectorAll() { return this.all().filter((n) => (n.tag === 'a' && n.href) || n.tag === 'button'); }
    focus() { this.doc.activeElement = this; }
    find(cls) { return this.all().find((n) => n.className.split(' ').includes(cls)); }
}

function world() {
    const doc = {
        body: new El('body'), activeElement: null, keys: [],
        createElement(tag) { const e = new El(tag); e.doc = doc; return e; },
        addEventListener(t, fn) { if (t === 'keydown') this.keys.push(fn); },
        removeEventListener(t, fn) { this.keys = this.keys.filter((f) => f !== fn); },
        contains(n) { return this.body.contains(n); },
        press(key, extra) {
            const ev = Object.assign({ key, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {} }, extra);
            this.keys.slice().forEach((f) => f(ev));
            return ev;
        }
    };
    doc.body.doc = doc;
    const blob = { size: 4, type: 'image/png' };
    const sb = {
        document: doc, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, File: function File() {}, navigator: {},
        innerHeight: 800,
        StageShareCard: { render: async () => ({ width: 1, height: 1 }), toBlob: async () => blob }
    };
    sb.globalThis = sb;
    vm.createContext(sb);
    vm.runInContext(read('js/stage/stage-share-ui.js'), sb);
    return { doc, sb };
}

test('s1) 開いた直後のフォーカスは panel（tabindex=-1）。閉じるボタンではない', async () => {
    const { doc, sb } = world();
    const opener = doc.createElement('button'); doc.body.appendChild(opener); opener.focus();
    const p = sb.StageShareUI.open({ result: { key: '114', badge: 'KIN 114', title: 't' }, themeId: 'pop' });
    const overlay = doc.body.children[doc.body.children.length - 1];
    const panel = overlay.find('share-panel');
    assert.equal(panel.attrs.tabindex, '-1');
    assert.equal(panel.attrs.role, 'dialog', '初期フォーカス先に名前と役割がある');
    assert.equal(panel.attrs['aria-modal'], 'true');
    assert.equal(panel.attrs['aria-labelledby'], overlay.find('share-title').id);
    assert.ok(!overlay.attrs.role && !overlay.attrs['aria-modal'] && !overlay.attrs['aria-labelledby'], 'overlay は背景だけ');
    assert.equal(doc.activeElement, panel, '初期フォーカスは panel');
    assert.notEqual(doc.activeElement, overlay.find('share-btn-ghost'));
    await p;
    assert.equal(doc.activeElement, panel, '画像ができてもフォーカスは動かない');
    sb.StageShareUI.close();
    assert.equal(doc.activeElement, opener, '閉じたら元の場所へ戻る');
});

test('s2) Tab の循環: panel から Tab で最初のボタン、Shift+Tab で最後のボタン。最後→最初、最初→最後。Esc で閉じる', async () => {
    const { doc, sb } = world();
    const opener = doc.createElement('button'); doc.body.appendChild(opener); opener.focus();
    await sb.StageShareUI.open({ result: { key: '114', badge: 'KIN 114', title: 't' }, themeId: 'pop' });
    const overlay = doc.body.children[doc.body.children.length - 1];
    const panel = overlay.find('share-panel');
    const btns = overlay.querySelectorAll().filter((n) => !n.closest());
    assert.ok(btns.length >= 2, '保存と閉じる');
    const first = btns[0], last = btns[btns.length - 1];
    assert.equal(last.className.includes('share-btn-ghost'), true);
    assert.equal(doc.activeElement, panel);
    let ev = doc.press('Tab');
    assert.ok(ev.prevented); assert.equal(doc.activeElement, first, 'panel から Tab → 最初のボタン');
    doc.activeElement = panel;
    ev = doc.press('Tab', { shiftKey: true });
    assert.ok(ev.prevented); assert.equal(doc.activeElement, last, 'panel から Shift+Tab → 最後のボタン（背後のページへ出ない）');
    doc.press('Tab'); assert.equal(doc.activeElement, first, '最後 → 最初');
    doc.press('Tab', { shiftKey: true }); assert.equal(doc.activeElement, last, '最初 → 最後');
    doc.activeElement = opener; // 背後へ出てしまっていても、Tab で中へ戻す
    doc.press('Tab'); assert.equal(doc.activeElement, first);
    doc.press('Escape');
    assert.ok(!doc.body.contains(overlay));
    assert.equal(doc.activeElement, opener);
    assert.equal(doc.keys.length, 0);
});

test('s3) 静的: share.css は panel の focus で枠を出さない。theme-pop.css のモーダルの間隔と単色の影', () => {
    const share = read('css/stage/share.css');
    assert.match(share, /\.share-panel:focus[^{]*\{ outline: none; \}/);
    const pop = read('css/stage/theme-pop.css');
    assert.match(pop, /\.share-actions \{ row-gap: 18px; column-gap: 12px; margin-bottom: 6px; \}/);
    assert.match(pop, /\.share-btn-primary \{[^}]*box-shadow: 0 5px 0 #2b2e4a, 0 10px 14px rgba\(43, 46, 74, \.18\)/);
    assert.match(pop, /\.share-btn-ghost \{ box-shadow: 0 4px 0 #2b2e4a; \}/);
    assert.match(pop, /\.share-btn-ghost:active \{ transform: translateY\(3px\); box-shadow: 0 1px 0 #2b2e4a; \}/);
});
