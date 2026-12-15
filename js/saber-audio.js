/**
 * AR 光剑切音块 v3 — 母带级 MP3 AudioBuffer 零漂移同步音频引擎
 * - 预加载解码两首母带级立体声电音编曲：
 *     1) 《星弦卡农 · CYBER CANON》(116 BPM · D大调电音弦乐流行)
 *     2) 《欢乐超频 · ODE TO FUTURE》(124 BPM · C大调赛博交响电音)
 * - 提供硬件级 getSongTime() 音频精确时钟，3D 音块位置直接由 (hitTime - songTime) 驱动，彻底杜绝音画不同步！
 * - 真实 Beat Saber 等离子破空与清脆同调斩击音效
 */
(function () {
  'use strict';

  var TRACKS = {
    canon: {
      id: 'canon',
      name: '星弦卡农',
      url: 'assets/audio/saber-canon-116.mp3',
      bpm: 116,
      bars: 22,
      dropStartBar: 12,
      dropEndBar: 20,
      buildStartBar: 10,
      // D 大调纯净主三和弦泛音 (D5, F#5, A5, D6) — 无论切在哪一小节都绝对和谐悦耳
      hitFreqs: [587.33, 739.99, 880.00, 1174.66]
    },
    ode: {
      id: 'ode',
      name: '欢乐超频',
      url: 'assets/audio/saber-ode-124.mp3',
      bpm: 124,
      bars: 22,
      dropStartBar: 14,
      dropEndBar: 22,
      buildStartBar: 12,
      // C 大调纯净主三和弦泛音 (C5, E5, G5, C6)
      hitFreqs: [523.25, 659.25, 783.99, 1046.50]
    }
  };

  var engine = {
    ctx: null,
    master: null,
    musicGain: null,
    sfxGain: null,
    noiseBuf: null,
    buffers: {},
    loadingPromises: {},

    muted: false,
    trackKey: 'canon',
    sourceNode: null,
    playing: false,
    paused: false,
    startCtxTime: 0,
    pauseOffset: 0,
    endedNaturally: false,
    onEnded: null,

    init: function () {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!this.ctx || this.ctx.state === 'closed') {
        var ctx = new Ctx();
        this.ctx = ctx;

        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0.0001 : 0.92;
        this.master.connect(ctx.destination);

        this.musicGain = ctx.createGain();
        this.musicGain.gain.value = 0.85;
        this.musicGain.connect(this.master);

        this.sfxGain = ctx.createGain();
        this.sfxGain.gain.value = 0.95;
        this.sfxGain.connect(this.master);

        var len = ctx.sampleRate;
        this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = this.noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(function () {});
      }
      // iOS WebKit 同步静音脉冲解锁，确保异步 MP3 解码完成后无需二次点击即可出声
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
      this.preloadAll();
      return this.ctx;
    },

    preloadAll: function () {
      var self = this;
      Object.keys(TRACKS).forEach(function (k) {
        self._loadTrack(k);
      });
    },

    _loadTrack: function (key) {
      var self = this;
      if (this.buffers[key]) return Promise.resolve(this.buffers[key]);
      if (this.loadingPromises[key]) return this.loadingPromises[key];
      var tr = TRACKS[key];
      if (!tr) return Promise.reject(new Error('Unknown track'));

      this.loadingPromises[key] = fetch(tr.url)
        .then(function (r) { return r.arrayBuffer(); })
        .then(function (ab) {
          var ctx = self.init();
          return new Promise(function (resolve, reject) {
            ctx.decodeAudioData(ab, function (decoded) {
              self.buffers[key] = decoded;
              resolve(decoded);
            }, reject);
          });
        })
        .catch(function (err) {
          delete self.loadingPromises[key];
          console.warn('SABER_TRACK_LOAD_ERR', key, err);
          return null;
        });
      return this.loadingPromises[key];
    },

    getTrack: function () {
      return TRACKS[this.trackKey] || TRACKS.canon;
    },

    getDuration: function () {
      var buf = this.buffers[this.trackKey];
      if (buf) return buf.duration;
      var tr = this.getTrack();
      return tr.bars * 4 * (60 / tr.bpm);
    },

    /** 返回当前曲目的精确硬件播放秒数 */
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

      // 从第 1.5 小节（第 6 拍）开始出块，留足开场准备；最后 1 小节收尾不出块
      for (var b = 6; b < totalBeats - 4; b += 0.5) {
        var bar = Math.floor(b / 4);
        var inBar = b - bar * 4; // 0, 0.5, 1.0, ..., 3.5
        var isHalf = Math.abs(inBar - Math.round(inBar)) > 0.1;
        var isBuild = bar >= tr.buildStartBar && bar < tr.dropStartBar;
        var isDrop = bar >= tr.dropStartBar && bar < tr.dropEndBar;

        if (difficulty === 'casual') {
          if (isHalf) continue; // 畅爽模式不出八分切分音
          if (isBuild && inBar !== 0 && inBar !== 2) continue;
          if (!isDrop && (inBar !== 0 && inBar !== 2)) continue; // 主歌每 2 拍 1 颗，高潮每 1 拍 1 颗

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
          // 大师模式：主歌每 1 拍 1 颗，高潮加入第 1.5 / 3.5 拍动感切分连斩！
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
      var self = this;
      this.init();
      if (trackKey && TRACKS[trackKey]) this.trackKey = trackKey;
      this.stopSong();
      this.endedNaturally = false;

      var token = (this._playToken = (this._playToken || 0) + 1);
      this._loadTrack(this.trackKey).then(function (buf) {
        if (token !== self._playToken || !buf) return;
        self.pauseOffset = 0;
        self.playing = true;
        self.paused = false;
        self._startBufferFrom(0);
        if (onReadyStart) onReadyStart();
      });
    },

    _startBufferFrom: function (offsetSec) {
      var self = this;
      var buf = this.buffers[this.trackKey];
      if (!buf || !this.ctx) return;
      this._killSource();

      var src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.musicGain);
      this.sourceNode = src;
      this.pauseOffset = offsetSec;
      this.startCtxTime = this.ctx.currentTime;

      src.onended = function () {
        if (self.sourceNode !== src) return;
        self.sourceNode = null;
        if (self.playing && !self.paused) {
          self.playing = false;
          self.endedNaturally = true;
          if (self.onEnded) self.onEnded();
        }
      };
      src.start(0, Math.min(offsetSec, Math.max(0, buf.duration - 0.05)));
    },

    _killSource: function () {
      if (this.sourceNode) {
        var s = this.sourceNode;
        this.sourceNode = null;
        s.onended = null;
        try { s.stop(); } catch (e) {}
        try { s.disconnect(); } catch (e) {}
      }
    },

    setPaused: function (wantPause) {
      if (!this.playing || !this.ctx) return;
      if (wantPause && !this.paused) {
        this.pauseOffset = this.getSongTime();
        this.paused = true;
        this._killSource();
      } else if (!wantPause && this.paused) {
        this.paused = false;
        this._startBufferFrom(this.pauseOffset);
      }
    },

    stopSong: function () {
      this._playToken = (this._playToken || 0) + 1;
      this.playing = false;
      this.paused = false;
      this.pauseOffset = 0;
      this._killSource();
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
      src.connect(flt); flt.connect(g); g.connect(this.sfxGain);
      src.start(now); src.stop(now + 0.16);
    },

    /** 清脆 Beat Saber 斩击瞬态（激光切裂 + 低频重击 + 纯净主三和弦玻璃余音） */
    playSliceHit: function (combo, isPerfect) {
      var ctx = this.init();
      if (!ctx) return;
      var now = ctx.currentTime;
      var freqs = this.getTrack().hitFreqs;
      var freq = freqs[combo % freqs.length];

      // 1. 高频清脆能量方块碎裂声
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
        nSrc.connect(bp); bp.connect(ng); ng.connect(this.sfxGain);
        nSrc.start(now); nSrc.stop(now + 0.07);
      }

      // 2. 低频打击感 Thump
      var sub = ctx.createOscillator();
      var sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(210, now);
      sub.frequency.exponentialRampToValueAtTime(55, now + 0.05);
      sg.gain.setValueAtTime(0.28, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      sub.connect(sg); sg.connect(this.sfxGain);
      sub.start(now); sub.stop(now + 0.07);

      // 3. 极短促清透的同调谐波晶音（不抢背景音乐旋律，只增亮打击爽感）
      var bell = ctx.createOscillator();
      var bg = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2, now);
      bg.gain.setValueAtTime(isPerfect ? 0.14 : 0.08, now);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      bell.connect(bg); bg.connect(this.sfxGain);
      bell.start(now); bell.stop(now + 0.17);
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
      o.connect(g); g.connect(this.sfxGain);
      o.start(now); o.stop(now + 0.14);
    }
  };

  // 页面一打开即后台静默预拉取音频流
  if (typeof window !== 'undefined') {
    window.SABER_AUDIO = engine;
  }
})();
