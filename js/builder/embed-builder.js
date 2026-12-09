/**
 * 占い師向け「埋め込みコード生成ツール」の画面の動き
 * 依存: StageParams / StageThemes（登録だけ）/ StageEmbed / BuilderCopy
 *
 * 安全の決まり:
 *  - 入力した文字を HTML として組み立てない（表示は textContent / value だけ）。
 *  - href に入れる URL は StageEmbed.buildStageUrl の戻り値だけ。
 */
(function (root) {
    'use strict';

    const doc = root.document;
    const P = root.StageParams;
    const E = root.StageEmbed;
    const Copy = root.BuilderCopy;

    const PREVIEW_DELAY = 400;            // 入力が止まってからプレビューを切り替えるまで(ms)
    const PV_HEIGHT = { min: 320, max: 2400 }; // プレビューの高さの範囲(px)
    const SAMPLE_INPUT = { year: 1990, month: 5, day: 15, leapYearAdjust: true };
    const COPIED_MS = 2000;
    const MANUAL_MS = 8000;
    const HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/;

    const $ = (id) => doc.getElementById(id);
    const el = {
        form: $('b-form'), brand: $('f-brand'), lock: $('f-lock'), ctaUrl: $('f-cta-url'), ctaText: $('f-cta-text'),
        base: $('f-base'), height: $('f-height'), auto: $('f-auto'), themes: $('theme-cards'),
        frame: $('pv-frame'), wrap: $('pv-wrap'), empty: $('pv-empty'), sample: $('pv-sample'), sampleNote: $('pv-sample-note'),
        outUrl: $('out-url'), outCode: $('out-code'), openUrl: $('open-url'), copyUrl: $('copy-url'), copyCode: $('copy-code')
    };

    // ---------- テーマ一覧（stage 本体と同じ登録内容を読む） ----------
    function loadThemes() {
        const T = root.StageThemes;
        const list = T && typeof T.list === 'function' ? T.list() : [];
        if (list.length) {
            return list.map((t) => ({ id: t.id, label: t.label, description: t.description, color: t.themeColor || '' }));
        }
        return P.DEFAULT_THEME_IDS.map((id) => ({ id, label: id, description: '', color: '' }));
    }
    const THEMES = loadThemes();
    const THEME_IDS = THEMES.map((t) => t.id);

    function node(tag, className, text) {
        const n = doc.createElement(tag);
        if (className) n.className = className;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    function renderThemes() {
        THEMES.forEach((t, i) => {
            const label = node('label', 'b-theme');
            const input = node('input');
            input.type = 'radio';
            input.name = 'theme';
            input.value = t.id;
            input.checked = i === 0;
            const body = node('span', 'b-theme-body');
            const swatch = node('span', 'b-swatch');
            swatch.setAttribute('aria-hidden', 'true');
            if (HEX_COLOR.test(t.color)) swatch.style.backgroundColor = t.color;
            const text = node('span', 'b-theme-text');
            text.append(node('strong', 'b-theme-name', t.label), node('small', 'b-theme-desc', t.description));
            body.append(swatch, text);
            label.append(input, body);
            el.themes.appendChild(label);
        });
    }

    // ---------- 入力の読み取り ----------
    function selectedTheme() {
        const r = el.form.querySelector('input[name="theme"]:checked');
        return r ? r.value : THEME_IDS[0];
    }

    function readForm() {
        return {
            brand: el.brand.value, theme: selectedTheme(), lockTheme: el.lock.checked,
            ctaUrl: el.ctaUrl.value, ctaText: el.ctaText.value,
            base: el.base.value, height: el.height.value, autoHeight: el.auto.checked
        };
    }

    function heightOf(raw) {
        const s = String(raw).trim();
        return s === '' ? E.HEIGHT.def : E.clampHeight(s);
    }

    // ---------- 表示（textContent だけ） ----------
    function setMsg(id, text, kind) {
        const p = $(id);
        p.textContent = text || '';
        p.hidden = !text;
        p.classList.toggle('b-msg-err', kind === 'err');
        p.classList.toggle('b-msg-warn', kind === 'warn');
    }

    function setCount(id, value, max) {
        const used = Array.from(String(value).trim()).length;
        const p = $(id);
        const over = used > max;
        p.textContent = over ? (used - max) + '文字超えています（' + max + '文字までです）' : 'あと' + (max - used) + '文字';
        p.classList.toggle('b-count-over', over);
    }

    function setInvalid(input, on) {
        if (on) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
    }

    function renderMessages(form, errors) {
        setCount('count-brand', form.brand, P.LIMITS.brand);
        setCount('count-cta-text', form.ctaText, P.LIMITS.ctaText);
        setMsg('err-brand', errors.brand, 'err');
        setMsg('err-cta-url', errors.ctaUrl, 'err');
        setMsg('err-cta-text', errors.ctaText, 'err');
        setInvalid(el.brand, !!errors.brand);
        setInvalid(el.ctaUrl, !!errors.ctaUrl);
        setInvalid(el.ctaText, !!errors.ctaText);

        const base = E.resolveBase(form.base);
        const baseKind = !base.ok ? 'err' : (!base.isPublic || base.message ? 'warn' : '');
        setMsg('msg-base', base.message, baseKind);
        setInvalid(el.base, !base.ok);

        const raw = String(form.height).trim();
        const clamped = heightOf(raw);
        const odd = raw !== '' && String(clamped) !== String(Math.round(Number(raw)));
        setMsg('msg-height', odd ? clamped + 'px で作ります（' + E.HEIGHT.min + '〜' + E.HEIGHT.max + 'px の範囲に直しました）。' : '', 'warn');
        return base;
    }

    function renderOutputs(form, config) {
        const heightPx = heightOf(form.height);
        const lineUrl = E.buildStageUrl(form.base, config, { embed: false });
        const previewUrl = E.buildStageUrl(form.base, config, { embed: true });
        const code = E.buildIframeCode(form.base, config, { height: heightPx, autoHeight: form.autoHeight });

        el.outUrl.value = lineUrl;
        el.outCode.value = code;
        el.copyUrl.disabled = !lineUrl;
        el.copyCode.disabled = !code;
        if (lineUrl) {
            el.openUrl.href = lineUrl; // StageEmbed.buildStageUrl の戻り値だけを入れる
            el.openUrl.hidden = false;
        } else {
            el.openUrl.removeAttribute('href');
            el.openUrl.hidden = true;
        }
        return previewUrl;
    }

    // ---------- プレビュー ----------
    let previewTimer = 0;
    let appliedUrl = null; // 最後に iframe へ入れた URL（変わったときだけ src を変える）

    function sampleApp() {
        try {
            const app = el.frame.contentWindow && el.frame.contentWindow.StageApp;
            return app && typeof app.run === 'function' ? app : null;
        } catch (e) {
            return null; // 別の配信元・file:// などでは触れない
        }
    }

    function updateSampleUi() {
        if (el.frame.hidden) { el.sample.hidden = true; el.sampleNote.hidden = true; return; }
        const ok = !!sampleApp();
        el.sample.hidden = !ok;
        el.sampleNote.hidden = ok;
    }

    function applyPreview(url) {
        if (url === appliedUrl) return;
        appliedUrl = url;
        if (!url) {
            el.frame.hidden = true;
            el.empty.hidden = false;
            updateSampleUi();
            return;
        }
        el.sample.hidden = true;
        el.sampleNote.hidden = true;
        el.empty.hidden = true;
        el.frame.hidden = false;
        el.frame.src = url;
    }

    function schedulePreview(url, immediate) {
        root.clearTimeout(previewTimer);
        if (url === appliedUrl) return;
        if (immediate) { applyPreview(url); return; }
        previewTimer = root.setTimeout(() => applyPreview(url), PREVIEW_DELAY);
    }

    function bindPreview() {
        el.frame.addEventListener('load', updateSampleUi);

        el.sample.addEventListener('click', () => {
            const app = sampleApp();
            if (!app) { updateSampleUi(); return; }
            try {
                Promise.resolve(app.run(Object.assign({}, SAMPLE_INPUT))).catch(() => {});
            } catch (e) { updateSampleUi(); }
        });

        const buttons = Array.from(doc.querySelectorAll('.b-seg-btn'));
        buttons.forEach((b) => b.addEventListener('click', () => {
            buttons.forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
            el.wrap.style.setProperty('--pv-w', Number(b.dataset.width) + 'px');
        }));

        // stage からの高さ通知は、このプレビューの iframe から届いたものだけ反映する
        root.addEventListener('message', (e) => {
            const win = el.frame.contentWindow;
            if (!win || e.source !== win) return;
            const d = e.data;
            if (!d || d.type !== 'stage:height') return;
            const h = Number(d.height);
            if (!Number.isFinite(h) || h <= 0) return;
            el.frame.style.height = Math.min(PV_HEIGHT.max, Math.max(PV_HEIGHT.min, Math.ceil(h))) + 'px';
        });
    }

    // ---------- コピー ----------
    const statusTimers = new Map();

    function showStatus(statusEl, text, ms) {
        root.clearTimeout(statusTimers.get(statusEl));
        statusEl.textContent = text;
        statusTimers.set(statusEl, root.setTimeout(() => { statusEl.textContent = ''; }, ms));
    }

    function bindCopy() {
        doc.querySelectorAll('[data-copy-from]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const source = $(btn.dataset.copyFrom);
                const status = $(btn.dataset.status);
                Copy.copyFrom(source).then((r) => {
                    if (r === 'ok') showStatus(status, 'コピーしました', COPIED_MS);
                    else showStatus(status, '選択されている文字を長押し（または Ctrl+C）でコピーしてください', MANUAL_MS);
                });
            });
        });
    }

    // ---------- 全体の更新 ----------
    function render(immediatePreview) {
        const form = readForm();
        const n = E.normalizeConfig(form, THEME_IDS);
        renderMessages(form, n.errors);
        const previewUrl = renderOutputs(form, n.config);
        schedulePreview(previewUrl, immediatePreview);
    }

    function defaultBase() {
        try { return new URL('stage.html', root.location.href).href; } catch (e) { return ''; }
    }

    function init() {
        renderThemes();
        el.ctaText.placeholder = P.DEFAULT_CTA_TEXT;
        el.base.value = defaultBase();
        el.height.min = String(E.HEIGHT.min);
        el.height.max = String(E.HEIGHT.max);
        el.height.value = String(E.HEIGHT.def);
        $('hint-height').textContent = E.HEIGHT.min + '〜' + E.HEIGHT.max + 'px の間で入れます（初期値 ' + E.HEIGHT.def + 'px）。';

        el.form.addEventListener('submit', (e) => e.preventDefault());
        el.form.addEventListener('input', () => render(false));
        el.form.addEventListener('change', () => render(false));
        bindPreview();
        bindCopy();
        render(true);
    }

    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
    else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
