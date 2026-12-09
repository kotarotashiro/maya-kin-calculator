/**
 * Stage Edition: 画面部品（DOM を触る側）。
 * 結果の文字は必ず textContent / createTextNode で入れる（innerHTML にデータを入れない）。
 */
(function (root) {
    'use strict';

    const doc = root.document;
    const $ = (id) => doc.getElementById(id);

    function mk(tag, cls, text) {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    function fillList(ul, items, cls) {
        ul.replaceChildren();
        items.forEach((t) => ul.appendChild(mk('li', cls, t)));
    }

    const StageUI = {
        $,

        /** 月・日の選択肢を作る */
        initForm() {
            const month = $('in-month'), day = $('in-day');
            for (let m = 1; m <= 12; m++) month.appendChild(Object.assign(mk('option', '', m + '月'), { value: String(m) }));
            for (let d = 1; d <= 31; d++) day.appendChild(Object.assign(mk('option', '', d + '日'), { value: String(d) }));
        },

        readForm() {
            return {
                year: $('in-year').value.trim(),
                month: $('in-month').value,
                day: $('in-day').value,
                leapYearAdjust: $('in-leap').checked
            };
        },

        writeForm(input) {
            if (!input) return;
            if (input.year !== undefined) $('in-year').value = String(input.year);
            if (input.month !== undefined) $('in-month').value = String(input.month);
            if (input.day !== undefined) $('in-day').value = String(input.day);
            if (input.leapYearAdjust !== undefined) $('in-leap').checked = !!input.leapYearAdjust;
        },

        showError(msg) {
            const e = $('form-error');
            e.textContent = msg || '';
            e.hidden = !msg;
        },

        /** テーマ切替チップ。onPick(id) を呼ぶ。 */
        renderChips(box, themes, onPick) {
            box.replaceChildren();
            themes.forEach((t) => {
                const b = mk('button', 'chip', t.shortLabel);
                b.type = 'button';
                b.dataset.themeId = t.id;
                b.setAttribute('aria-label', '演出テーマ: ' + t.label);
                b.addEventListener('click', () => onPick(t.id));
                box.appendChild(b);
            });
        },

        markChip(box, id) {
            Array.from(box.children).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeId === id)));
        },

        setSoundButton(muted) {
            const b = $('btn-sound');
            b.setAttribute('aria-pressed', String(!muted));
            b.setAttribute('aria-label', muted ? '音なし（タップで音ありに切り替え）' : '音あり（タップで音なしに切り替え）');
            $('sound-text').textContent = muted ? '音なし' : '音あり';
            b.classList.toggle('is-muted', muted);
        },

        /** 結果の見出し（紋章名）を1行に収める。カードが見えている時に呼ぶ。 */
        fitTitle() {
            const card = $('result-card');
            const len = Array.from($('rc-title').textContent).length || 1;
            const avail = card.clientWidth - 44;
            if (avail <= 0) return;
            card.style.setProperty('--rc-fit', Math.max(24, Math.floor(avail / (len * 1.2))) + 'px');
        },

        renderResult(r) {
            const card = $('result-card');
            card.style.setProperty('--accent', r.accent);
            card.dataset.rank = r.rarity.rank;
            card.dataset.engine = r.engine;
            $('rc-badge').textContent = r.badge;
            $('rc-rank').textContent = r.rarity.rank;
            $('rc-title').textContent = r.title;
            $('rc-subtitle').textContent = r.subtitle;
            $('rc-lead').textContent = r.lead;
            $('rc-message').textContent = r.message;
            fillList($('rc-keywords'), r.keywords, 'rc-keyword');
            fillList($('rc-tags'), r.rarity.tags.map((t) => t.label), 'rc-tag');
            $('rc-tags').hidden = r.rarity.tags.length === 0;
            const dl = $('rc-details');
            dl.replaceChildren();
            r.details.forEach((d) => {
                const row = mk('div', 'rc-row');
                row.append(mk('dt', '', d.label), mk('dd', '', d.value));
                dl.appendChild(row);
            });
        }
    };

    root.StageUI = StageUI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
