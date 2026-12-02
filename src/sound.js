// 효과음과 분위기 소리 (파일 없이 Web Audio로 직접 만든다)
'use strict';

const Sound = (() => {
  let ctx = null;
  let master = null; // 효과음
  let bgmGain = null; // BGM과 꼬마 작가 타자 소리
  let bgmMuted = false;
  let ambientNodes = [];
  let ambientKind = 'off';
  let timers = [];
  let typingOn = false;
  let typingTimer = null;
  let isWorking = () => false;
  let volume = 0.5;

  function ensure() {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.6;
      master.connect(ctx.destination);
      bgmGain = ctx.createGain();
      bgmGain.gain.value = bgmMuted ? 0 : volume;
      bgmGain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function noiseBuffer(kind) {
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else {
        d[i] = w;
      }
    }
    return buf;
  }

  function loopNoise(kind, filters, gain) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(kind);
    src.loop = true;
    let node = src;
    for (const f of filters) {
      const bq = ctx.createBiquadFilter();
      bq.type = f.type;
      bq.frequency.value = f.freq;
      if (f.q) bq.Q.value = f.q;
      node.connect(bq);
      node = bq;
    }
    const g = ctx.createGain();
    g.gain.value = gain;
    node.connect(g).connect(bgmGain);
    src.start();
    ambientNodes.push(src, g);
    return g;
  }

  function blip(freq, dur, gain, type = 'sine', when = 0, out = null) {
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out || master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function click(gain, when = 0) {
    // 짧은 잡음 + 저음으로 키보드 소리 흉내
    const t = ctx.currentTime + when;
    const len = Math.floor(ctx.sampleRate * 0.03);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200 + Math.random() * 1400;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(bp).connect(g).connect(bgmGain);
    src.start(t);
    blip(140 + Math.random() * 40, 0.04, gain * 0.5, 'sine', when, bgmGain);
  }

  function every(minMs, maxMs, fn) {
    const loop = () => {
      const id = setTimeout(() => {
        fn();
        loop();
      }, minMs + Math.random() * (maxMs - minMs));
      timers.push(id);
    };
    loop();
  }

  function stopAmbient() {
    for (const n of ambientNodes) {
      try {
        n.stop ? n.stop() : n.disconnect();
      } catch {}
    }
    ambientNodes = [];
    timers.forEach(clearTimeout);
    timers = [];
  }

  function setAmbient(kind) {
    if (kind === ambientKind && (kind === 'off' || ambientNodes.length)) return;
    ambientKind = kind;
    stopAmbient();
    if (kind === 'off') return;
    ensure();
    if (kind === 'rain') {
      loopNoise('brown', [{ type: 'lowpass', freq: 1400 }, { type: 'highpass', freq: 200 }], 0.55);
      loopNoise('white', [{ type: 'bandpass', freq: 5000, q: 0.4 }], 0.035);
      every(40, 220, () => {
        // 빗방울
        const t = ctx.currentTime;
        const src = ctx.createBufferSource();
        const len = Math.floor(ctx.sampleRate * 0.02);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1500 + Math.random() * 3500;
        const g = ctx.createGain();
        g.gain.value = 0.02 + Math.random() * 0.05;
        src.connect(bp).connect(g).connect(bgmGain);
        src.start(t);
      });
    } else if (kind === 'cafe') {
      loopNoise('brown', [{ type: 'lowpass', freq: 500 }], 0.5);
      // 웅성거림: 사람 목소리 대역의 잡음을 천천히 키웠다 줄였다
      const murmur = loopNoise('white', [{ type: 'bandpass', freq: 650, q: 0.9 }, { type: 'lowpass', freq: 1200 }], 0.02);
      every(600, 1600, () => {
        murmur.gain.setTargetAtTime(0.01 + Math.random() * 0.03, ctx.currentTime, 0.4);
      });
      every(3500, 11000, () => {
        // 컵, 숟가락 소리
        const f = 1800 + Math.random() * 1600;
        blip(f, 0.25, 0.025, 'sine', 0, bgmGain);
        if (Math.random() < 0.5) blip(f * 1.5, 0.18, 0.015, 'sine', 0.09, bgmGain);
      });
    }
  }

  // 꼬마 작가가 옆에서 치는 타자 소리
  function setKkomaTyping(on, workingFn) {
    typingOn = on;
    if (workingFn) isWorking = workingFn;
    clearTimeout(typingTimer);
    if (!on) return;
    const loop = () => {
      typingTimer = setTimeout(() => {
        if (typingOn && isWorking()) {
          ensure();
          const n = 3 + Math.floor(Math.random() * 10);
          let when = 0;
          for (let i = 0; i < n; i++) {
            click(0.05 + Math.random() * 0.03, when);
            when += 0.08 + Math.random() * 0.12;
          }
        }
        loop();
      }, 2500 + Math.random() * 6000);
    };
    loop();
  }

  function applyBgmGain() {
    if (bgmGain) bgmGain.gain.setTargetAtTime(bgmMuted ? 0 : volume, ctx.currentTime, 0.05);
  }
  function setBgmVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    applyBgmGain();
  }
  function setBgmMuted(m) {
    bgmMuted = !!m;
    applyBgmGain();
  }

  function sfx(notes) {
    try {
      ensure();
      let when = 0;
      for (const [freq, dur] of notes) {
        blip(freq, dur, 0.08, 'square', when);
        when += dur * 0.9;
      }
    } catch {}
  }

  return { setAmbient, setKkomaTyping, setBgmVolume, setBgmMuted, sfx };
})();
