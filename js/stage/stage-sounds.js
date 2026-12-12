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

    // ---- chrono: 時計の刻み・幕ごとの「カチッ」・数える音・星が重なる和音（どれも静かに。溜め（4.85〜5.2 秒）は無音） ----
    def('rewind', (a) => { // 第1幕: 時計の針の細かい刻み（はじめは速く、止まる前にゆっくりに）と、静かに下がるやわらかい音。2.0 秒までに収まる
        let at = 0, gap = 0.055, f = 1700;
        for (let i = 0; i < 24 && at < 1.85; i++) {
            a.tone({ freq: f, type: 'triangle', dur: 0.05, gain: 0.03, at, attack: 0.002 });
            at += gap; gap *= 1.13; f *= 0.985;
        }
        a.tone({ freq: 520, freqEnd: 300, dur: 1.8, gain: 0.025, attack: 0.3 });
    });
    def('click', (a, o) => { // 幕の終わりに止まる瞬間の「カチッ」。step 1〜3（外輪・中輪・内輪）で少しずつ高く
        const s = Math.min(3, Math.max(1, Math.round(o.step) || 1)), f = 1500 + s * 180;
        a.noise({ dur: 0.03, gain: 0.12, filter: 'highpass', freq: 3500 });
        a.tone({ freq: f, freqEnd: f * 0.55, type: 'triangle', dur: 0.07, gain: 0.1, attack: 0.001 });
        a.tone({ freq: 190, freqEnd: 120, dur: 0.1, gain: 0.07, attack: 0.001, at: 0.005 }); // こつんという低い余韻
        a.tone({ freq: 2200 + s * 400, dur: 0.35, gain: 0.025, at: 0.01 });                    // 真鍮の小さな響き
    });
    def('spin', (a, o) => { // 第2幕: 光が目印を渡るたびの細かい刻み（だんだん間があき、音も少し下がる）。o.times = 渡る時刻（秒）
        const ts = (Array.isArray(o.times) ? o.times : []).filter((x) => Number.isFinite(x) && x >= 0 && x < 1.6).slice(0, 48);
        ts.forEach((t, i) => a.tone({ freq: 1900 - 700 * (i / Math.max(1, ts.length)), type: 'triangle', dur: 0.04, gain: 0.022, at: t, attack: 0.002 }));
    });
    const SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21]; // 第3幕: 数えるたびに、ドレミと上がる（最大13音）
    def('count', (a, o) => { // o.times = 目盛りが灯る時刻（秒）。最後の1つだけ、響きを少し長く
        const ts = (Array.isArray(o.times) ? o.times : []).filter((x) => Number.isFinite(x) && x >= 0 && x < 1.6).slice(0, SCALE.length);
        ts.forEach((t, i) => {
            const f = 523.25 * Math.pow(2, SCALE[i] / 12);
            a.tone({ freq: f, type: 'triangle', dur: 0.13, gain: 0.04, at: t, attack: 0.003 });
            if (i === ts.length - 1) a.tone({ freq: f * 2, dur: 0.5, gain: 0.03, at: t, attack: 0.004 });
        });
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
