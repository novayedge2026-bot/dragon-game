// audio.js — tiny WebAudio synth: fire roar, wing whoosh, word chime
export function createAudio() {
  let ctx = null, master = null, noiseBuf = null;
  let fireSrc = null, fireGain = null, muted = false;

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  function startFire() {
    if (!ctx || fireSrc || muted) return;
    fireSrc = ctx.createBufferSource();
    fireSrc.buffer = noiseBuf;
    fireSrc.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 0.8;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    fireGain = ctx.createGain();
    fireGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    fireGain.gain.exponentialRampToValueAtTime(0.32, ctx.currentTime + 0.12);
    fireSrc.connect(bp); bp.connect(lp); lp.connect(fireGain); fireGain.connect(master);
    fireSrc.start();
  }

  function stopFire() {
    if (!fireSrc) return;
    const s = fireSrc, g = fireGain;
    fireSrc = null; fireGain = null;
    try {
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
      setTimeout(() => { try { s.stop(); } catch (e) {} }, 400);
    } catch (e) {}
  }

  function chime(i = 0) {
    if (!ctx || muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    const f = notes[i % notes.length];
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    o.connect(g); g.connect(master);
    o.start(); o.stop(ctx.currentTime + 1.0);
    const o2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    g2.gain.setValueAtTime(0.0001, ctx.currentTime);
    g2.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + 0.02);
    g2.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.7);
    o2.connect(g2); g2.connect(master);
    o2.start(); o2.stop(ctx.currentTime + 0.8);
  }

  function boom() {
    if (!ctx || muted) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(38, ctx.currentTime + 0.6);
    g.gain.setValueAtTime(0.35, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.7);
    o.connect(g); g.connect(master);
    o.start(); o.stop(ctx.currentTime + 0.75);
  }

  function whoosh() {
    if (!ctx || muted) return;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(300, ctx.currentTime);
    bp.frequency.exponentialRampToValueAtTime(1400, ctx.currentTime + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.55);
    s.connect(bp); bp.connect(g); g.connect(master);
    s.start(); s.stop(ctx.currentTime + 0.6);
  }

  return {
    init, startFire, stopFire, chime, boom, whoosh,
    setMuted(v) { muted = v; if (v) stopFire(); if (master) master.gain.value = v ? 0 : 0.55; },
    get muted() { return muted; },
  };
}
