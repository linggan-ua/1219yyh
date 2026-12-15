/**
 * 《星尘吞噬》音频引擎（纯 Web Audio 实时合成）
 * - 大屏：一首完整好听的 D 大调循环曲（112 BPM），始终有旋律；
 *   "指挥家"（场上最大的球）的颜色决定演奏风格：八音盒 / 弦乐 / 电音 / 钢琴；
 *   指挥家越大，编曲层次越饱满（低音 → 鼓点 → 琶音 → 高八度星光）。
 * - 手机：只有极轻的"方向提示音"和事件提示音（D 大调五声音阶），不会杂乱。
 */
(function () {
  'use strict';

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  var CH = [
    [50, 62, 66, 69], [45, 57, 61, 64], [47, 59, 62, 66], [42, 54, 57, 61],
    [43, 55, 59, 62], [50, 62, 66, 69], [43, 55, 59, 62], [45, 57, 61, 64]
  ];
  var MEL = [
    [78, 0, 0, 0, 76, 0, 74, 0],
    [73, 0, 0, 0, 76, 0, 81, 0],
    [78, 0, 74, 0, 71, 0, 74, 0],
    [73, 0, 69, 0, 73, 0, 76, 0],
    [74, 0, 78, 0, 81, 0, 79, 0],
    [78, 0, 74, 0, 81, 0, 86, 0],
    [83, 0, 79, 0, 74, 0, 79, 0],
    [81, 0, 76, 0, 73, 0, 81, 0]
  ];
  var PENTA = [74, 76, 78, 81, 83, 86];
  var STYLES = ['bell', 'strings', 'electro', 'piano'];

  function makeReverb(ctx, dest, wet) {
    var d = ctx.createDelay(1.0);
    d.delayTime.value = 0.29;
    var fb = ctx.createGain();
    fb.gain.value = 0.36;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    var w = ctx.createGain();
    w.gain.value = wet;
    var send = ctx.createGain();
    send.connect(lp); lp.connect(d); d.connect(fb); fb.connect(lp); d.connect(w); w.connect(dest);
    return send;
  }

  function createStageAudio() {
    var ctx = null, master = null, bus = null, rev = null, noise = null;
    var muted = false, running = false, timer = null;
    var bpm = 112, stepIdx = 0, nextTime = 0;
    var style = 'bell', energy = 0.1;
    var lastGulpAt = 0;

    function init() {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new C();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.92;
        comp.connect(master);
        master.connect(ctx.destination);
        bus = ctx.createGain();
        bus.gain.value = 0.9;
        bus.connect(comp);
        rev = makeReverb(ctx, comp, 0.34);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noise.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    function tone(midi, t, dur, vol, type, att, cutoff, wet) {
      var f = mtof(midi);
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(cutoff || 6000, t);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + (att || 0.01));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      flt.connect(g); g.connect(bus);
      if (wet !== false) g.connect(rev);
      var dets = type === 'sawtooth' ? [-7, 7] : [0];
      dets.forEach(function (dt) {
        var o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(f, t);
        o.detune.setValueAtTime(dt, t);
        o.connect(flt);
        o.start(t); o.stop(t + dur + 0.04);
      });
    }

    function overtone(midi, t, dur, vol) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(mtof(midi) * 2, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(bus); g.connect(rev);
      o.start(t); o.stop(t + dur + 0.03);
    }

    function kick(t, v) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.09);
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      o.connect(g); g.connect(bus);
      o.start(t); o.stop(t + 0.21);
    }

    function hat(t, v) {
      var n = ctx.createBufferSource();
      n.buffer = noise;
      var f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 7000;
      var g = ctx.createGain();
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      n.connect(f); f.connect(g); g.connect(bus);
      n.start(t); n.stop(t + 0.05);
    }

    function renderStep(idx, t, sd) {
      var bar = Math.floor(idx / 8) % 8, s = idx % 8, ch = CH[bar];
      var e = energy;

      // 铺底和弦（始终存在）
      if (s === 0) {
        var padType = style === 'strings' ? 'sawtooth' : 'triangle';
        var padVol = style === 'strings' ? 0.05 : 0.065;
        for (var i = 1; i < 4; i++) tone(ch[i], t, sd * 8, padVol, padType, 0.35, style === 'strings' ? 1500 : 1100);
      }

      // 主旋律（始终存在，风格由指挥家决定）
      var m = MEL[bar][s];
      if (m > 0) {
        if (style === 'bell') { tone(m, t, sd * 2.6, 0.17, 'sine', 0.006, 7000); overtone(m, t, sd * 1.6, 0.06); }
        else if (style === 'strings') tone(m, t, sd * 3.4, 0.12, 'sawtooth', 0.07, 2200);
        else if (style === 'electro') tone(m, t, sd * 1.6, 0.13, 'sawtooth', 0.008, 4200);
        else { tone(m, t, sd * 2.8, 0.17, 'triangle', 0.008, 4200); overtone(m, t, sd * 1.4, 0.07); }
        if (e >= 0.85) overtone(m + 12, t, sd * 2.2, 0.08);
      }

      // 低音
      if (e >= 0.22 && (s === 0 || s === 4 || (style === 'electro' && s % 2 === 0))) {
        tone(ch[0], t, sd * (style === 'electro' ? 0.9 : 3.2), 0.18, style === 'electro' ? 'sawtooth' : 'sine', 0.01, 700, false);
      }
      // 鼓点
      if (e >= 0.4) {
        var dv = style === 'electro' ? 0.3 : 0.16;
        if (s % 2 === 0) kick(t, dv);
        if (s % 2 === 1) hat(t, style === 'electro' ? 0.08 : 0.04);
      }
      // 琶音
      if (e >= 0.62) tone(ch[1 + (s % 3)] + 12, t, sd * 1.5, 0.06, 'triangle', 0.006, 5000);
    }

    function tick() {
      if (!running || !ctx) return;
      while (nextTime < ctx.currentTime + 0.14) {
        var sd = 60 / bpm * 0.5;
        renderStep(stepIdx, nextTime, sd);
        stepIdx++;
        nextTime += sd;
      }
    }

    return {
      STYLES: STYLES,
      start: function () {
        if (!init()) return;
        if (running) return;
        running = true;
        stepIdx = 0;
        nextTime = ctx.currentTime + 0.06;
        tick();
        timer = setInterval(tick, 30);
      },
      setStyle: function (s) { if (STYLES.indexOf(s) >= 0) style = s; },
      setEnergy: function (e) { energy = Math.max(0, Math.min(1, e)); },
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.92, ctx.currentTime, 0.04);
      },
      isMuted: function () { return muted; },
      /** 吃到金星的华彩 */
      gold: function () {
        if (!ctx || muted) return;
        var t = ctx.currentTime + 0.02;
        [74, 78, 81, 86, 90].forEach(function (m, i) { tone(m, t + i * 0.07, 0.9, 0.14, 'triangle', 0.008, 7000); });
      },
      /** 大球吞掉小球的"咕咚" */
      gulp: function (big) {
        if (!ctx || muted) return;
        var now = ctx.currentTime;
        if (now - lastGulpAt < 0.09) return;
        lastGulpAt = now;
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(big ? 210 : 320, now);
        o.frequency.exponentialRampToValueAtTime(big ? 70 : 120, now + 0.14);
        g.gain.setValueAtTime(big ? 0.3 : 0.16, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
        o.connect(g); g.connect(bus);
        o.start(now); o.stop(now + 0.22);
      },
      /** 新指挥家登场 */
      crown: function () {
        if (!ctx || muted) return;
        var t = ctx.currentTime + 0.02;
        [62, 69, 74, 78, 81].forEach(function (m, i) { tone(m, t + i * 0.08, 1.0, 0.13, 'triangle', 0.01, 5000); });
      }
    };
  }

  function createPhoneAudio() {
    var ctx = null, master = null, unlocked = false, muted = false, rev = null;
    function init() {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new C();
        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.85;
        master.connect(ctx.destination);
        rev = makeReverb(ctx, master, 0.35);
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(function () {});
      if (!unlocked) {
        try {
          var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
          s.buffer = b; s.connect(ctx.destination); s.start(0); unlocked = true;
        } catch (e) {}
      }
      return ctx;
    }
    function tone(midi, dt, dur, vol, type) {
      var t = ctx.currentTime + dt;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(mtof(midi), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master); g.connect(rev);
      o.start(t); o.stop(t + dur + 0.03);
    }
    return {
      init: init,
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.85, ctx.currentTime, 0.03);
      },
      isMuted: function () { return muted; },
      /** 改变方向时的轻柔提示音（五声音阶，永远和谐） */
      steer: function (idx) { if (!init() || muted) return; tone(PENTA[idx % PENTA.length], 0, 0.28, 0.07, 'sine'); },
      gold: function () { if (!init() || muted) return; [74, 78, 81, 86].forEach(function (m, i) { tone(m, i * 0.07, 0.7, 0.16, 'triangle'); }); },
      prey: function () { if (!init() || muted) return; tone(66, 0, 0.18, 0.2, 'sine'); tone(81, 0.06, 0.4, 0.14, 'triangle'); },
      eaten: function () {
        if (!init() || muted) return;
        var t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(420, t);
        o.frequency.exponentialRampToValueAtTime(90, t + 0.35);
        g.gain.setValueAtTime(0.2, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
        o.connect(g); g.connect(master);
        o.start(t); o.stop(t + 0.42);
      },
      crown: function () { if (!init() || muted) return; [62, 69, 74, 78, 81].forEach(function (m, i) { tone(m, i * 0.08, 0.9, 0.16, 'triangle'); }); },
      ping: function () { if (!init() || muted) return; tone(86, 0, 0.3, 0.12, 'sine'); }
    };
  }

  window.STARDUST_AUDIO = { createStageAudio: createStageAudio, createPhoneAudio: createPhoneAudio };
})();
