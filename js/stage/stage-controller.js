/**
 * Stage Edition: 画面制御（入力 → 演出 → 結果）
 * 演出側から計算エンジンを直接触らない。必ず StageEngines のアダプター経由。
 * 黄金ルール: 自動演出は5秒以内（待機するテーマはその後、タップ待ち。星巡りの刻だけは約7秒の3幕）・スキップ可・低モーション対応・二重再生しない。
 */
(function (root) {
    'use strict';

    const doc = root.document;
    const UI = root.StageUI;
    const E = root.StageEffects;
    const THEME_KEY = 'stage.theme';
    const DEFAULT_THEME = 'chrono';
    const DEFAULT_ENGINE = 'maya';
    const REDUCED_MS = 900;
    const HOLD_SLACK = 1200;     // 待機するテーマの打ち切りの余裕（ms）
    const NON_HOLD_MAX = 5000;   // 待機しないテーマの自動演出の上限（ms）。契約の MAX_DURATION（10000）は星巡りの刻のために広げたもので、こちらは5秒の約束を守る
    const HOLD_LIMIT_MAX = 8500; // その上限（ms）。待機する3テーマ（星巡りの刻・タロット・ポップ。自動演出 7000ms）が 7000 + 1200 で収まる

    const state = { themeId: DEFAULT_THEME, running: false, abort: null, input: null, result: null, config: null };
    const embedUI = () => root.StageEmbedUI || null;

    const reduced = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const store = {
        get(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } },
        set(k, v) { try { root.localStorage.setItem(k, v); } catch (e) { /* 保存できなくても続行 */ } }
    };

    /** 結果ページの演出（stage-result-fx.js）を呼ぶ。読み込まれていなくても・中で失敗しても、画面の進行は今までどおり */
    function fxCall(method, arg) {
        const f = root.StageResultFx;
        if (!f || typeof f[method] !== 'function') return undefined;
        try { return f[method](arg); } catch (err) { console.warn('[stage] result fx ' + method + ' failed', err); return undefined; }
    }

    function setScreen(name) {
        if (name !== 'result') fxCall('leave'); // 結果ページを離れる（入力へ戻る・次の再生）: 演出の後始末
        doc.body.dataset.screen = name;
        UI.$('btn-skip').disabled = name !== 'play';
        if (name === 'result') {
            const h = UI.$('rc-title');
            h.setAttribute('tabindex', '-1');
            try { h.focus({ preventScroll: true }); } catch (e) { /* noop */ }
            root.scrollTo(0, 0);
        }
        if (embedUI()) embedUI().notifyHeight();
    }

    /** persist=false: URL で指定されたテーマは、お客さんの保存済みの好みを上書きしない */
    function setTheme(id, persist) {
        const theme = root.StageThemes.get(id);
        if (!theme) return false;
        state.themeId = id;
        doc.body.dataset.theme = id;
        if (persist !== false) store.set(THEME_KEY, id);
        UI.markChip(UI.$('theme-chips'), id);
        UI.$('theme-desc').textContent = theme.description;
        const meta = doc.querySelector('meta[name="theme-color"]');
        if (meta && theme.themeColor) meta.setAttribute('content', theme.themeColor);
        return true;
    }

    // 粒子の canvas が使えない環境用の「何もしない」代役
    const NOOP_FX = { burst() {}, ambient() {}, size() { return { w: 0, h: 0 }; }, destroy() {} };

    function clearEl(el) {
        if (!el) return;
        if (typeof el.replaceChildren === 'function') { el.replaceChildren(); return; }
        while (el.firstChild) el.removeChild(el.firstChild);
    }

    function nextThemeId() {
        const ids = root.StageThemes.list().map((t) => t.id);
        return ids[(ids.indexOf(state.themeId) + 1) % ids.length];
    }

    /** 演出に渡す生年月日（数値だけ）。全角数字（IME の「１９９０」）も半角にそろえる。形が崩れていれば渡さない（演出側は無くても動く） */
    function toInt(v) {
        let s = String(v == null ? '' : v);
        try { s = s.normalize('NFKC'); } catch (e) { /* 古い環境はそのまま */ }
        s = s.trim();
        return /^\d{1,4}$/.test(s) ? Number(s) : NaN;
    }
    function inputForTheme() {
        const i = state.input;
        if (!i || typeof i !== 'object') return undefined;
        const year = toInt(i.year), month = toInt(i.month), day = toInt(i.day);
        return [year, month, day].every(Number.isFinite) ? { year, month, day } : undefined;
    }

    /**
     * 演出を再生（結果表示の直前まで）。スキップ・時間超過・低モーションを一括管理。
     * 待機（任意）: theme.holdsForTap のテーマには ctx.holdBegin を渡す（低モーション設定のときは渡さない）。
     * テーマが自動演出を終えて「タップで結果へ」の待ちに入るとき holdBegin() を呼ぶと、打ち切りタイマーを外す
     * （タイマーは自動演出の部分だけに効く）。待機の中身（タップ・キー入力・後始末）はテーマ側。
     * 待機中も state.running は true のまま。スキップ・Escape は abort で今まで通り即座に結果へ。
     * 戻り値: スキップ・時間切れ（abort）で終わったら true（結果ページの演出を短めにする）。
     */
    async function playTheme(theme, result) {
        const ac = new AbortController();
        state.abort = ac;
        const { signal } = ac;
        const stageEl = UI.$('play-area');
        const isReduced = reduced();
        let fx = NOOP_FX;
        let timer = null;

        // 準備の途中で例外が出ても finally で必ず後始末する（演出画面のまま固まらないように）
        try {
            clearEl(stageEl);
            setScreen('play');
            try { fx = E.createParticleField(UI.$('fx-canvas')); } catch (err) {
                console.warn('[stage] particle field unavailable', err);
                fx = NOOP_FX;
            }
            const audio = {
                play: (n, o) => (signal.aborted ? false : root.StageAudio.play(n, o))
            };
            const planned = isReduced ? REDUCED_MS : root.StageThemes.durationOf(theme, result);
            // 待機しないテーマは5秒（NON_HOLD_MAX）を超えさせない。待機するテーマは、テーマ側が時間を数え始める時刻（isSupported の確認・準備のあと）が
            // こちらより遅れるぶんの余裕（+1200ms。上限は HOLD_LIMIT_MAX）を持たせる。余裕が無いと低速な端末で待機に入る前に打ち切られる
            const limit = (theme.holdsForTap && !isReduced)
                ? Math.min(HOLD_LIMIT_MAX, planned + HOLD_SLACK)
                : Math.min(NON_HOLD_MAX, planned + 300);
            timer = setTimeout(() => ac.abort(), limit);
            // 待機（タップして結果をみる）に入ったらスキップは要らない: 隠す（.ctl-skip:disabled は透明＋操作不可）。次の再生は setScreen('play') で元に戻る。
            // Escape・abort での即結果はそのまま効く（keydown は skip() を呼ぶだけでボタンの状態を見ない）
            const holdBegin = () => {
                if (signal.aborted) return; // abort 済み（古い再生の遅れた呼び出し）なら何もしない
                clearTimeout(timer); timer = null; UI.$('btn-skip').disabled = true;
                fxCall('prepare', { result, themeId: state.themeId }); // 待機のあいだに、結果ページの主役の画像とフォントを済ませておく（先読み。無くても今までどおり）
            };
            const aborted = new Promise((res) => signal.addEventListener('abort', res, { once: true }));

            if (isReduced) {
                stageEl.appendChild(E.el('p', 'rm-note', '診断中…'));
                audio.play('chime');
                await Promise.race([E.sleep(REDUCED_MS, signal), aborted]);
            } else {
                const ctx = { stageEl, result, audio, effects: E, fx, canvas: UI.$('fx-canvas'), signal, reduced: false };
                const inp = inputForTheme();
                if (inp) ctx.input = inp; // 任意。星巡りの刻の年号カウンターが「今日 → 生年月日」に使う
                if (theme.holdsForTap) ctx.holdBegin = holdBegin;
                await Promise.race([theme.play(ctx), aborted]);
            }
        } catch (err) {
            if (!E.isAbort(err)) console.error('[stage] theme error', err);
        } finally {
            clearTimeout(timer);
            if (signal.aborted) root.StageAudio.stopAll();
            try { fx.destroy(); } catch (err) { /* 後始末の失敗で止めない */ }
            clearEl(stageEl);
            state.abort = null;
        }
        return signal.aborted;
    }

    async function run(input) {
        if (state.running) return { ok: false, message: '演出中です。' };
        const inp = Object.assign({ engine: DEFAULT_ENGINE }, input || {});
        const adapter = root.StageEngines.get(inp.engine);
        if (!adapter) { UI.showError('診断エンジンが見つかりません。'); return { ok: false, message: 'no engine' }; }

        const v = adapter.validate(inp);
        if (!v.ok) { UI.showError(v.message); return v; }

        let result;
        try { result = adapter.compute(inp); } catch (err) {
            UI.showError(err && err.message ? err.message : '計算に失敗しました。');
            return { ok: false, message: String(err && err.message) };
        }
        const chk = root.validateStageResult(result);
        if (!chk.ok) {
            console.error('[stage] invalid StageResult', chk.errors);
            UI.showError('結果の形式が正しくありません。');
            return { ok: false, message: 'invalid result' };
        }

        if (root.StageShareUI && typeof root.StageShareUI.close === 'function') root.StageShareUI.close();
        UI.showError('');
        UI.writeForm(inp);
        state.running = true;
        state.input = inp;
        state.result = result;
        UI.$('btn-start').disabled = true;
        let skipped = false;
        try {
            skipped = await playTheme(root.StageThemes.get(state.themeId), result);
        } catch (err) {
            // 演出が失敗しても、結果は必ず見せる
            console.error('[stage] play failed', err);
        } finally {
            state.running = false;
            UI.$('btn-start').disabled = false;
        }
        fxCall('capture'); // 演出画面が見えているうちに、主役のいた位置を測る
        UI.renderResult(result);
        setScreen('result');
        UI.fitTitle();
        fxCall('enter', { result, themeId: state.themeId, skipped: skipped === true }); // 主役を結果ページの上へ・中身を順に・背景を動かす
        return { ok: true, result };
    }

    function skip() { if (state.abort) state.abort.abort(); }

    function bind() {
        UI.$('kin-form').addEventListener('submit', (e) => {
            e.preventDefault();
            root.StageAudio.unlock(); // ユーザー操作の中で AudioContext を作る
            run(UI.readForm());
        });
        UI.$('btn-start').addEventListener('click', () => root.StageAudio.unlock());
        UI.$('btn-skip').addEventListener('click', skip);
        UI.$('btn-sound').addEventListener('click', () => {
            root.StageAudio.unlock();
            UI.setSoundButton(root.StageAudio.toggleMuted());
        });
        UI.$('btn-again').addEventListener('click', () => { UI.showError(''); setScreen('input'); root.scrollTo(0, 0); });
        UI.$('btn-nexttheme').addEventListener('click', () => {
            root.StageAudio.unlock();
            if (state.running || !state.input || locked()) return;
            setTheme(nextThemeId());
            run(state.input);
        });
        UI.$('btn-share').addEventListener('click', () => {
            if (state.running || !state.result || !root.StageShareUI) return;
            root.StageShareUI.open({ result: state.result, themeId: state.themeId, brand: state.config ? state.config.brand : '' });
        });
        root.addEventListener('resize', () => { if (doc.body.dataset.screen === 'result') UI.fitTitle(); });
        doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') skip(); });
    }

    function locked() { return !!(state.config && state.config.lockTheme); }

    function init() {
        UI.initForm();
        const themes = root.StageThemes.list();
        // HP・公式LINE 向けの設定（URL パラメータ）。読み取りと安全化は StageEmbedUI → StageParams だけが行う
        state.config = embedUI() ? embedUI().init(themes.map((t) => t.id)) : null;
        UI.renderChips(UI.$('theme-chips'), themes, (id) => { if (!state.running && !locked()) setTheme(id); });
        const saved = store.get(THEME_KEY);
        const urlTheme = state.config && state.config.theme;
        if (urlTheme && root.StageThemes.get(urlTheme)) setTheme(urlTheme, false);
        else setTheme(root.StageThemes.get(saved) ? saved : (root.StageThemes.get(DEFAULT_THEME) ? DEFAULT_THEME : themes[0].id), !locked());
        UI.setSoundButton(root.StageAudio.isMuted());
        setScreen('input');
        bind();
    }

    root.StageApp = {
        setTheme(id) { return state.running ? false : setTheme(id); },
        run(input) { return run(input); },
        skip,
        getThemes() {
            return root.StageThemes.list().map((t) => ({ id: t.id, label: t.label, shortLabel: t.shortLabel, description: t.description, duration: t.duration }));
        },
        getState() { return { themeId: state.themeId, running: state.running, screen: doc.body.dataset.screen }; },
        /** URL パラメータから読んだ安全化済みの設定（屋号・CTA・embed・テーマ固定） */
        getConfig() { return embedUI() ? embedUI().get() : null; }
    };

    // body 末尾で読み込まれるので DOM は揃っている。念のため未完成なら待つ。
    if (doc.getElementById('kin-form')) init();
    else doc.addEventListener('DOMContentLoaded', init);
})(typeof globalThis !== 'undefined' ? globalThis : this);
