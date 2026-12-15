/**
 * 液态声塑 · MERCURY — 独立连续触控声学合成器 (零麦克风依赖)
 * - 立体声音乐厅卷积混响 + 温暖延迟反馈
 * - 按住滑动时连续调制 3 振荡器模拟 Pad（X 轴平滑滑音至高级电影感和声调式，Y 轴打开低通滤波与泛音亮度）
 * - 触碰与音阶跃迁触发空灵玻璃泛音涟漪，长按释放触发深沉和声绽放
 */
(function () {
  'use strict';

  // 三套高级电影感调式（Hz）：不刺耳、无廉价童谣感
  var MODES = {
    // 黑曜：D Lydian 空灵深邃感 (D3, A3, D4, E4, F#4, A4, B4, C#5, E5, F#5)
    obsidian: {
      notes: [146.83, 220.00, 293.66, 329.63, 369.99, 440.00, 493.88, 554.37, 659.25, 739.99],
      chord: [146.83, 220.00, 329.63, 369.99, 554.37]
    },
    // 鎏金：C Maj9 温暖金色室内乐感 (C3, G3, C4, D4, E4, G4, B4, D5, E5, G5)
    aurum: {
      notes: [130.81, 196.00, 261.63, 293.66, 329.63, 392.00, 493.88, 587.33, 659.25, 783.99],
      chord: [130.81, 196.00, 293.66, 329.63, 493.88]
    },
    // 棱镜：F# Minor9 赛博极光清冽感 (F#3, C#4, E4, G#4, A4, C#5, E5, F#5, G#5, B5)
    prism: {
      notes: [185.00, 277.18, 329.63, 415.30, 440.00, 554.37, 659.25, 739.99, 830.61, 987.77],
      chord: [185.00, 277.18, 329.63, 415.30, 659.25]
    }
  };

  var engine = {
    ctx: null,
    master: null,
    dry: null,
    wet: null,
    muted: false,
    mode: 'obsidian',
    pad: null,
    lastStepIndex: -1,

    init: function () {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!this.ctx || this.ctx.state === 'closed') {
        var ctx = new Ctx();
        this.ctx = ctx;

        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.ratio.value = 3.5;
        comp.connect(ctx.destination);

        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.85;
        this.master.connect(comp);

        this.dry = ctx.createGain();
        this.dry.gain.value = 0.62;
        this.dry.connect(this.master);

        // 音乐厅立体声混响
        this.wet = ctx.createGain();
        this.wet.gain.value = 0.58;
        var convolver = ctx.createConvolver();
        convolver.buffer = this._makeHallIR(ctx, 2.8, 2.4);
        this.wet.connect(convolver);
        convolver.connect(this.master);
      }
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(function () {});
      }
      return this.ctx;
    },

    _makeHallIR: function (ctx, dur, decay) {
      var rate = ctx.sampleRate;
      var len = Math.floor(rate * dur);
      var buf = ctx.createBuffer(2, len, rate);
      for (var ch = 0; ch < 2; ch++) {
        var d = buf.getChannelData(ch);
        var lp = 0;
        for (var i = 0; i < len; i++) {
          var env = Math.pow(1 - i / len, decay);
          var n = Math.random() * 2 - 1;
          lp += 0.20 * (n - lp);
          d[i] = lp * env * 0.55;
        }
      }
      return buf;
    },

    setMode: function (modeName) {
      if (MODES[modeName]) {
        this.mode = modeName;
        this.playBloomChord(0.45);
      }
    },

    setMuted: function (m) {
      this.muted = !!m;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0.0001 : 0.85, this.ctx.currentTime, 0.04);
      }
    },

    _freqFromX: function (nx) {
      var list = MODES[this.mode].notes;
      var idx = Math.max(0, Math.min(list.length - 1, Math.floor(nx * list.length)));
      return { freq: list[idx], idx: idx };
    },

    /** 手指按下：启动连续液态模拟合成器 + 一声清澈玻璃泛音 */
    beginTouch: function (nx, ny) {
      var ctx = this.init();
      if (!ctx) return;
      var pick = this._freqFromX(nx);
      this.lastStepIndex = pick.idx;
      this.playRipplePing(pick.freq * 2, 0.55);

      if (this.pad) this.endTouch(false);
      var now = ctx.currentTime;

      var oSub = ctx.createOscillator();
      var oMain = ctx.createOscillator();
      var oDetune = ctx.createOscillator();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();

      oSub.type = 'sine';
      oMain.type = 'triangle';
      oDetune.type = 'sawtooth';

      oSub.frequency.setValueAtTime(pick.freq * 0.5, now);
      oMain.frequency.setValueAtTime(pick.freq, now);
      oDetune.frequency.setValueAtTime(pick.freq * 1.004, now);

      var subGain = ctx.createGain(); subGain.gain.value = 0.45;
      var mainGain = ctx.createGain(); mainGain.gain.value = 0.42;
      var sawGain = ctx.createGain(); sawGain.gain.value = 0.16;

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280 + (1 - ny) * 2600, now);
      filter.Q.setValueAtTime(2.6, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.14);

      oSub.connect(subGain); subGain.connect(filter);
      oMain.connect(mainGain); mainGain.connect(filter);
      oDetune.connect(sawGain); sawGain.connect(filter);
      filter.connect(gain);
      gain.connect(this.dry);
      gain.connect(this.wet);

      oSub.start(now); oMain.start(now); oDetune.start(now);
      this.pad = { oSub: oSub, oMain: oMain, oDetune: oDetune, filter: filter, gain: gain };
    },

    /** 滑动塑形：实时平滑滑音、滤波扫频，跨过调式音阶边界时轻触发玻璃泛音 */
    moveTouch: function (nx, ny, speed) {
      if (!this.pad || !this.ctx) return;
      var now = this.ctx.currentTime;
      var pick = this._freqFromX(nx);
      var f = pick.freq;

      this.pad.oSub.frequency.setTargetAtTime(f * 0.5, now, 0.08);
      this.pad.oMain.frequency.setTargetAtTime(f, now, 0.06);
      this.pad.oDetune.frequency.setTargetAtTime(f * 1.0045, now, 0.06);

      var cutoff = Math.min(5400, 240 + (1 - ny) * 3200 + Math.min(1400, (speed || 0) * 800));
      this.pad.filter.frequency.setTargetAtTime(cutoff, now, 0.05);
      this.pad.filter.Q.setTargetAtTime(2.0 + Math.min(5.0, (speed || 0) * 3.5), now, 0.06);

      if (pick.idx !== this.lastStepIndex) {
        this.lastStepIndex = pick.idx;
        this.playRipplePing(f * 2, 0.34 + Math.min(0.25, (speed || 0) * 0.25));
      }
    },

    /** 松手释放：柔和收尾，长按后触发深沉和声绽放 */
    endTouch: function (withBloom) {
      if (this.pad && this.ctx) {
        var p = this.pad;
        this.pad = null;
        var now = this.ctx.currentTime;
        p.gain.gain.cancelScheduledValues(now);
        p.gain.gain.setValueAtTime(Math.max(0.0001, p.gain.gain.value), now);
        p.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        p.oSub.stop(now + 0.92);
        p.oMain.stop(now + 0.92);
        p.oDetune.stop(now + 0.92);
      }
      if (withBloom) {
        this.playBloomChord(0.75);
      }
    },

    /** 空灵玻璃泛音涟漪 */
    playRipplePing: function (freq, amp) {
      var ctx = this.init();
      if (!ctx) return;
      var now = ctx.currentTime;
      var v = Math.min(0.26, (amp || 0.5) * 0.22);

      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      var g = ctx.createGain();
      o1.type = 'sine';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);
      o2.frequency.setValueAtTime(freq * 1.5, now); // 纯五度空灵泛音

      var g2 = ctx.createGain(); g2.gain.value = 0.24;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(v, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);

      o1.connect(g);
      o2.connect(g2); g2.connect(g);
      g.connect(this.dry);
      g.connect(this.wet);
      o1.start(now); o2.start(now);
      o1.stop(now + 2.2); o2.stop(now + 2.2);
    },

    /** 长按释放 / 切换质感时的电影感和声绽放 */
    playBloomChord: function (intensity) {
      var ctx = this.init();
      if (!ctx) return;
      var chord = MODES[this.mode].chord;
      var k = intensity == null ? 0.7 : intensity;
      var self = this;
      chord.forEach(function (f, i) {
        setTimeout(function () {
          self.playRipplePing(f * (i >= 3 ? 2 : 1), 0.55 * k);
        }, i * 55);
      });
    }
  };

  window.MERCURY_AUDIO = engine;
})();
