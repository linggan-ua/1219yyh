/**
 * 时光织音 · ECHOES — 独立室内乐级生成式合成器（零麦克风依赖）
 * - 立体声音乐厅卷积混响 + 柔和立体声回声延迟
 * - 根据音高分层发声：低音区温暖大提琴共鸣 / 中音区羊毛毡钢琴 (Felt Piano) / 高音区空灵泛音钟琴
 * - 3 套电影感调式：晨曦 (Dawn · C Maj9) / 午夜 (Nocturne · A Min9) / 星海 (Cosmos · D Lydian)
 */
(function () {
  'use strict';

  var SCALES = {
    // 晨曦：C Maj9（久石让/宫崎骏式温暖清澈）
    dawn: [261.63, 293.66, 329.63, 392.00, 440.00, 493.88, 587.33, 659.25, 783.99, 987.77],
    // 午夜：A Min9（坂本龙一式深沉克制）
    nocturne: [220.00, 261.63, 329.63, 392.00, 493.88, 523.25, 587.33, 659.25, 783.99, 987.77],
    // 星海：D Lydian（深空漂浮透明感）
    cosmos: [293.66, 329.63, 369.99, 440.00, 493.88, 554.37, 659.25, 739.99, 880.00, 1108.73]
  };

  var audio = {
    ctx: null,
    master: null,
    dry: null,
    wet: null,
    delayL: null,
    delayR: null,
    muted: false,
    mode: 'dawn',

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
        this.dry.gain.value = 0.68;
        this.dry.connect(this.master);

        // 音乐厅立体声混响
        this.wet = ctx.createGain();
        this.wet.gain.value = 0.56;
        var conv = ctx.createConvolver();
        conv.buffer = this._makeHallIR(ctx, 2.9, 2.5);
        this.wet.connect(conv);
        conv.connect(this.master);

        // 柔和回声延迟线（赋予“时光回声”余韵）
        var del = ctx.createDelay(1.0);
        del.delayTime.value = 0.375;
        var fb = ctx.createGain();
        fb.gain.value = 0.28;
        var dlp = ctx.createBiquadFilter();
        dlp.type = 'lowpass';
        dlp.frequency.value = 1800;
        this.delayIn = ctx.createGain();
        this.delayIn.gain.value = 0.24;
        this.delayIn.connect(del);
        del.connect(dlp);
        dlp.connect(fb);
        fb.connect(del);
        dlp.connect(this.wet);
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
          var white = Math.random() * 2 - 1;
          lp += 0.22 * (white - lp);
          d[i] = lp * env * 0.52;
        }
      }
      return buf;
    },

    setMode: function (modeName) {
      if (SCALES[modeName]) this.mode = modeName;
    },

    setMuted: function (m) {
      this.muted = !!m;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0.0001 : 0.85, this.ctx.currentTime, 0.04);
      }
    },

    /** 播放一个空间回声节点（pitchIdx: 0..9, vel: 0.2..1.0） */
    playEcho: function (pitchIdx, vel) {
      var ctx = this.init();
      if (!ctx) return;
      var list = SCALES[this.mode] || SCALES.dawn;
      var idx = Math.max(0, Math.min(list.length - 1, pitchIdx | 0));
      var freq = list[idx];
      var v = Math.max(0.15, Math.min(1.0, vel == null ? 0.8 : vel));
      var now = ctx.currentTime;

      if (idx <= 1) {
        // 低音区：温暖深沉的室内乐大提琴/电钢低音基底
        this._feltPiano(ctx, freq * 0.5, 0.22 * v, 2.4, now);
        this._feltPiano(ctx, freq, 0.24 * v, 2.0, now);
      } else if (idx <= 6) {
        // 中音区：极温柔的羊毛毡钢琴 (Felt Piano)
        this._feltPiano(ctx, freq, 0.28 * v, 1.9, now);
      } else {
        // 高音区：晶莹克制的空间泛音钟琴
        this._harmonicBell(ctx, freq, 0.20 * v, 2.2, now);
      }
    },

    _feltPiano: function (ctx, freq, amp, dur, now) {
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      var flt = ctx.createBiquadFilter();
      var g = ctx.createGain();

      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);
      o2.frequency.setValueAtTime(freq * 2.001, now);

      var g2 = ctx.createGain();
      g2.gain.value = 0.22;

      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(Math.min(3600, freq * 5.2), now);
      flt.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.35), now + dur * 0.65);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      o1.connect(flt);
      o2.connect(g2); g2.connect(flt);
      flt.connect(g);
      g.connect(this.dry);
      g.connect(this.wet);
      if (this.delayIn) g.connect(this.delayIn);

      o1.start(now); o2.start(now);
      o1.stop(now + dur + 0.06); o2.stop(now + dur + 0.06);
    },

    _harmonicBell: function (ctx, freq, amp, dur, now) {
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      var g = ctx.createGain();
      o1.type = 'sine';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);
      o2.frequency.setValueAtTime(freq * 1.5, now); // 五度空灵泛音
      var g2 = ctx.createGain(); g2.gain.value = 0.16;

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      o1.connect(g);
      o2.connect(g2); g2.connect(g);
      g.connect(this.dry);
      g.connect(this.wet);
      if (this.delayIn) g.connect(this.delayIn);

      o1.start(now); o2.start(now);
      o1.stop(now + dur + 0.06); o2.stop(now + dur + 0.06);
    }
  };

  window.ECHOES_AUDIO = audio;
})();
