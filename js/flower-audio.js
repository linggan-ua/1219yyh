/**
 * 《击鼓传花》音频引擎（纯 Web Audio 实时合成）
 * - 大屏：轻快好听的 C 大调循环曲，速度随回合推进由慢到快，并可"戛然而止 / 重新响起"
 * - 手机：只有轻柔的"叮 / 嗖 / 星星"提示音（C 大调五声音阶），绝不杂乱
 */
(function () {
  'use strict';

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  // 8 小节循环：C - Am - F - G - C - Am - F - G
  var CH = [
    [48, 60, 64, 67], [45, 57, 60, 64], [41, 53, 57, 60], [43, 55, 59, 62],
    [48, 60, 64, 67], [45, 57, 60, 64], [41, 53, 57, 60], [43, 55, 59, 62]
  ];
  var MEL = [
    [76, 0, 79, 0, 76, 0, 72, 0],
    [72, 0, 76, 0, 81, 0, 76, 0],
    [77, 0, 81, 0, 77, 0, 72, 0],
    [74, 0, 79, 0, 83, 0, 79, 74],
    [79, 0, 76, 0, 79, 0, 84, 0],
    [76, 0, 72, 0, 76, 0, 81, 0],
    [77, 0, 81, 0, 84, 0, 81, 77],
    [79, 0, 74, 0, 79, 0, 83, 0]
  ];
  var PENTA = [72, 74, 76, 79, 81, 84];

  function makeReverb(ctx, dest, wet) {
    var d = ctx.createDelay(1.0);
    d.delayTime.value = 0.27;
    var fb = ctx.createGain();
    fb.gain.value = 0.34;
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
    var ctx = null, master = null, musicGain = null, sfx = null, rev = null, noise = null;
    var muted = false, running = false, timer = null;
    var bpm = 96, stepIdx = 0, nextTime = 0;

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
        musicGain = ctx.createGain();
        musicGain.gain.value = 1;
        musicGain.connect(comp);
        sfx = ctx.createGain();
        sfx.gain.value = 0.95;
        sfx.connect(comp);
        rev = makeReverb(ctx, musicGain, 0.3);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noise.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    function note(midi, t, dur, vol, type, dest) {
      var o = ctx.createOscillator(), o2 = ctx.createOscillator();
      var g = ctx.createGain(), g2 = ctx.createGain();
      o.type = type || 'triangle';
      o2.type = 'sine';
      o.frequency.setValueAtTime(mtof(midi), t);
      o2.frequency.setValueAtTime(mtof(midi) * 2, t);
      g2.gain.value = 0.22;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); o2.connect(g2); g2.connect(g);
      g.connect(dest || musicGain);
      if (!dest) g.connect(rev);
      o.start(t); o.stop(t + dur + 0.03);
      o2.start(t); o2.stop(t + dur + 0.03);
    }

    function hat(t, vol) {
      var n = ctx.createBufferSource();
      n.buffer = noise;
      var f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 7000;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      n.connect(f); f.connect(g); g.connect(musicGain);
      n.start(t); n.stop(t + 0.05);
    }

    function kick(t, vol) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(130, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.08);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g); g.connect(musicGain);
      o.start(t); o.stop(t + 0.2);
    }

    function renderStep(idx, t, stepDur) {
      var bar = Math.floor(idx / 8) % 8;
      var s = idx % 8;
      var ch = CH[bar];
      if (s === 0) {
        note(ch[0], t, stepDur * 3.6, 0.2, 'sine');
        for (var i = 1; i < 4; i++) note(ch[i] + 0, t, stepDur * 7, 0.035, 'triangle');
      }
      if (s === 4) note(ch[0] + 7, t, stepDur * 2.4, 0.12, 'sine');
      var m = MEL[bar][s];
      if (m > 0) note(m, t, stepDur * 1.9, 0.16, 'triangle');
      if (s % 2 === 0) kick(t, 0.22);
      if (s % 2 === 1) hat(t, 0.05);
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
      init: init,
      start: function () {
        if (!init()) return;
        if (!timer) timer = setInterval(tick, 30);
        this.resume();
      },
      resume: function () {
        if (!init()) return;
        musicGain.gain.cancelScheduledValues(ctx.currentTime);
        musicGain.gain.setTargetAtTime(1, ctx.currentTime, 0.02);
        running = true;
        nextTime = ctx.currentTime + 0.06;
        tick();
      },
      stopMusic: function () {
        if (!ctx) return;
        running = false;
        musicGain.gain.cancelScheduledValues(ctx.currentTime);
        musicGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
      },
      setTempo: function (b) { bpm = Math.max(70, Math.min(190, b)); },
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.92, ctx.currentTime, 0.04);
      },
      isMuted: function () { return muted; },
      /** 花落到某人手里的"啵"声 */
      pop: function (k) {
        if (!ctx || muted) return;
        note(PENTA[(k || 0) % PENTA.length], ctx.currentTime, 0.35, 0.1, 'sine', sfx);
      },
      /** 音乐骤停后的点名欢呼 */
      fanfare: function () {
        if (!ctx || muted) return;
        var t = ctx.currentTime + 0.05;
        [72, 76, 79, 84].forEach(function (m, i) {
          note(m, t + i * 0.09, 0.9, 0.16, 'triangle', sfx);
          note(m, t + i * 0.09, 0.9, 0.05, 'sine', rev);
        });
      },
      /** 音乐骤停瞬间的"嘣" */
      thud: function () {
        if (!ctx || muted) return;
        var t = ctx.currentTime;
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(110, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
        g.gain.setValueAtTime(0.4, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.connect(g); g.connect(sfx);
        o.start(t); o.stop(t + 0.32);
      }
    };
  }

  function createPhoneAudio() {
    var ctx = null, master = null, unlocked = false, muted = false;
    function init() {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new C();
        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.85;
        master.connect(ctx.destination);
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
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + dur + 0.03);
    }
    return {
      init: init,
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.85, ctx.currentTime, 0.03);
      },
      isMuted: function () { return muted; },
      /** 花飞到我手里："叮～咚" */
      receive: function () { if (!init() || muted) return; tone(84, 0, 0.5, 0.2); tone(88, 0.12, 0.6, 0.2); },
      /** 把花传出去："嗖" */
      send: function () {
        if (!init() || muted) return;
        var t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(500, t);
        o.frequency.exponentialRampToValueAtTime(1500, t + 0.18);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.14, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        o.connect(g); g.connect(master);
        o.start(t); o.stop(t + 0.22);
      },
      /** 被点中成为幸运星 */
      win: function () {
        if (!init() || muted) return;
        [72, 76, 79, 84, 88].forEach(function (m, i) { tone(m, i * 0.08, 0.8, 0.2, 'triangle'); });
      },
      /** 音乐停了，没被点中的安慰提示 */
      stop: function () { if (!init() || muted) return; tone(67, 0, 0.5, 0.12); }
    };
  }

  window.FLOWER_AUDIO = { createStageAudio: createStageAudio, createPhoneAudio: createPhoneAudio };
})();
