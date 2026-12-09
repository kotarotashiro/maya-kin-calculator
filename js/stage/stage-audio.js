/**
 * Stage Edition: Web Audio だけで作る効果音エンジン（外部音声ファイルなし）
 *
 * - unlock() は「診断スタート」ボタンの click 内で呼ぶ（AudioContext の生成と resume）。
 * - ミュート状態は localStorage に保存（保存できなくても落ちない）。
 * - 効果音のレシピは stage-sounds.js が StageAudio.defineSound(name, fn) で登録する。
 */
(function (root) {
    'use strict';

    const STORE_KEY = 'stage.muted';
    const MASTER_GAIN = 0.3;

    let ctx = null;
    let master = null;
    let bus = null;        // stopAll で素早くフェードアウトするための一時バス
    let noiseBuf = null;
    let muted = false;
    const sounds = {};

    try { muted = root.localStorage.getItem(STORE_KEY) === '1'; } catch (e) { muted = false; }

    function newBus() {
        bus = ctx.createGain();
        bus.gain.value = 1;
        bus.connect(master);
    }

    /** AudioContext を作って resume。必ずユーザー操作（click）の中で呼ぶ。 */
    function unlock() {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return false;
        try {
            if (!ctx) {
                ctx = new AC();
                master = ctx.createGain();
                master.gain.value = MASTER_GAIN;
                const comp = ctx.createDynamicsCompressor();
                master.connect(comp);
                comp.connect(ctx.destination);
                newBus();
                // iOS 対策: 無音の短いバッファを鳴らして出力を有効にする
                const silent = ctx.createBuffer(1, 1, 22050);
                const src = ctx.createBufferSource();
                src.buffer = silent;
                src.connect(ctx.destination);
                src.start(0);
            }
            // iOS は 'interrupted'（他アプリから戻った時）になることもあるので、running 以外は resume を試す
            if (ctx.state !== 'running' && ctx.state !== 'closed' && typeof ctx.resume === 'function') {
                const p = ctx.resume();
                if (p && typeof p.catch === 'function') p.catch(() => {});
            }
            return true;
        } catch (e) {
            if (!bus) { ctx = null; master = null; bus = null; }
            return false;
        }
    }

    function getNoise() {
        if (!noiseBuf) {
            const len = Math.floor(ctx.sampleRate);
            noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = noiseBuf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        }
        return noiseBuf;
    }

    /** 音符1つ。o = { freq, freqEnd, type, at, dur, gain, attack, partials } */
    function tone(o) {
        const t0 = ctx.currentTime + (o.at || 0);
        const dur = o.dur || 0.3;
        const attack = o.attack === undefined ? 0.008 : o.attack;
        const peak = Math.max(0.0002, o.gain === undefined ? 0.3 : o.gain);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(o.freq, t0);
        if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g);
        g.connect(bus);
        osc.start(t0);
        osc.stop(t0 + dur + 0.05);
    }

    /** ノイズ1発。o = { at, dur, gain, filter:'lowpass'|'bandpass'|'highpass', freq, q } */
    function noise(o) {
        const t0 = ctx.currentTime + (o.at || 0);
        const dur = o.dur || 0.1;
        const src = ctx.createBufferSource();
        src.buffer = getNoise();
        const f = ctx.createBiquadFilter();
        f.type = o.filter || 'bandpass';
        f.frequency.value = o.freq || 1000;
        f.Q.value = o.q || 1;
        const g = ctx.createGain();
        g.gain.setValueAtTime(Math.max(0.0002, o.gain === undefined ? 0.3 : o.gain), t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(f);
        f.connect(g);
        g.connect(bus);
        src.start(t0, Math.random() * 0.5);
        src.stop(t0 + dur + 0.05);
    }

    const api = { tone, noise, now: () => ctx.currentTime };

    const StageAudio = {
        MASTER_GAIN,
        defineSound(name, fn) { sounds[name] = fn; },
        hasSound(name) { return typeof sounds[name] === 'function'; },
        soundNames() { return Object.keys(sounds); },
        unlock,
        isReady() { return !!ctx; },
        isMuted() { return muted; },
        setMuted(v) {
            muted = !!v;
            try { root.localStorage.setItem(STORE_KEY, muted ? '1' : '0'); } catch (e) { /* 保存できなくても続行 */ }
            if (muted) StageAudio.stopAll();
        },
        toggleMuted() { StageAudio.setMuted(!muted); return muted; },
        /** 効果音を鳴らす。ミュート中・未アンロック中は何もしない。 */
        play(name, opts) {
            if (muted || !ctx || typeof sounds[name] !== 'function') return false;
            try {
                if (ctx.state !== 'running' && ctx.state !== 'closed' && typeof ctx.resume === 'function') {
                    const p = ctx.resume();
                    if (p && typeof p.catch === 'function') p.catch(() => {});
                }
                sounds[name](api, opts || {});
                return true;
            } catch (e) {
                return false;
            }
        },
        /** 鳴っている音を素早くフェードアウトして止める（スキップ時）。 */
        stopAll() {
            if (!ctx || !bus) return;
            try {
                const old = bus;
                const t = ctx.currentTime;
                old.gain.cancelScheduledValues(t);
                old.gain.setValueAtTime(old.gain.value, t);
                old.gain.linearRampToValueAtTime(0, t + 0.08);
                newBus();
                setTimeout(() => { try { old.disconnect(); } catch (e) { /* noop */ } }, 400);
            } catch (e) { /* noop */ }
        }
    };

    root.StageAudio = StageAudio;
})(typeof globalThis !== 'undefined' ? globalThis : this);
