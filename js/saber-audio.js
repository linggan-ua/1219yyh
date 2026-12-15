/**
 * AR 光剑切音块 — 独立 Web Audio 赛博电子乐编曲引擎 + 光剑挥砍音效
 * - 零外部音频下载，内置 16 步电子舞曲底鼓/军鼓/踩镲/脉冲贝斯/琶音合成器
 * - 支持双速模式：118 BPM（标准） / 132 BPM（超频）
 * - 挥剑破空音效 (Whoosh) + 精准劈中清脆谐波斩击 (Slice) + 误切闷响
 */
(function () {
  'use strict';

  // Am - F - C - G 燃系电音进行
  var BASS_SEQ = [
    110.00, 110.00, 110.00, 130.81,
    87.31,  87.31,  87.31,  98.00,
    130.81, 130.81, 130.81, 146.83,
    98.00,  98.00,  110.00, 123.47
  ];
  var ARP_SEQ = [
    440.00, 523.25, 659.25, 880.00,
    349.23, 440.00, 523.25, 698.46,
    523.25, 659.25, 783.99, 1046.50,
    392.00, 493.88, 587.33, 783.99
  ];
  var SLICE_NOTES = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51];

  var engine = {
    ctx: null,
    master: null,
    muted: false,
    noiseBuf: null,

    init: function () {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!this.ctx || this.ctx.state === 'closed') {
        var ctx = new Ctx();
        this.ctx = ctx;

        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.ratio.value = 5;
        comp.connect(ctx.destination);

        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.85;
        this.master.connect(comp);

        // 预生成白噪缓冲供军鼓/踩镲/光剑破空使用
        var len = ctx.sampleRate;
        this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = this.noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(function () {});
      }
      return this.ctx;
    },

    setMuted: function (m) {
      this.muted = !!m;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0.0001 : 0.85, this.ctx.currentTime, 0.03);
      }
    },

    /** 每 16 分音符步进播放一拍燃系电音伴奏（stepIndex: 0..15） */
    playBeatStep: function (stepIndex) {
      var ctx = this.ctx;
      if (!ctx || ctx.state !== 'running') return;
      var s = stepIndex % 16;
      var now = ctx.currentTime;

      // 1. 四四拍强力底鼓 (0, 4, 8, 12)
      if (s % 4 === 0) {
        this._kick(ctx, now);
      }
      // 2. 反拍清脆军鼓/拍手 (4, 12)
      if (s === 4 || s === 12) {
        this._snare(ctx, now);
      }
      // 3. 16 分动感踩镲
      if (s % 2 === 1) {
        this._hihat(ctx, now, s % 4 === 2 ? 0.09 : 0.06);
      }
      // 4. 脉冲电音贝斯 (八分音符驱动)
      if (s % 2 === 0) {
        this._bass(ctx, BASS_SEQ[s], now);
      }
      // 5. 晶莹合成器琶音
      this._arp(ctx, ARP_SEQ[s], now, s % 4 === 0 ? 0.09 : 0.055);
    },

    _kick: function (ctx, now) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(145, now);
      o.frequency.exponentialRampToValueAtTime(42, now + 0.085);
      g.gain.setValueAtTime(0.42, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      o.connect(g); g.connect(this.master);
      o.start(now); o.stop(now + 0.25);
    },

    _snare: function (ctx, now) {
      if (this.noiseBuf) {
        var src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        var flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = 1800;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.22, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        src.connect(flt); flt.connect(g); g.connect(this.master);
        src.start(now); src.stop(now + 0.15);
      }
      var o = ctx.createOscillator();
      var og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(210, now);
      o.frequency.exponentialRampToValueAtTime(110, now + 0.06);
      og.gain.setValueAtTime(0.16, now);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      o.connect(og); og.connect(this.master);
      o.start(now); o.stop(now + 0.1);
    },

    _hihat: function (ctx, now, amp) {
      if (!this.noiseBuf) return;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 7200;
      var g = ctx.createGain();
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      src.connect(flt); flt.connect(g); g.connect(this.master);
      src.start(now); src.stop(now + 0.05);
    },

    _bass: function (ctx, freq, now) {
      var o = ctx.createOscillator();
      var flt = ctx.createBiquadFilter();
      var g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, now);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(620, now);
      flt.frequency.exponentialRampToValueAtTime(180, now + 0.18);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      o.connect(flt); flt.connect(g); g.connect(this.master);
      o.start(now); o.stop(now + 0.21);
    },

    _arp: function (ctx, freq, now, amp) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      o.connect(g); g.connect(this.master);
      o.start(now); o.stop(now + 0.15);
    },

    /** 挥动光剑的破空嗡鸣 */
    playWhoosh: function () {
      var ctx = this.init();
      if (!ctx || !this.noiseBuf) return;
      var now = ctx.currentTime;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.Q.value = 3.2;
      flt.frequency.setValueAtTime(380, now);
      flt.frequency.exponentialRampToValueAtTime(1600, now + 0.08);
      flt.frequency.exponentialRampToValueAtTime(520, now + 0.16);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.12, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      src.connect(flt); flt.connect(g); g.connect(this.master);
      src.start(now); src.stop(now + 0.18);
    },

    /** 精准劈开音块：清脆光剑斩击 + 随连击升高的和弦音 */
    playSliceHit: function (combo, isPerfect) {
      var ctx = this.init();
      if (!ctx) return;
      var now = ctx.currentTime;
      var idx = Math.min(SLICE_NOTES.length - 1, (combo % SLICE_NOTES.length));
      var freq = SLICE_NOTES[idx];

      // 激光高频切裂声
      var o1 = ctx.createOscillator();
      var g1 = ctx.createGain();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq * 2, now);
      o1.frequency.exponentialRampToValueAtTime(freq, now + 0.05);
      g1.gain.setValueAtTime(isPerfect ? 0.28 : 0.20, now);
      g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      o1.connect(g1); g1.connect(this.master);
      o1.start(now); o1.stop(now + 0.25);

      // 完美斩击叠加五度光泽
      if (isPerfect) {
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = 'triangle';
        o2.frequency.setValueAtTime(freq * 1.5, now);
        g2.gain.setValueAtTime(0.14, now);
        g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
        o2.connect(g2); g2.connect(this.master);
        o2.start(now); o2.stop(now + 0.31);
      }
    },

    /** 方向切错的轻闷阻挡声 */
    playBadCut: function () {
      var ctx = this.init();
      if (!ctx) return;
      var now = ctx.currentTime;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(140, now);
      o.frequency.exponentialRampToValueAtTime(68, now + 0.12);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      o.connect(g); g.connect(this.master);
      o.start(now); o.stop(now + 0.15);
    }
  };

  window.SABER_AUDIO = engine;
})();
