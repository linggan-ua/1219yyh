/**
 * AR 光剑切音块 v5 — 「玩法驱动音乐 + 曲谱智能随机」实时 Web Audio 演奏引擎
 * - 玩法决定音乐：
 *     1) 背景仅播放稳健的节拍骨架伴奏（鼓组 + 贝斯 + 柔和和弦铺底），并随玩家当前连击能量动态增减电钢琶音与滤波亮度；
 *     2) 主旋律完全由玩家切开音块实时演奏出来！切中即刻奏响该拍真实的双失谐立体声主奏乐句，漏砍/切错则主旋律空缺哑火、伴奏瞬间收暗。
 * - 曲谱每局随机、音乐始终正常悦耳：
 *     每局开局按 Beat Saber Flow 顺手流状态机随机编排轨道、高低层与挥砍方向，但每个音块严格绑定《星弦卡农》/《欢乐超频》的真实乐句音高与时值。
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  // 1) 《星弦卡农》D Major: D - A - Bm - F#m - G - D - G - A
  var CANON_CHORDS = [
    [50, 62, 66, 69],
    [45, 57, 61, 64],
    [47, 59, 62, 66],
    [42, 54, 57, 61],
    [43, 55, 59, 62],
    [50, 62, 66, 69],
    [43, 55, 59, 62],
    [45, 57, 61, 64]
  ];
  var CANON_MELODY_A = [
    [78, 0, 0, 0, 76, 0, 0, 0],
    [74, 0, 0, 0, 73, 0, 0, 0],
    [71, 0, 0, 0, 69, 0, 0, 0],
    [71, 0, 0, 0, 73, 0, 0, 0],
    [74, 0, 78, 0, 81, 0, 79, 0],
    [78, 0, 74, 0, 78, 0, 76, 0],
    [74, 0, 71, 0, 74, 0, 78, 0],
    [76, 0, 73, 0, 76, 0, 81, 0]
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
    [48, 60, 64, 67],
    [43, 55, 59, 62],
    [45, 57, 60, 64],
    [40, 52, 55, 59],
    [41, 53, 57, 60],
    [48, 60, 64, 67],
    [41, 53, 57, 60],
    [43, 55, 59, 62]
  ];
  var ODE_MELODY_A = [
    [76, 0, 76, 0, 77, 0, 79, 0],
    [79, 0, 77, 0, 76, 0, 74, 0],
    [72, 0, 72, 0, 74, 0, 76, 0],
    [76, 0, 0, 74, 74, 0, 0, 0],
    [76, 0, 76, 0, 77, 0, 79, 0],
    [79, 0, 77, 0, 76, 0, 74, 0],
    [72, 0, 72, 0, 74, 0, 76, 0],
    [74, 0, 0, 72, 72, 0, 0, 0]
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
      melodyDrop: CANON_MELODY_DROP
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
      melodyDrop: ODE_MELODY_DROP
    }
  };

  var engine = {
    ctx: null,
    master: null,
    backingBus: null,
    backingFilter: null,
    leadBus: null,
    sfxBus: null,
    delaySend: null,
    noiseBuf: null,

    muted: false,
    trackKey: 'canon',
    playing: false,
    paused: false,
    endedNaturally: false,
    onEnded: null,

    // 由玩家连击表现实时驱动的动态音乐能量 (0.0 ~ 1.0)
    performanceEnergy: 0.25,
    currentCombo: 0,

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

        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -13;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.005;
        comp.release.value = 0.16;

        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0.0001 : 0.94;
        comp.connect(this.master);
        this.master.connect(ctx.destination);

        // 伴奏总线（带动态低通滤波器：漏切时短暂收暗，高连击时通透明亮）
        this.backingFilter = ctx.createBiquadFilter();
        this.backingFilter.type = 'lowpass';
        this.backingFilter.frequency.value = 3200;

        this.backingBus = ctx.createGain();
        this.backingBus.gain.value = 0.68;
        this.backingBus.connect(this.backingFilter);
        this.backingFilter.connect(comp);

        // 玩家演奏主奏总线（饱满明亮，直接站在混音最前方）
        this.leadBus = ctx.createGain();
        this.leadBus.gain.value = 0.96;
        this.leadBus.connect(comp);

        // 刀光/瞬态音效总线
        this.sfxBus = ctx.createGain();
        this.sfxBus.gain.value = 0.85;
        this.sfxBus.connect(comp);

        // 立体声空间延迟混响（让玩家切出来的每一个主旋律音符都有音乐厅余韵）
        var dL = ctx.createDelay(1.0);
        var dR = ctx.createDelay(1.0);
        dL.delayTime.value = 0.255;
        dR.delayTime.value = 0.382;

        var fbL = ctx.createGain();
        var fbR = ctx.createGain();
        fbL.gain.value = 0.36;
        fbR.gain.value = 0.34;

        var damp = ctx.createBiquadFilter();
        damp.type = 'lowpass';
        damp.frequency.value = 2800;

        var wet = ctx.createGain();
        wet.gain.value = 0.30;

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
        wet.connect(comp);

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
        this.master.gain.setTargetAtTime(this.muted ? 0.0001 : 0.94, this.ctx.currentTime, 0.03);
      }
    },

    /** 玩家连击动态更新伴奏亮度与织体丰满度 */
    setPerformanceCombo: function (combo) {
      this.currentCombo = Math.max(0, combo || 0);
      this.performanceEnergy = Math.min(1, 0.2 + this.currentCombo / 14);
      if (this.backingFilter && this.ctx) {
        var targetHz = 1600 + this.performanceEnergy * 4600;
        this.backingFilter.frequency.setTargetAtTime(targetHz, this.ctx.currentTime, 0.14);
      }
    },

    /** 漏切或错切时：该拍主旋律空缺，伴奏短暂收暗提示断拍 */
    notifyMiss: function () {
      this.currentCombo = 0;
      this.performanceEnergy = 0.12;
      if (this.backingFilter && this.ctx) {
        var now = this.ctx.currentTime;
        this.backingFilter.frequency.cancelScheduledValues(now);
        this.backingFilter.frequency.setTargetAtTime(620, now, 0.04);
        this.backingFilter.frequency.setTargetAtTime(1900, now + 0.26, 0.28);
      }
    },

    /**
     * 每局智能随机生成曲谱（轨道 / 高度 / 顺手流方向随机，但每个音块严格绑定真实乐句音高！）
     * - 保证每次重开都是全新走位挑战，且切中后演奏出的始终是完整悦耳的正常音乐！
     */
    generateBeatmap: function (trackKey, difficulty) {
      var tr = TRACKS[trackKey] || TRACKS.canon;
      var stepDur = (60 / tr.bpm) * 0.5; // 1 个八分音符秒数
      var totalSteps = tr.bars * 8;
      var rawEvents = [];

      // 1. 提取曲目第 1.5 小节至倒数第 1.5 小节的真实旋律事件表
      for (var s = 12; s < totalSteps - 10; s++) {
        var bar = Math.floor(s / 8);
        var inBar = s % 8;
        var isDrop = bar >= tr.dropStartBar && bar < tr.dropEndBar;
        var melTable = isDrop ? tr.melodyDrop : tr.melodyA;
        var midi = melTable[bar % melTable.length][inBar];

        // 畅爽模式：保留四分主拍上的核心旋律音符（若高潮可偶尔带入切分点）
        // 大师模式：保留全部真实主旋律八分音符！
        if (midi <= 0) {
          // 某些长音休止小节若主拍空缺，大师模式可在强拍补一颗和弦引导音保持律动
          if (difficulty === 'pro' && (inBar === 0 || inBar === 4)) {
            var ch = tr.chords[bar % tr.chords.length];
            midi = ch[1 + (bar % 2)] + 12;
          } else {
            continue;
          }
        } else if (difficulty === 'casual') {
          var isOffEighth = (inBar % 2 === 1);
          if (isOffEighth) continue;
          // 非高潮段如果 4 个四分拍全满，随机稀疏化保留核心乐句，避免手忙脚乱
          if (!isDrop && (inBar === 2 || inBar === 6) && Math.random() < 0.32) continue;
        }

        rawEvents.push({
          step: s,
          hitTime: s * stepDur,
          midi: midi,
          isDrop: isDrop
        });
      }

      // 2. 计算每颗音符到下一颗音符的自然延音时值，让演奏连贯好听
      for (var i = 0; i < rawEvents.length; i++) {
        var nextT = (i + 1 < rawEvents.length) ? rawEvents[i + 1].hitTime : (rawEvents[i].hitTime + stepDur * 2.5);
        var gap = nextT - rawEvents[i].hitTime;
        rawEvents[i].noteDur = Math.max(stepDur * 1.15, Math.min(stepDur * 3.8, gap * 1.12));
      }

      // 3. Beat Saber Flow 顺手流随机编排器（每局独立随机生成！）
      var chart = [];
      var lastDirByColor = { pink: 'up', cyan: 'up' };
      var lastSide = Math.random() < 0.5 ? 0 : 1; // 0=左粉, 1=右青
      var sameSideStreak = 0;
      var phraseMode = pick(['alternate', 'wave', 'mirror']);

      // 顺手方向转移表：避免连续两次同向别扭硬拗，保证手腕挥砍行云流水
      var FLOW_NEXT = {
        down: ['up', 'left', 'right', 'any'],
        up: ['down', 'left', 'right', 'any'],
        left: ['right', 'down', 'up', 'any'],
        right: ['left', 'down', 'up', 'any'],
        any: ['down', 'up', 'left', 'right']
      };

      for (var k = 0; k < rawEvents.length; k++) {
        var ev = rawEvents[k];

        // 每 8 颗音块随机切换一次空间编排风格（左右交替 / 阶梯波浪 / 镜像呼应）
        if (k % 8 === 0) {
          phraseMode = pick(['alternate', 'wave', 'mirror']);
        }

        var useRight;
        if (phraseMode === 'alternate') {
          useRight = (sameSideStreak >= 1) ? (lastSide === 0) : (Math.random() < 0.75 ? (lastSide === 0) : (lastSide === 1));
        } else if (phraseMode === 'wave') {
          useRight = (sameSideStreak >= 2) ? (lastSide === 0) : (Math.random() < 0.5 ? (lastSide === 1) : (lastSide === 0));
        } else {
          useRight = (k % 4 < 2) ? (lastSide === 0) : (lastSide === 1);
          if (sameSideStreak >= 2) useRight = (lastSide === 0);
        }

        var sideIdx = useRight ? 1 : 0;
        if (sideIdx === lastSide) sameSideStreak++;
        else { lastSide = sideIdx; sameSideStreak = 1; }

        var color = useRight ? 'cyan' : 'pink';
        var lane;
        if (difficulty === 'casual') {
          // 畅爽模式以左/右双轨为主，偶尔随机切入中轨增加趣味
          lane = (Math.random() < 0.16) ? 1 : (useRight ? 2 : 0);
        } else {
          // 大师模式三轨自由随机游走
          lane = (Math.random() < 0.32) ? 1 : (useRight ? 2 : 0);
        }

        // 高低层随旋律音高起伏 + 随机扰动（音高高时倾向于上层，符合音乐空间直觉！）
        var highBias = ev.midi >= 77 ? 0.65 : 0.30;
        var row = Math.random() < highBias ? 1 : 0;

        // 按 Flow 状态机随机挑选顺手方向
        var prevDir = lastDirByColor[color];
        var pool = FLOW_NEXT[prevDir] || ['down', 'up', 'any'];
        var dir = pick(pool);
        // 畅爽模式适当多一点万能圆点，上手更轻松
        if (difficulty === 'casual' && Math.random() < 0.22) dir = 'any';
        lastDirByColor[color] = dir;

        chart.push({
          hitTime: ev.hitTime,
          midi: ev.midi,
          noteDur: ev.noteDur,
          isDrop: ev.isDrop,
          lane: lane,
          row: row,
          color: color,
          dir: dir,
          spawned: false
        });
      }

      return chart;
    },

    startSong: function (trackKey, onReadyStart) {
      var ctx = this.init();
      if (trackKey && TRACKS[trackKey]) this.trackKey = trackKey;
      this.stopSong();
      this.endedNaturally = false;
      this.setPerformanceCombo(0);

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

    _tickScheduler: function () {
      if (!this.playing || this.paused || !this.ctx) return;

      var tr = this.getTrack();
      var stepDur = (60 / tr.bpm) * 0.5;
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
          this._renderBackingStep(tr, this.nextStepIdx, Math.max(this.ctx.currentTime, when), stepDur);
        }
        this.nextStepIdx++;
      }
    },

    /**
     * 背景仅演奏「节拍与和声骨架伴奏」：
     * - 绝不替玩家偷放主旋律（主旋律必须靠挥剑切开音块亲手奏响！）
     * - 伴奏织体会随着玩家连击表现动态升级：连击越高，电钢琶音与滚奏贝斯越丰满！
     */
    _renderBackingStep: function (tr, stepIdx, t, stepDur) {
      var bar = Math.floor(stepIdx / 8);
      var inBar = stepIdx % 8;
      var chord = tr.chords[bar % tr.chords.length];
      var isIntro = bar < 2;
      var isBuild = bar >= tr.buildStartBar && bar < tr.dropStartBar;
      var isDrop = bar >= tr.dropStartBar && bar < tr.dropEndBar;
      var isOutro = bar >= tr.bars - 2;
      var energy = this.performanceEnergy;

      // 1. 柔和和弦铺底（始终提供清晰调性归属感）
      if (inBar === 0) {
        this._synthPad(chord, t, stepDur * 7.8, 0.065 + energy * 0.04);
      }

      // 2. 动态加花电钢琶音（连击 >= 4 时随玩法解锁，让编曲越砍越华丽！）
      if (!isOutro && (isIntro || this.currentCombo >= 4)) {
        var arpNote = chord[1 + (inBar % 3)] + (inBar >= 4 ? 12 : 0);
        this._synthPluck(mtof(arpNote), t, stepDur * 1.3, isIntro ? 0.06 : (0.045 + energy * 0.055));
      }

      // 3. 稳健节拍低音贝斯
      if (bar >= 1 && !isOutro) {
        var bassMidi = chord[0];
        if (isDrop && this.currentCombo >= 4) {
          this._synthBass(mtof(inBar % 2 === 0 ? bassMidi : bassMidi + 12), t, stepDur * 0.85, 0.16 + energy * 0.06);
        } else if (inBar === 0 || inBar === 4) {
          this._synthBass(mtof(bassMidi), t, stepDur * 1.8, 0.15);
        }
      }

      // 4. 清晰电子鼓节拍骨架（为玩家提供精准的卡拍律动）
      if (!isOutro) {
        if (isIntro) {
          // 前奏轻拍节拍器提示准备入场
          if (inBar % 2 === 0) this._synthHat(t, 0.055);
        } else if (isBuild) {
          if (bar === tr.dropStartBar - 1 || inBar % 2 === 0) {
            this._synthKick(t, 0.30);
            this._synthSnare(t, 0.10 + (inBar / 8) * 0.12);
          }
        } else {
          if (inBar % 2 === 0) this._synthKick(t, isDrop ? 0.38 : 0.30);
          if (inBar === 2 || inBar === 6) this._synthSnare(t, isDrop ? 0.20 : 0.14);
          if (inBar % 2 === 1) this._synthHat(t, 0.055 + energy * 0.05);
        }
      }
    },

    /**
     * 核心「玩法决定音乐」：玩家挥剑切中音块时，实时奏响该拍真实的立体声主旋律音符！
     */
    playNoteHit: function (blk, combo, isPerfect) {
      var ctx = this.init();
      if (!ctx) return;
      var now = ctx.currentTime;
      var midi = (blk && blk.midi) ? blk.midi : 74;
      var dur = (blk && blk.noteDur) ? blk.noteDur : 0.55;
      var freq = mtof(midi);

      this.setPerformanceCombo(combo);

      // 1. 饱满立体的双失谐主旋律 Lead（PERFECT 通透明亮，GOOD 柔和完整）
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = isPerfect ? 1.8 : 1.1;
      flt.frequency.setValueAtTime(isPerfect ? 5400 : 2600, now);
      flt.frequency.exponentialRampToValueAtTime(isPerfect ? 1600 : 950, now + dur);

      var vol = isPerfect ? 0.28 : 0.20;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.01);
      g.gain.setValueAtTime(vol * 0.80, now + dur * 0.52);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.06);

      flt.connect(g);
      g.connect(this.leadBus);
      g.connect(this.delaySend);

      var detunes = [-7, 7];
      for (var i = 0; i < detunes.length; i++) {
        var o = ctx.createOscillator();
        o.type = (blk && blk.isDrop) ? 'sawtooth' : 'triangle';
        o.frequency.setValueAtTime(freq, now);
        o.detune.setValueAtTime(detunes[i], now);
        o.connect(flt);
        o.start(now);
        o.stop(now + dur + 0.08);
      }

      // 2. 清透钢琴泛音起音（赋予每个砍出的音符极强打击演奏颗粒感）
      var bell = ctx.createOscillator();
      var bg = ctx.createGain();
      bell.type = 'sine';
      // 高连击 (combo >= 8) 且 PERFECT 时叠加高八度星光泛音！
      bell.frequency.setValueAtTime((combo >= 8 && isPerfect) ? freq * 2 : freq, now);
      bg.gain.setValueAtTime(isPerfect ? 0.16 : 0.09, now);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.28, dur));
      bell.connect(bg);
      bg.connect(this.leadBus);
      bg.connect(this.delaySend);
      bell.start(now);
      bell.stop(now + 0.30);

      // 3. 克制清脆的激光切裂瞬态 + 低频打击感
      if (this.noiseBuf) {
        var nSrc = ctx.createBufferSource();
        nSrc.buffer = this.noiseBuf;
        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(4400, now);
        bp.Q.value = 1.8;
        var ng = ctx.createGain();
        ng.gain.setValueAtTime(isPerfect ? 0.20 : 0.12, now);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
        nSrc.connect(bp); bp.connect(ng); ng.connect(this.sfxBus);
        nSrc.start(now); nSrc.stop(now + 0.06);
      }

      var sub = ctx.createOscillator();
      var sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(195, now);
      sub.frequency.exponentialRampToValueAtTime(52, now + 0.048);
      sg.gain.setValueAtTime(0.22, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      sub.connect(sg); sg.connect(this.sfxBus);
      sub.start(now); sub.stop(now + 0.065);
    },

    _synthPad: function (chordMidis, t, dur, vol) {
      var ctx = this.ctx;
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(1300, t);
      flt.frequency.exponentialRampToValueAtTime(680, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.18);
      g.gain.setValueAtTime(vol * 0.85, t + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g);
      g.connect(this.backingBus);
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

    _synthPluck: function (freq, t, dur, vol) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, t);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(g);
      g.connect(this.backingBus);
      g.connect(this.delaySend);

      o.start(t);
      o.stop(t + dur + 0.02);
    },

    _synthBass: function (freq, t, dur, vol) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, t);

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = 2.0;
      flt.frequency.setValueAtTime(840, t);
      flt.frequency.exponentialRampToValueAtTime(180, t + dur * 0.85);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(flt);
      flt.connect(g);
      g.connect(this.backingBus);

      o.start(t);
      o.stop(t + dur + 0.02);
    },

    _synthKick: function (t, vol) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(145, t);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.09);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      o.connect(g); g.connect(this.backingBus);
      o.start(t); o.stop(t + 0.21);
    },

    _synthSnare: function (t, vol) {
      var ctx = this.ctx;
      if (!this.noiseBuf) return;
      var n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 1150;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      n.connect(flt); flt.connect(g); g.connect(this.backingBus);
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
      n.connect(flt); flt.connect(g); g.connect(this.backingBus);
      n.start(t); n.stop(t + 0.05);
    },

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
      flt.frequency.exponentialRampToValueAtTime(baseF * 3.4, now + 0.055);
      flt.frequency.exponentialRampToValueAtTime(baseF * 1.2, now + 0.13);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      src.connect(flt); flt.connect(g); g.connect(this.sfxBus);
      src.start(now); src.stop(now + 0.15);
    },

    playBadCut: function () {
      var ctx = this.init();
      if (!ctx) return;
      this.notifyMiss();
      var now = ctx.currentTime;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(130, now);
      o.frequency.exponentialRampToValueAtTime(58, now + 0.11);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      o.connect(g); g.connect(this.sfxBus);
      o.start(now); o.stop(now + 0.14);
    }
  };

  if (typeof window !== 'undefined') {
    window.SABER_AUDIO = engine;
  }
})();
