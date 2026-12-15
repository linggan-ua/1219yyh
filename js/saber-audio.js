/**
 * AR 光剑切音块 v2 — 硬件时钟级 (Lookahead) 电音编曲与光剑音效引擎
 * - 采用 Web Audio 预调度时钟 (25ms 轮询 / 100ms 提前量)，即使手机 AR 偶发掉帧，鼓点与音乐依然零抖动
 * - 内置 2 首结构完整（前奏 -> 主歌 -> 蓄力 Build-up -> 高潮 Drop -> 尾奏）的原创电子曲目：
 *     1) 《星海脉冲 · STAR PULSE》(112 BPM · 旋律电音，轻松畅爽)
 *     2) 《时光超频 · CHRONO DRIVE》(126 BPM · 赛博合成波，动感燃曲)
 * - 谱面音块由音频时钟精确提前 leadTime 派发给 3D 渲染层，确保音块到达判定框的瞬间严丝合缝卡在拍点上
 */
(function () {
  'use strict';

  var NOTE_HZ = {
    F2: 87.31, G2: 98.00, A2: 110.00, C3: 130.81, D3: 146.83, E3: 164.81,
    F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
    C6: 1046.50, D6: 1174.66, E6: 1318.51
  };

  var TRACKS = {
    pulse: {
      id: 'pulse',
      name: '星海脉冲',
      bpm: 112,
      totalBars: 22, // 约 47 秒（前奏2 + 主歌6 + 蓄力2 + 高潮Drop10 + 尾奏2）
      // Fmaj7 - G6 - Em7 - Am9 (治愈燃系旋律电音进行)
      chords: [
        ['F3', 'A3', 'C4', 'E4'],
        ['G3', 'B3', 'D4', 'E4'],
        ['E3', 'G3', 'B3', 'D4'],
        ['A3', 'C4', 'E4', 'B4']
      ],
      bass: ['F2', 'G2', 'E3', 'A2'],
      lead: [
        'A4', 'C5', 'E5', 'G5',  'G5', 'E5', 'D5', 'B4',
        'G4', 'B4', 'D5', 'E5',  'E5', 'C5', 'B4', 'A4'
      ],
      sliceScale: ['C5', 'D5', 'E5', 'G5', 'A5', 'B5', 'C6', 'E6']
    },
    chrono: {
      id: 'chrono',
      name: '时光超频',
      bpm: 126,
      totalBars: 24, // 约 46 秒
      // Am - F - C - G (经典 Beat Saber 赛博燃曲进行)
      chords: [
        ['A3', 'C4', 'E4', 'A4'],
        ['F3', 'A3', 'C4', 'F4'],
        ['C3', 'G3', 'C4', 'E4'],
        ['G3', 'B3', 'D4', 'G4']
      ],
      bass: ['A2', 'F2', 'C3', 'G2'],
      lead: [
        'E5', 'A5', 'G5', 'E5',  'F5', 'A5', 'C6', 'A5',
        'G5', 'C6', 'B5', 'G5',  'D5', 'G5', 'B5', 'D6'
      ],
      sliceScale: ['A4', 'C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'E6']
    }
  };

  var engine = {
    ctx: null,
    master: null,
    dry: null,
    wet: null,
    noiseBuf: null,
    muted: false,
    playing: false,
    paused: false,

    trackKey: 'pulse',
    difficulty: 'casual', // 'casual' (畅爽) | 'pro' (大师)
    leadTimeSteps: 6,     // 提前 6 个八分/四分节拍点生成音块

    nextNoteTime: 0,
    current16th: 0,
    total16ths: 0,
    schedulerTimer: null,
    onBeatCallback: null,
    onSpawnNoteCallback: null,
    onSongEndCallback: null,

    // 供外部查询当前平滑歌曲进度 (0..1)
    songStartAudioTime: 0,
    pauseOffsetSec: 0,

    init: function () {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!this.ctx || this.ctx.state === 'closed') {
        var ctx = new Ctx();
        this.ctx = ctx;

        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 12;
        comp.ratio.value = 5;
        comp.attack.value = 0.003;
        comp.release.value = 0.15;
        comp.connect(ctx.destination);

        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0.0001 : 0.88;
        this.master.connect(comp);

        this.dry = ctx.createGain();
        this.dry.gain.value = 0.82;
        this.dry.connect(this.master);

        this.wet = ctx.createGain();
        this.wet.gain.value = 0.28;
        var conv = ctx.createConvolver();
        conv.buffer = this._buildReverbIR(ctx, 1.35, 3.0);
        this.wet.connect(conv);
        conv.connect(this.master);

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

    _buildReverbIR: function (ctx, sec, decay) {
      var len = Math.floor(ctx.sampleRate * sec);
      var buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var c = 0; c < 2; c++) {
        var d = buf.getChannelData(c);
        var lp = 0;
        for (var i = 0; i < len; i++) {
          var env = Math.pow(1 - i / len, decay);
          lp += 0.35 * ((Math.random() * 2 - 1) - lp);
          d[i] = lp * env * 0.6;
        }
      }
      return buf;
    },

    getTrack: function () {
      return TRACKS[this.trackKey] || TRACKS.pulse;
    },

    getTravelTime: function () {
      var tr = this.getTrack();
      var beatSec = 60 / tr.bpm;
      // 畅爽模式给足 2.5 拍飞行时间，从容看清；大师模式 2.0 拍更刺激
      return beatSec * (this.difficulty === 'pro' ? 2.0 : 2.5);
    },

    getSongDuration: function () {
      var tr = this.getTrack();
      return tr.totalBars * 4 * (60 / tr.bpm);
    },

    getProgress: function () {
      if (!this.playing || !this.ctx) return 0;
      var dur = this.getSongDuration();
      return Math.min(1, Math.max(0, this.current16th / Math.max(1, this.total16ths)));
    },

    setMuted: function (m) {
      this.muted = !!m;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0.0001 : 0.88, this.ctx.currentTime, 0.03);
      }
    },

    startSong: function (trackKey, difficulty) {
      var ctx = this.init();
      if (!ctx) return;
      if (trackKey && TRACKS[trackKey]) this.trackKey = trackKey;
      if (difficulty) this.difficulty = difficulty;

      this.stopSong();
      var tr = this.getTrack();
      this.total16ths = tr.totalBars * 16;
      this.current16th = 0;
      this.playing = true;
      this.paused = false;
      this.nextNoteTime = ctx.currentTime + 0.08;

      var self = this;
      this.schedulerTimer = setInterval(function () {
        self._schedulerTick();
      }, 25);
    },

    setPaused: function (p) {
      if (!this.playing || !this.ctx) return;
      if (p && !this.paused) {
        this.paused = true;
      } else if (!p && this.paused) {
        this.paused = false;
        this.nextNoteTime = this.ctx.currentTime + 0.05;
      }
    },

    stopSong: function () {
      this.playing = false;
      this.paused = false;
      if (this.schedulerTimer) {
        clearInterval(this.schedulerTimer);
        this.schedulerTimer = null;
      }
    },

    _schedulerTick: function () {
      if (!this.playing || this.paused || !this.ctx || this.ctx.state !== 'running') return;
      var tr = this.getTrack();
      var stepSec = (60 / tr.bpm) / 4;

      while (this.nextNoteTime < this.ctx.currentTime + 0.11) {
        if (this.current16th >= this.total16ths) {
          this.stopSong();
          if (this.onSongEndCallback) this.onSongEndCallback();
          return;
        }
        this._scheduleStep(tr, this.current16th, this.nextNoteTime, stepSec);
        this.nextNoteTime += stepSec;
        this.current16th++;
      }
    },

    _scheduleStep: function (tr, step16, time, stepSec) {
      var bar = Math.floor(step16 / 16);
      var s = step16 % 16;
      var chordIdx = bar % 4;
      var isIntro = bar < 2;
      var isVerse = bar >= 2 && bar < 8;
      var isBuild = bar >= 8 && bar < 10;
      var isDrop = bar >= 10 && bar < tr.totalBars - 2;
      var isOutro = bar >= tr.totalBars - 2;

      var self = this;
      var delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);

      // 1. 视觉节拍脉冲回调（每四分音符）
      if (s % 4 === 0 && this.onBeatCallback) {
        setTimeout(function () {
          if (self.playing && !self.paused && self.onBeatCallback) {
            self.onBeatCallback(bar, s / 4, isDrop);
          }
        }, delayMs);
      }

      // 2. 提前 travelTime 派发谱面音块，保证音块到达判定框的时刻正好对齐重拍！
      var travelSteps = this.difficulty === 'pro' ? 8 : 10; // 2.0 拍 vs 2.5 拍 (以16分音符计)
      var hitStep = step16 + travelSteps;
      if (hitStep < this.total16ths - 16) {
        var noteSpec = this._chartAtStep(tr, hitStep);
        if (noteSpec && this.onSpawnNoteCallback) {
          setTimeout(function () {
            if (self.playing && !self.paused && self.onSpawnNoteCallback) {
              self.onSpawnNoteCallback(noteSpec);
            }
          }, delayMs);
        }
      }

      // 3. 音乐编曲分层合成
      // (A) 底鼓：前奏轻柔，主歌与高潮四四拍强劲驱动，蓄力段加密滚奏
      if (!isOutro) {
        if (isBuild) {
          if (bar === 8 && s % 4 === 0) this._kick(time, 0.36);
          if (bar === 9 && s % 2 === 0) this._kick(time, 0.32 + (s / 16) * 0.15);
        } else if (!isIntro && s % 4 === 0) {
          this._kick(time, isDrop ? 0.48 : 0.38);
        } else if (isIntro && s === 0) {
          this._kick(time, 0.28);
        }
      }

      // (B) 军鼓与拍手
      if ((isVerse || isDrop) && (s === 4 || s === 12)) {
        this._snare(time, isDrop ? 0.28 : 0.19);
      } else if (isBuild && bar === 9 && s >= 8) {
        this._snare(time, 0.12 + ((s - 8) / 8) * 0.18);
      }

      // (C) 动感踩镲
      if (!isIntro && !isOutro) {
        if (isDrop && s % 2 === 1) this._hihat(time, 0.085);
        else if (s % 4 === 2) this._hihat(time, 0.075);
      }

      // (D) 侧链律动 Supersaw 和弦垫 (反拍呼吸感 Sidechain Pump!)
      if (s % 4 === 0) {
        var chord = tr.chords[chordIdx];
        var pumpAmp = isDrop ? 0.085 : (isIntro || isOutro ? 0.055 : 0.068);
        var pumpAttack = (!isIntro && !isOutro) ? stepSec * 1.4 : 0.03; // 模拟受底鼓侧链压缩后的抽吸感
        for (var c = 0; c < chord.length; c++) {
          this._supersawNote(NOTE_HZ[chord[c]], time, stepSec * 3.8, pumpAmp, pumpAttack);
        }
      }

      // (E) 脉冲合成贝斯
      if (!isIntro && !isOutro && (s % 2 === 0)) {
        var bassHz = NOTE_HZ[tr.bass[chordIdx]];
        var octaveUp = (isDrop && s % 4 === 2) ? 2 : 1;
        this._bass(bassHz * octaveUp, time, stepSec * 1.8, isDrop ? 0.19 : 0.14);
      }

      // (F) 主旋律 Lead / 晶莹琶音
      if (isDrop || isVerse || isIntro) {
        if (s % 2 === 0) {
          var leadIdx = ((chordIdx * 4) + Math.floor(s / 4)) % tr.lead.length;
          var leadHz = NOTE_HZ[tr.lead[leadIdx]];
          if (s % 4 === 2) leadHz *= 0.5;
          this._leadPluck(leadHz, time, isDrop ? 0.12 : 0.075, isDrop);
        }
      }
    },

    /**
     * 为手持手机 AR 专门调校的人体工学谱面生成器：
     * - 畅爽模式 (casual)：以每 2 拍（甚至前奏每 4 拍）一颗为主，高潮段才每 1 拍一颗；
     *   左红右蓝顺手排布，大量「圆点自由切 ●」+ 顺手「下劈 ▼ / 外挥」，绝不别手！
     * - 大师模式 (pro)：三轨全开 + 明确四向箭头 + 高潮双连切！
     */
    _chartAtStep: function (tr, step16) {
      var bar = Math.floor(step16 / 16);
      var s = step16 % 16;
      if (bar < 1) return null; // 第一小节留给玩家准备

      var isDrop = bar >= 10 && bar < tr.totalBars - 2;
      var isBuild = bar >= 8 && bar < 10;

      if (this.difficulty === 'casual') {
        // 畅爽模式：主歌每 2 拍 1 颗 (s===0, 8)；高潮每 1 拍 1 颗 (s===0, 4, 8, 12)，蓄力段留白蓄势
        if (isBuild) {
          if (s !== 0) return null;
        } else if (isDrop) {
          if (s % 4 !== 0) return null;
        } else {
          if (s !== 0 && s !== 8) return null;
        }

        var beatNum = Math.floor(step16 / 4);
        var side = beatNum % 2; // 0: 左红, 1: 右蓝 — 左右交替极顺手
        var color = side === 0 ? 'pink' : 'cyan';
        var lane = side === 0 ? 0 : 2;
        var row = (beatNum % 4 === 2) ? 1 : 0;
        // 畅爽模式 50% 是任意方向圆点块，其余是极顺手的下劈或向外横斩
        var dirs = ['down', 'any', side === 0 ? 'left' : 'right', 'any'];
        var dir = dirs[beatNum % 4];
        return { lane: lane, row: row, color: color, dir: dir };
      } else {
        // 大师模式：主歌每拍 1 颗，高潮加入反拍切分音
        var allow = (s % 4 === 0) || (isDrop && (s === 6 || s === 14));
        if (!allow) return null;
        var idx = Math.floor(step16 / 2);
        var lanes = [0, 2, 1, 2, 0, 1];
        var ln = lanes[idx % lanes.length];
        var col = ln === 0 ? 'pink' : (ln === 2 ? 'cyan' : (idx % 2 === 0 ? 'cyan' : 'pink'));
        var rw = (idx % 3 === 0) ? 1 : 0;
        var proDirs = ['down', 'up', 'left', 'right', 'down', 'any'];
        return { lane: ln, row: rw, color: col, dir: proDirs[idx % proDirs.length] };
      }
    },

    _kick: function (time, amp) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(156, time);
      o.frequency.exponentialRampToValueAtTime(42, time + 0.085);
      g.gain.setValueAtTime(amp, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);
      o.connect(g); g.connect(this.dry);
      o.start(time); o.stop(time + 0.26);
    },

    _snare: function (time, amp) {
      var ctx = this.ctx;
      if (this.noiseBuf) {
        var src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        var flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = 1950;
        var g = ctx.createGain();
        g.gain.setValueAtTime(amp, time);
        g.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);
        src.connect(flt); flt.connect(g);
        g.connect(this.dry); g.connect(this.wet);
        src.start(time); src.stop(time + 0.16);
      }
      var o = ctx.createOscillator();
      var og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(220, time);
      o.frequency.exponentialRampToValueAtTime(115, time + 0.06);
      og.gain.setValueAtTime(amp * 0.7, time);
      og.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
      o.connect(og); og.connect(this.dry);
      o.start(time); o.stop(time + 0.1);
    },

    _hihat: function (time, amp) {
      if (!this.noiseBuf) return;
      var ctx = this.ctx;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 7600;
      var g = ctx.createGain();
      g.gain.setValueAtTime(amp, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
      src.connect(flt); flt.connect(g); g.connect(this.dry);
      src.start(time); src.stop(time + 0.055);
    },

    _bass: function (freq, time, dur, amp) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      var flt = ctx.createBiquadFilter();
      var g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, time);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(740, time);
      flt.frequency.exponentialRampToValueAtTime(160, time + dur * 0.85);
      flt.Q.value = 2.2;
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(amp, time + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      o.connect(flt); flt.connect(g); g.connect(this.dry);
      o.start(time); o.stop(time + dur + 0.02);
    },

    _supersawNote: function (freq, time, dur, amp, attack) {
      var ctx = this.ctx;
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      var flt = ctx.createBiquadFilter();
      var g = ctx.createGain();
      o1.type = 'sawtooth';
      o2.type = 'sawtooth';
      o1.frequency.setValueAtTime(freq * 0.996, time);
      o2.frequency.setValueAtTime(freq * 1.004, time);
      flt.type = 'lowpass';
      flt.frequency.value = 2200;
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(amp, time + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      o1.connect(flt); o2.connect(flt); flt.connect(g);
      g.connect(this.dry); g.connect(this.wet);
      o1.start(time); o2.start(time);
      o1.stop(time + dur + 0.03); o2.stop(time + dur + 0.03);
    },

    _leadPluck: function (freq, time, amp, bright) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      var flt = ctx.createBiquadFilter();
      var g = ctx.createGain();
      o.type = bright ? 'sawtooth' : 'triangle';
      o.frequency.setValueAtTime(freq, time);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(bright ? 4200 : 2400, time);
      flt.frequency.exponentialRampToValueAtTime(600, time + 0.22);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(amp, time + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.26);
      o.connect(flt); flt.connect(g);
      g.connect(this.dry); g.connect(this.wet);
      o.start(time); o.stop(time + 0.28);
    },

    /** 光剑等离子挥砍破空声 */
    playWhoosh: function (isRight) {
      var ctx = this.init();
      if (!ctx || !this.noiseBuf) return;
      var now = ctx.currentTime;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.Q.value = 3.6;
      var baseF = isRight ? 460 : 360;
      flt.frequency.setValueAtTime(baseF, now);
      flt.frequency.exponentialRampToValueAtTime(baseF * 3.8, now + 0.065);
      flt.frequency.exponentialRampToValueAtTime(baseF * 1.1, now + 0.15);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.13, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      src.connect(flt); flt.connect(g); g.connect(this.dry);
      src.start(now); src.stop(now + 0.17);
    },

    /** 暴爽光剑劈裂音块音效：等离子撕裂瞬态 + 歌曲同调式旋律音 + 低频打击冲击 */
    playSliceHit: function (combo, isPerfect) {
      var ctx = this.init();
      if (!ctx) return;
      var now = ctx.currentTime;
      var tr = this.getTrack();
      var noteName = tr.sliceScale[combo % tr.sliceScale.length];
      var freq = NOTE_HZ[noteName] || 659.25;

      // 1. 清脆等离子激光切裂声
      if (this.noiseBuf) {
        var nSrc = ctx.createBufferSource();
        nSrc.buffer = this.noiseBuf;
        var hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(3400, now);
        hp.Q.value = 1.8;
        var ng = ctx.createGain();
        ng.gain.setValueAtTime(isPerfect ? 0.24 : 0.16, now);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        nSrc.connect(hp); hp.connect(ng); ng.connect(this.dry);
        nSrc.start(now); nSrc.stop(now + 0.08);
      }

      // 2. 打击低频质感 Punch
      var sub = ctx.createOscillator();
      var sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(190, now);
      sub.frequency.exponentialRampToValueAtTime(58, now + 0.055);
      sg.gain.setValueAtTime(0.24, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      sub.connect(sg); sg.connect(this.dry);
      sub.start(now); sub.stop(now + 0.08);

      // 3. 与当前曲目完全同调的晶莹合成和弦泛音
      var o1 = ctx.createOscillator();
      var g1 = ctx.createGain();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(freq, now);
      g1.gain.setValueAtTime(isPerfect ? 0.24 : 0.16, now);
      g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      o1.connect(g1); g1.connect(this.dry); g1.connect(this.wet);
      o1.start(now); o1.stop(now + 0.3);

      if (isPerfect) {
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(freq * 2, now);
        g2.gain.setValueAtTime(0.13, now);
        g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
        o2.connect(g2); g2.connect(this.wet);
        o2.start(now); o2.stop(now + 0.35);
      }
    },

    playBadCut: function () {
      var ctx = this.init();
      if (!ctx) return;
      var now = ctx.currentTime;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(135, now);
      o.frequency.exponentialRampToValueAtTime(65, now + 0.11);
      g.gain.setValueAtTime(0.15, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      o.connect(g); g.connect(this.dry);
      o.start(now); o.stop(now + 0.14);
    }
  };

  window.SABER_AUDIO = engine;
})();
