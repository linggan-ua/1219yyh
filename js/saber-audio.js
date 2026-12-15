/**
 * AR 光剑切音块 v4 — 100% 浏览器 Web Audio API 实时合成音频引擎
 * - 零外部音频下载、点击即秒响、离线/弱网演唱会现场 100% 稳定
 * - 实时多轨合成（Stereo Delay 空间混响 + 动态压缩总线 + 双失谐滤波主奏 + 温暖和弦铺底 + 电子鼓组）：
 *     1) 《星弦卡农 · CYBER CANON》(116 BPM · D大调电音卡农)
 *     2) 《欢乐超频 · ODE TO FUTURE》(124 BPM · C大调赛博欢乐颂)
 * - 硬件级 AudioContext.currentTime 时钟 + 120ms 前瞻调度器，与 3D 音块位置完全零漂移同步
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // 两首旋律优美、辨识度极高的实时合成编曲（22 小节，每小节 8 个八分音符 = 176 步）
  // 1) 《星弦卡农》D Major: D - A - Bm - F#m - G - D - G - A
  var CANON_CHORDS = [
    [50, 62, 66, 69], // D
    [45, 57, 61, 64], // A
    [47, 59, 62, 66], // Bm
    [42, 54, 57, 61], // F#m
    [43, 55, 59, 62], // G
    [50, 62, 66, 69], // D
    [43, 55, 59, 62], // G
    [45, 57, 61, 64]  // A
  ];
  // 卡农经典旋律（每小节 4 拍，按八分音符索引 0..7，0 表示休止/延音）
  var CANON_MELODY_A = [
    [78, 0, 0, 0, 76, 0, 0, 0], // F#5 - E5
    [74, 0, 0, 0, 73, 0, 0, 0], // D5 - C#5
    [71, 0, 0, 0, 69, 0, 0, 0], // B4 - A4
    [71, 0, 0, 0, 73, 0, 0, 0], // B4 - C#5
    [74, 0, 78, 0, 81, 0, 79, 0], // D5 F#5 A5 G5
    [78, 0, 74, 0, 78, 0, 76, 0], // F#5 D5 F#5 E5
    [74, 0, 71, 0, 74, 0, 78, 0], // D5 B4 D5 F#5
    [76, 0, 73, 0, 76, 0, 81, 0]  // E5 C#5 E5 A5
  ];
  var CANON_MELODY_DROP = [
    [78, 0, 74, 78, 81, 0, 79, 78],
    [76, 0, 73, 76, 81, 0, 79, 76],
    [74, 0, 71, 74, 78, 0, 76, 74],
    [73, 0, 69, 73, 76, 0, 74, 73],
    [71, 0, 74, 79, 78, 0, 74, 71],
    [74, 0, 78, 81, 86, 0, 85, 81],
    [79, 0, 74, 79, 83, 0, 81, 79],
    [81, 0, 76, 73, 81, 0, 85, 88]
  ];

  // 2) 《欢乐超频》C Major: C - G - Am - Em - F - C - F - G
  var ODE_CHORDS = [
    [48, 60, 64, 67], // C
    [43, 55, 59, 62], // G
    [45, 57, 60, 64], // Am
    [40, 52, 55, 59], // Em
    [41, 53, 57, 60], // F
    [48, 60, 64, 67], // C
    [41, 53, 57, 60], // F
    [43, 55, 59, 62]  // G
  ];
  var ODE_MELODY_A = [
    [76, 0, 76, 0, 77, 0, 79, 0], // E E F G
    [79, 0, 77, 0, 76, 0, 74, 0], // G F E D
    [72, 0, 72, 0, 74, 0, 76, 0], // C C D E
    [76, 0, 0, 74, 74, 0, 0, 0],  // E. D D
    [76, 0, 76, 0, 77, 0, 79, 0], // E E F G
    [79, 0, 77, 0, 76, 0, 74, 0], // G F E D
    [72, 0, 72, 0, 74, 0, 76, 0], // C C D E
    [74, 0, 0, 72, 72, 0, 0, 0]   // D. C C
  ];
  var ODE_MELODY_DROP = [
    [76, 0, 76, 79, 77, 0, 79, 81],
    [79, 0, 77, 76, 74, 0, 79, 74],
    [72, 0, 76, 79, 81, 0, 79, 76],
    [76, 0, 74, 72, 74, 0, 79, 0],
    [76, 0, 76, 79, 77, 0, 81, 79],
    [84, 0, 79, 76, 74, 0, 76, 79],
    [77, 0, 76, 74, 72, 0, 74, 76],
    [79, 0, 74, 72, 84, 0, 0, 0]
  ];

  var TRACKS = {
    canon: {
      id: 'canon',
      name: '星弦卡农',
      bpm: 116,
      bars: 22,
      buildStartBar: 10,
      dropStartBar: 12,
      dropEndBar: 20,
      chords: CANON_CHORDS,
      melodyA: CANON_MELODY_A,
      melodyDrop: CANON_MELODY_DROP,
      hitFreqs: [587.33, 739.99, 880.00, 1174.66] // D5, F#5, A5, D6
    },
    ode: {
      id: 'ode',
      name: '欢乐超频',
      bpm: 124,
      bars: 22,
      buildStartBar: 12,
      dropStartBar: 14,
      dropEndBar: 22,
      chords: ODE_CHORDS,
      melodyA: ODE_MELODY_A,
      melodyDrop: ODE_MELODY_DROP,
      hitFreqs: [523.25, 659.25, 783.99, 1046.50] // C5, E5, G5, C6
    }
  };

  var engine = {
    ctx: null,
    master: null,
    musicBus: null,
    sfxBus: null,
    delaySend: null,
    noiseBuf: null,

    muted: false,
    trackKey: 'canon',
    playing: false,
    paused: false,
    endedNaturally: false,
    onEnded: null,

    // 精确前瞻调度状态
    startCtxTime: 0,
    pauseOffset: 0,
    nextStepIdx: 0,
    schedTimer: null,
    _unlocked: false,

    init: function () {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;

      if (!this.ctx || this.ctx.state === 'closed') {
        var ctx = new Ctx();
        this.ctx = ctx;

        // 动态母带压缩器，防止多声部叠加爆音并提升响度饱满度
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.005;
        comp.release.value = 0.16;

        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0.0001 : 0.92;
        comp.connect(this.master);
        this.master.connect(ctx.destination);

        this.musicBus = ctx.createGain();
        this.musicBus.gain.value = 0.78;
        this.musicBus.connect(comp);

        this.sfxBus = ctx.createGain();
        this.sfxBus.gain.value = 0.96;
        this.sfxBus.connect(comp);

        // 立体声空间延迟混响总线（让实时合成器立刻拥有音乐厅空间感）
        var dL = ctx.createDelay(1.0);
        var dR = ctx.createDelay(1.0);
        dL.delayTime.value = 0.258;
        dR.delayTime.value = 0.387;

        var fbL = ctx.createGain();
        var fbR = ctx.createGain();
        fbL.gain.value = 0.34;
        fbR.gain.value = 0.32;

        var damp = ctx.createBiquadFilter();
        damp.type = 'lowpass';
        damp.frequency.value = 2600;

        var wet = ctx.createGain();
        wet.gain.value = 0.26;

        this.delaySend = ctx.createGain();
        this.delaySend.gain.value = 1.0;

        this.delaySend.connect(damp);
        damp.connect(dL);
        dL.connect(fbL);
        fbL.connect(dR);
        dR.connect(fbR);
        fbR.connect(dL);

        dL.connect(wet);
        dR.connect(wet);
        wet.connect(this.musicBus);

        // 1 秒高质量白噪声缓冲（供军鼓、踩镲与等离子剑气使用）
        var len = ctx.sampleRate;
        this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var ch = this.noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      }

      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(function () {});
      }

      if (!this._unlocked && this.ctx) {
        try {
          var uBuf = this.ctx.createBuffer(1, 1, 22050);
          var uSrc = this.ctx.createBufferSource();
          uSrc.buffer = uBuf;
          uSrc.connect(this.ctx.destination);
          uSrc.start(0);
          this._unlocked = true;
        } catch (e) {}
      }

      return this.ctx;
    },

    getTrack: function () {
      return TRACKS[this.trackKey] || TRACKS.canon;
    },

    getDuration: function () {
      var tr = this.getTrack();
      return tr.bars * 4 * (60 / tr.bpm) + 0.8;
    },

    getSongTime: function () {
      if (!this.playing) return this.endedNaturally ? this.getDuration() : 0;
      if (this.paused || !this.ctx) return this.pauseOffset;
      return Math.max(0, this.pauseOffset + (this.ctx.currentTime - this.startCtxTime));
    },

    setMuted: function (m) {
      this.muted = !!m;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0.0001 : 0.92, this.ctx.currentTime, 0.03);
      }
    },

    /** 生成整首曲目的精确谱面数组 [{ hitTime, lane, row, color, dir }] */
    generateBeatmap: function (trackKey, difficulty) {
      var tr = TRACKS[trackKey] || TRACKS.canon;
      var beat = 60 / tr.bpm;
      var chart = [];
      var totalBeats = tr.bars * 4;

      // 从第 1.5 小节（第 6 拍）开始出块，最后 1 小节自然收尾
      for (var b = 6; b < totalBeats - 4; b += 0.5) {
        var bar = Math.floor(b / 4);
        var inBar = b - bar * 4;
        var isHalf = Math.abs(inBar - Math.round(inBar)) > 0.1;
        var isBuild = bar >= tr.buildStartBar && bar < tr.dropStartBar;
        var isDrop = bar >= tr.dropStartBar && bar < tr.dropEndBar;

        if (difficulty === 'casual') {
          if (isHalf) continue;
          if (isBuild && inBar !== 0 && inBar !== 2) continue;
          if (!isDrop && (inBar !== 0 && inBar !== 2)) continue;

          var idx = Math.round(b);
          var isRight = (idx % 2) === 1;
          var color = isRight ? 'cyan' : 'pink';
          var lane = isRight ? 2 : 0;
          var row = (idx % 4 === 2) ? 1 : 0;
          var dirs = ['down', 'any', isRight ? 'right' : 'left', 'any'];
          chart.push({
            hitTime: b * beat,
            lane: lane,
            row: row,
            color: color,
            dir: dirs[idx % 4],
            spawned: false
          });
        } else {
          if (isHalf && !(isDrop && (Math.abs(inBar - 1.5) < 0.05 || Math.abs(inBar - 3.5) < 0.05))) continue;
          var stepIdx = Math.round(b * 2);
          var lanes = [0, 2, 1, 2, 0, 1];
          var ln = lanes[stepIdx % lanes.length];
          var col = ln === 0 ? 'pink' : (ln === 2 ? 'cyan' : (stepIdx % 2 === 0 ? 'cyan' : 'pink'));
          var rw = (stepIdx % 3 === 0) ? 1 : 0;
          var proDirs = ['down', 'up', 'left', 'right', 'down', 'any'];
          chart.push({
            hitTime: b * beat,
            lane: ln,
            row: rw,
            color: col,
            dir: proDirs[stepIdx % proDirs.length],
            spawned: false
          });
        }
      }
      return chart;
    },

    startSong: function (trackKey, onReadyStart) {
      var ctx = this.init();
      if (trackKey && TRACKS[trackKey]) this.trackKey = trackKey;
      this.stopSong();
      this.endedNaturally = false;

      if (!ctx) return;
      this.pauseOffset = 0;
      this.startCtxTime = ctx.currentTime + 0.04;
      this.nextStepIdx = 0;
      this.playing = true;
      this.paused = false;

      this._startScheduler();
      if (onReadyStart) onReadyStart();
    },

    setPaused: function (wantPause) {
      if (!this.playing || !this.ctx) return;
      if (wantPause && !this.paused) {
        this.pauseOffset = this.getSongTime();
        this.paused = true;
        this._stopScheduler();
      } else if (!wantPause && this.paused) {
        var tr = this.getTrack();
        var stepDur = (60 / tr.bpm) * 0.5;
        this.paused = false;
        this.startCtxTime = this.ctx.currentTime;
        this.nextStepIdx = Math.max(0, Math.ceil(this.pauseOffset / stepDur));
        this._startScheduler();
      }
    },

    stopSong: function () {
      this._stopScheduler();
      this.playing = false;
      this.paused = false;
      this.pauseOffset = 0;
      this.nextStepIdx = 0;
    },

    _startScheduler: function () {
      var self = this;
      this._stopScheduler();
      this._tickScheduler();
      this.schedTimer = setInterval(function () {
        self._tickScheduler();
      }, 28);
    },

    _stopScheduler: function () {
      if (this.schedTimer) {
        clearInterval(this.schedTimer);
        this.schedTimer = null;
      }
    },

    /** 140ms 硬件时钟前瞻调度器：零卡顿、精准卡拍 */
    _tickScheduler: function () {
      if (!this.playing || this.paused || !this.ctx) return;

      var tr = this.getTrack();
      var stepDur = (60 / tr.bpm) * 0.5; // 每步 = 1 个八分音符
      var totalSteps = tr.bars * 8;
      var songTime = this.getSongTime();

      if (songTime >= this.getDuration()) {
        this._stopScheduler();
        this.playing = false;
        this.endedNaturally = true;
        if (this.onEnded) this.onEnded();
        return;
      }

      var lookaheadSec = 0.14;
      while (this.nextStepIdx < totalSteps) {
        var stepSongTime = this.nextStepIdx * stepDur;
        if (stepSongTime > songTime + lookaheadSec) break;
        var when = this.startCtxTime + (stepSongTime - this.pauseOffset);
        if (when >= this.ctx.currentTime - 0.03) {
          this._renderStep(tr, this.nextStepIdx, Math.max(this.ctx.currentTime, when), stepDur);
        }
        this.nextStepIdx++;
      }
    },

    /** 实时合成单步乐器编排（和弦 Pad + 电钢琶音 + 滤波主旋律 + 贝斯 + 电子鼓） */
    _renderStep: function (tr, stepIdx, t, stepDur) {
      var bar = Math.floor(stepIdx / 8);
      var inBar = stepIdx % 8; // 0..7
      var chord = tr.chords[bar % tr.chords.length];
      var isIntro = bar < 2;
      var isBuild = bar >= tr.buildStartBar && bar < tr.dropStartBar;
      var isDrop = bar >= tr.dropStartBar && bar < tr.dropEndBar;
      var isOutro = bar >= tr.bars - 2;

      // 1. 温暖和弦铺底（每小节首拍触发，高潮带律动脉冲）
      if (inBar === 0) {
        this._synthPad(chord, t, stepDur * 7.8, isDrop ? 0.11 : 0.085);
      }

      // 2. 清脆水晶电钢/竖琴琶音（贯穿全曲营造精致听感）
      if (!isOutro) {
        var arpNote = chord[1 + (inBar % 3)] + (inBar >= 4 ? 12 : 0);
        this._synthPluck(mtof(arpNote), t, stepDur * 1.4, isDrop ? 0.10 : 0.075);
      }

      // 3. 浑厚合成贝斯（第 2 小节进入）
      if (bar >= 1 && !isOutro) {
        var bassMidi = chord[0];
        if (isDrop) {
          // 高潮强力八分音符滚动贝斯（偶拍低八度、奇拍高八度）
          this._synthBass(mtof(inBar % 2 === 0 ? bassMidi : bassMidi + 12), t, stepDur * 0.88, 0.22);
        } else if (inBar === 0 || inBar === 3 || inBar === 4 || inBar === 6) {
          this._synthBass(mtof(bassMidi), t, stepDur * 1.6, 0.17);
        }
      }

      // 4. 主旋律双失谐滤波 Lead（第 2 小节起登场）
      if (bar >= 2 && !isOutro) {
        var melTable = isDrop ? tr.melodyDrop : tr.melodyA;
        var melMidi = melTable[bar % melTable.length][inBar];
        if (melMidi > 0) {
          this._synthLead(mtof(melMidi), t, stepDur * (isDrop ? 1.55 : 2.1), isDrop ? 0.19 : 0.14, isDrop);
        }
      }

      // 5. 电子鼓组（底鼓 + 军鼓 + 滚奏过渡 + 踩镲）
      if (!isIntro && !isOutro) {
        // 底鼓 Four-on-the-floor
        if (isBuild) {
          // 过渡段加速滚鼓
          if (bar === tr.dropStartBar - 1 || inBar % 2 === 0) {
            this._synthKick(t, 0.34);
            this._synthSnare(t, 0.12 + (inBar / 8) * 0.14);
          }
        } else {
          if (inBar % 2 === 0) this._synthKick(t, isDrop ? 0.44 : 0.34);
          if (inBar === 2 || inBar === 6) this._synthSnare(t, isDrop ? 0.24 : 0.16);
          if (inBar % 2 === 1) this._synthHat(t, isDrop ? 0.11 : 0.065);
          if (isDrop && inBar % 2 === 0) this._synthHat(t, 0.045);
        }
      }
    },

    /** 柔和立体声和弦 Pad */
    _synthPad: function (chordMidis, t, dur, vol) {
      var ctx = this.ctx;
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(1450, t);
      flt.frequency.exponentialRampToValueAtTime(750, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.18);
      g.gain.setValueAtTime(vol * 0.85, t + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g);
      g.connect(this.musicBus);
      g.connect(this.delaySend);

      for (var i = 1; i < chordMidis.length; i++) {
        var o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(mtof(chordMidis[i]), t);
        o.detune.setValueAtTime((i - 2) * 5, t);
        o.connect(flt);
        o.start(t);
        o.stop(t + dur + 0.03);
      }
    },

    /** 清透电钢/竖琴拨弦 Pluck */
    _synthPluck: function (freq, t, dur, vol) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, t);

      var o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2, t);

      var g2 = ctx.createGain();
      g2.gain.value = 0.22;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(g);
      o2.connect(g2);
      g2.connect(g);
      g.connect(this.musicBus);
      g.connect(this.delaySend);

      o.start(t); o.stop(t + dur + 0.02);
      o2.start(t); o2.stop(t + dur + 0.02);
    },

    /** 饱满低通合成 Bass */
    _synthBass: function (freq, t, dur, vol) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, t);

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = 2.2;
      flt.frequency.setValueAtTime(920, t);
      flt.frequency.exponentialRampToValueAtTime(190, t + dur * 0.85);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(flt);
      flt.connect(g);
      g.connect(this.musicBus);

      o.start(t);
      o.stop(t + dur + 0.02);
    },

    /** 宽阔双失谐 Supersaw 滤波主旋律 Lead */
    _synthLead: function (freq, t, dur, vol, bright) {
      var ctx = this.ctx;
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = 1.6;
      flt.frequency.setValueAtTime(bright ? 4800 : 2800, t);
      flt.frequency.exponentialRampToValueAtTime(bright ? 1500 : 980, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.014);
      g.gain.setValueAtTime(vol * 0.78, t + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g);
      g.connect(this.musicBus);
      g.connect(this.delaySend);

      var detunes = [-8, 8];
      for (var i = 0; i < detunes.length; i++) {
        var o = ctx.createOscillator();
        o.type = bright ? 'sawtooth' : 'triangle';
        o.frequency.setValueAtTime(freq, t);
        o.detune.setValueAtTime(detunes[i], t);
        o.connect(flt);
        o.start(t);
        o.stop(t + dur + 0.03);
      }
    },

    _synthKick: function (t, vol) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(148, t);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.09);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      o.connect(g); g.connect(this.musicBus);
      o.start(t); o.stop(t + 0.21);
    },

    _synthSnare: function (t, vol) {
      var ctx = this.ctx;
      if (!this.noiseBuf) return;
      var n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 1100;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      n.connect(flt); flt.connect(g); g.connect(this.musicBus);
      n.start(t); n.stop(t + 0.14);
    },

    _synthHat: function (t, vol) {
      var ctx = this.ctx;
      if (!this.noiseBuf) return;
      var n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 6800;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      n.connect(flt); flt.connect(g); g.connect(this.musicBus);
      n.start(t); n.stop(t + 0.05);
    },

    /** 光剑等离子挥砍破空音效 */
    playWhoosh: function (isRight) {
      var ctx = this.init();
      if (!ctx || !this.noiseBuf) return;
      var now = ctx.currentTime;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.Q.value = 3.2;
      var baseF = isRight ? 480 : 380;
      flt.frequency.setValueAtTime(baseF, now);
      flt.frequency.exponentialRampToValueAtTime(baseF * 3.5, now + 0.06);
      flt.frequency.exponentialRampToValueAtTime(baseF * 1.2, now + 0.14);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      src.connect(flt); flt.connect(g); g.connect(this.sfxBus);
      src.start(now); src.stop(now + 0.16);
    },

    /** 清脆 Beat Saber 斩击瞬态（激光切裂 + 低频重击 + 纯净同调晶音） */
    playSliceHit: function (combo, isPerfect) {
      var ctx = this.init();
      if (!ctx) return;
      var now = ctx.currentTime;
      var freqs = this.getTrack().hitFreqs;
      var freq = freqs[combo % freqs.length];

      if (this.noiseBuf) {
        var nSrc = ctx.createBufferSource();
        nSrc.buffer = this.noiseBuf;
        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(4200, now);
        bp.Q.value = 1.6;
        var ng = ctx.createGain();
        ng.gain.setValueAtTime(isPerfect ? 0.28 : 0.18, now);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
        nSrc.connect(bp); bp.connect(ng); ng.connect(this.sfxBus);
        nSrc.start(now); nSrc.stop(now + 0.07);
      }

      var sub = ctx.createOscillator();
      var sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(210, now);
      sub.frequency.exponentialRampToValueAtTime(55, now + 0.05);
      sg.gain.setValueAtTime(0.28, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      sub.connect(sg); sg.connect(this.sfxBus);
      sub.start(now); sub.stop(now + 0.07);

      var bell = ctx.createOscillator();
      var bg = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2, now);
      bg.gain.setValueAtTime(isPerfect ? 0.15 : 0.09, now);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      bell.connect(bg); bg.connect(this.sfxBus);
      bell.start(now); bell.stop(now + 0.18);
    },

    playBadCut: function () {
      var ctx = this.init();
      if (!ctx) return;
      var now = ctx.currentTime;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(135, now);
      o.frequency.exponentialRampToValueAtTime(62, now + 0.11);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      o.connect(g); g.connect(this.sfxBus);
      o.start(now); o.stop(now + 0.14);
    }
  };

  if (typeof window !== 'undefined') {
    window.SABER_AUDIO = engine;
  }
})();
