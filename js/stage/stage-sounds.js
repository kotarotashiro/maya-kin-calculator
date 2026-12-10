/**
 * Stage Edition: 効果音のレシピ集（Web Audio 合成のみ）
 * 各レシピは (api, opts) を受け取る。api = { tone, noise, now }。
 * 音量は控えめ。すべてエンベロープ付きでクリップしにくい作り。
 */
(function (root) {
    'use strict';
    const A = root.StageAudio;
    const def = (name, fn) => A.defineSound(name, fn);

    // ---- 共通 ----
    def('chime', (a) => { // 結果表示・低モーション用のやさしい1音
        a.tone({ freq: 880, dur: 1.1, gain: 0.16 });
        a.tone({ freq: 1320, dur: 0.9, gain: 0.08, at: 0.02 });
    });

    // ---- tarot: ハープ・ベル ----
    const HARP = [392, 523.25, 659.25, 783.99, 1046.5, 1318.5]; // G4 C5 E5 G5 C6 E6
    def('harp', (a, o) => {
        const notes = o.notes || HARP;
        notes.forEach((f, i) => {
            a.tone({ freq: f, dur: 1.4, gain: 0.17, at: i * 0.11, attack: 0.004 });
            a.tone({ freq: f * 2, dur: 0.6, gain: 0.04, at: i * 0.11 });
        });
    });
    def('bell', (a, o) => {
        const f = o.freq || 1046.5;
        [[1, 0.2, 2.2], [2.01, 0.09, 1.4], [2.76, 0.06, 1.0], [5.4, 0.025, 0.6]].forEach((p) => {
            a.tone({ freq: f * p[0], gain: p[1], dur: p[2], attack: 0.003 });
        });
    });
    def('sparkle', (a, o) => {
        const n = o.count || 7;
        for (let i = 0; i < n; i++) {
            a.tone({ freq: 2000 + Math.random() * 2600, dur: 0.35, gain: 0.035, at: i * 0.06 + Math.random() * 0.03 });
        }
    });

    // ---- wamodern: 鈴・拍子木・落款 ----
    def('suzu', (a) => {
        [[1, 0.1], [2.76, 0.07], [5.4, 0.04], [8.9, 0.02]].forEach((p, i) => {
            a.tone({ freq: 2300 * p[0], gain: p[1], dur: 1.3 - i * 0.2, attack: 0.002 });
        });
        [0.09, 0.2, 0.3].forEach((t) => a.tone({ freq: 3400 + t * 900, gain: 0.04, dur: 0.5, at: t, attack: 0.002 }));
    });
    def('hyoshigi', (a, o) => {
        const hit = (at) => {
            a.noise({ at, dur: 0.05, gain: 0.35, filter: 'bandpass', freq: 2400, q: 1.2 });
            a.tone({ freq: 820, freqEnd: 560, type: 'triangle', dur: 0.12, gain: 0.3, at, attack: 0.001 });
        };
        hit(0);
        if (o.double !== false) hit(0.17);
    });
    def('ton', (a) => { // 落款を押す重い音
        a.tone({ freq: 140, freqEnd: 48, dur: 0.5, gain: 0.5, attack: 0.002 });
        a.noise({ dur: 0.16, gain: 0.25, filter: 'lowpass', freq: 600, q: 0.7 });
        a.tone({ freq: 1760, dur: 0.9, gain: 0.04, at: 0.03 });
    });

    // ---- pop: ガチャ・宝箱 ----
    def('shake', (a, o) => {
        const n = o.count || 3;
        for (let i = 0; i < n; i++) {
            a.noise({ at: i * 0.07, dur: 0.05, gain: 0.18, filter: 'highpass', freq: 3000 });
            a.tone({ freq: 240 + (i % 2) * 60, type: 'square', dur: 0.05, gain: 0.05, at: i * 0.07 });
        }
    });
    def('pon', (a) => {
        a.tone({ freq: 280, freqEnd: 760, dur: 0.22, gain: 0.35, attack: 0.002 });
        a.tone({ freq: 1200, dur: 0.18, gain: 0.08, at: 0.03 });
    });
    def('picopico', (a, o) => {
        const base = o.base || 523.25;
        [0, 4, 7, 12].forEach((s, i) => {
            a.tone({ freq: base * Math.pow(2, s / 12), type: 'square', dur: 0.09, gain: 0.07, at: i * 0.075, attack: 0.002 });
        });
    });
    def('fanfare', (a) => { // 宝箱が開くファンファーレ
        const seq = [[523.25, 0], [659.25, 0.1], [783.99, 0.2], [1046.5, 0.3]];
        seq.forEach((n) => a.tone({ freq: n[0], type: 'triangle', dur: 0.22, gain: 0.2, at: n[1] }));
        [523.25, 659.25, 783.99, 1046.5].forEach((f) => a.tone({ freq: f, type: 'triangle', dur: 1.0, gain: 0.1, at: 0.45 }));
        a.tone({ freq: 2093, type: 'square', dur: 0.4, gain: 0.03, at: 0.45 });
    });

    // ---- chrono: 時計の巻き戻し・星が重なる和音（どちらも静かに） ----
    def('rewind', (a) => { // 時計の針が巻き戻る、細かい刻み（だんだん速く・高く）と、ゆっくり下がるやわらかい音
        let at = 0, gap = 0.2, f = 1500;
        for (let i = 0; i < 18 && at < 1.7; i++) {
            a.tone({ freq: f, type: 'triangle', dur: 0.05, gain: 0.03, at, attack: 0.002 });
            at += gap; gap = Math.max(0.045, gap * 0.82); f *= 1.04;
        }
        a.tone({ freq: 520, freqEnd: 260, dur: 1.7, gain: 0.03, attack: 0.3 });
    });
    def('unison', (a) => { // 星が重なる瞬間の澄んだ和音（C・E・G・高いC を同時に。長く静かに消える）
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
            a.tone({ freq: f, dur: 2.2, gain: 0.085 - i * 0.012, attack: 0.012 });
            a.tone({ freq: f * 2, dur: 1.1, gain: 0.018, attack: 0.008 });
        });
    });

    // ---- fever: カウントダウン・昇格 ----
    def('beep', (a, o) => {
        a.tone({ freq: o.freq || 880, type: 'square', dur: 0.16, gain: 0.12, attack: 0.002 });
    });
    def('sweep', (a, o) => {
        const d = o.dur || 0.45;
        a.tone({ freq: 180, freqEnd: 1800, type: 'sawtooth', dur: d, gain: 0.09, attack: 0.02 });
        a.noise({ dur: d, gain: 0.07, filter: 'bandpass', freq: 3000, q: 0.6 });
    });
    def('chord', (a, o) => { // 昇格の和音。step が上がるほど高く厚く
        const step = o.step || 1;
        const root0 = 261.63 * Math.pow(2, (step * 2) / 12);
        [1, 1.25, 1.5, 2].forEach((m) => {
            a.tone({ freq: root0 * m, type: 'sawtooth', dur: 0.5, gain: 0.07, attack: 0.004 });
        });
        a.tone({ freq: 90 + step * 10, freqEnd: 45, dur: 0.3, gain: 0.3, attack: 0.002 });
    });
    def('kira', (a, o) => {
        const n = o.count || 9;
        for (let i = 0; i < n; i++) {
            a.tone({ freq: 1800 + Math.random() * 3000, type: 'triangle', dur: 0.28, gain: 0.04, at: i * 0.045 });
        }
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
