/**
 * 《生命之歌 · AI 交互音乐会》第二章「拨动时光的琴弦」
 * 旗舰版共享底座 (CONCERT_AUDIO / CONCERT_MIC / CONCERT_AR)
 * - 音乐厅级立体声卷积混响 (ConvolverNode) + 8 种精致合成音色 + 优美旋律步进器
 * - 现场舞台麦克风能量与鼓点瞬态检测
 * - AR 盯码（含 650ms 防手抖缓冲） + 一键「桌面免码预览」无缝切换（方便随时近距离赏玩测试）
 */
(function () {
  'use strict';

  // C 大调 / 五声扩展优美音列：C4 ~ E6
  var FREQS = {
    C3: 130.81, G3: 196.00, A3: 220.00, F3: 174.61,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
    C6: 1046.50, D6: 1174.66, E6: 1318.51, G6: 1567.98
  };
  var SCALE = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51];

  // 动听治愈系旋律序列（每次点击推进一个音，观众随手点就是在弹奏完整动人乐句！）
  var MELODY_PHRASE = [
    'E5', 'G5', 'A5', 'C6', 'D6', 'C6', 'A5', 'G5',
    'E5', 'G5', 'A5', 'G5', 'E5', 'D5', 'C5', 'D5',
    'E5', 'G5', 'C6', 'E6', 'D6', 'C6', 'A5', 'C6',
    'G5', 'A5', 'G5', 'E5', 'D5', 'E5', 'C5', 'G5'
  ];

  /* =========================================================================
   * 1. 音乐厅级 Web Audio 合成引擎
   * ========================================================================= */
  var audio = {
    ctx: null,
    master: null,
    dryBus: null,
    wetBus: null,
    convolver: null,
    timbre: 'celesta',
    melodyCursor: 0,
    riserNodes: null,

    ensureContext: function () {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!this.ctx || this.ctx.state === 'closed') {
        var ctx = new Ctx();
        this.ctx = ctx;

        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.ratio.value = 4;
        comp.connect(ctx.destination);

        this.master = ctx.createGain();
        this.master.gain.value = 0.85;
        this.master.connect(comp);

        this.dryBus = ctx.createGain();
        this.dryBus.gain.value = 0.78;
        this.dryBus.connect(this.master);

        this.wetBus = ctx.createGain();
        this.wetBus.gain.value = 0.42;
        this.convolver = ctx.createConvolver();
        this.convolver.buffer = this._buildHallImpulse(ctx, 2.1, 2.8);
        this.wetBus.connect(this.convolver);
        this.convolver.connect(this.master);
      }
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(function () {});
      }
      return this.ctx;
    },

    _buildHallImpulse: function (ctx, seconds, decay) {
      var rate = ctx.sampleRate;
      var len = Math.floor(rate * seconds);
      var buf = ctx.createBuffer(2, len, rate);
      for (var ch = 0; ch < 2; ch++) {
        var data = buf.getChannelData(ch);
        var lp = 0;
        for (var i = 0; i < len; i++) {
          var t = i / len;
          var env = Math.pow(1 - t, decay);
          var white = Math.random() * 2 - 1;
          lp += 0.28 * (white - lp); // 温暖音乐厅高频阻尼
          data[i] = lp * env * 0.55;
        }
      }
      return buf;
    },

    _connectOut: function (node, wetMul) {
      node.connect(this.dryBus);
      if (wetMul === 0) return;
      node.connect(this.wetBus);
    },

    setTimbre: function (name) {
      this.timbre = name;
    },

    /** 按旋律序列自动推进播放下一个音（随手点也是优美乐曲） */
    playMelodyStep: function (timbreOverride, velocity) {
      var noteName = MELODY_PHRASE[this.melodyCursor % MELODY_PHRASE.length];
      this.melodyCursor++;
      this.playFreq(FREQS[noteName] || 659.25, velocity == null ? 0.85 : velocity, timbreOverride || this.timbre);
      return noteName;
    },

    playNote: function (index, velocity, timbreOverride) {
      var i = Math.max(0, Math.min(SCALE.length - 1, index | 0));
      this.playFreq(SCALE[i], velocity == null ? 0.85 : velocity, timbreOverride || this.timbre);
    },

    playName: function (name, velocity, timbreOverride) {
      if (FREQS[name]) this.playFreq(FREQS[name], velocity == null ? 0.85 : velocity, timbreOverride || this.timbre);
    },

    playFreq: function (freq, vel, mode) {
      var ctx = this.ensureContext();
      if (!ctx) return;
      var v = Math.max(0.1, Math.min(1.0, vel == null ? 0.85 : vel));
      var m = mode || this.timbre;
      var now = ctx.currentTime;

      if (m === 'marimba' || m === 'mole') {
        // Q弹木琴/卡林巴：清脆敲击瞬态 + 圆润木质共鸣体
        this._partial(ctx, freq, 'sine', 0.002, 0.55, 0.34 * v, now);
        this._partial(ctx, freq * 4, 'sine', 0.001, 0.075, 0.14 * v, now);
        this._partial(ctx, freq * 2, 'triangle', 0.002, 0.22, 0.08 * v, now);
      } else if (m === 'flute') {
        // 灵动长笛：柔和起音 + 自然颤音
        var osc = ctx.createOscillator();
        var lfo = ctx.createOscillator();
        var lfoG = ctx.createGain();
        var flt = ctx.createBiquadFilter();
        var g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        lfo.frequency.value = 5.5;
        lfoG.gain.value = freq * 0.011;
        lfo.connect(lfoG);
        lfoG.connect(osc.frequency);
        flt.type = 'lowpass';
        flt.frequency.value = freq * 3.2;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.22 * v, now + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
        osc.connect(flt); flt.connect(g);
        this._connectOut(g, 1);
        osc.start(now); lfo.start(now);
        osc.stop(now + 0.75); lfo.stop(now + 0.75);
      } else if (m === 'cello') {
        // 温暖大提琴：醇厚低频弦乐包络
        var co1 = ctx.createOscillator();
        var co2 = ctx.createOscillator();
        var cf = ctx.createBiquadFilter();
        var cg = ctx.createGain();
        co1.type = 'sawtooth';
        co2.type = 'triangle';
        co1.frequency.setValueAtTime(freq, now);
        co2.frequency.setValueAtTime(freq * 1.003, now);
        cf.type = 'lowpass';
        cf.frequency.setValueAtTime(freq * 4.2, now);
        cf.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 1.8), now + 0.85);
        cg.gain.setValueAtTime(0.0001, now);
        cg.gain.linearRampToValueAtTime(0.20 * v, now + 0.07);
        cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
        co1.connect(cf); co2.connect(cf); cf.connect(cg);
        this._connectOut(cg, 1);
        co1.start(now); co2.start(now);
        co1.stop(now + 1.0); co2.stop(now + 1.0);
      } else if (m === 'brass') {
        // 皇家金色小号
        var bo = ctx.createOscillator();
        var bf = ctx.createBiquadFilter();
        var bg = ctx.createGain();
        bo.type = 'sawtooth';
        bo.frequency.setValueAtTime(freq * 0.98, now);
        bo.frequency.exponentialRampToValueAtTime(freq, now + 0.03);
        bf.type = 'lowpass';
        bf.frequency.setValueAtTime(freq * 1.5, now);
        bf.frequency.exponentialRampToValueAtTime(freq * 6.5, now + 0.05);
        bf.frequency.exponentialRampToValueAtTime(freq * 2.4, now + 0.55);
        bg.gain.setValueAtTime(0.0001, now);
        bg.gain.linearRampToValueAtTime(0.22 * v, now + 0.025);
        bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
        bo.connect(bf); bf.connect(bg);
        this._connectOut(bg, 1);
        bo.start(now); bo.stop(now + 0.65);
      } else if (m === 'harp') {
        // 星光竖琴
        var ho1 = ctx.createOscillator();
        var ho2 = ctx.createOscillator();
        var hf = ctx.createBiquadFilter();
        var hg = ctx.createGain();
        ho1.type = 'triangle';
        ho2.type = 'sine';
        ho1.frequency.setValueAtTime(freq, now);
        ho2.frequency.setValueAtTime(freq * 2.002, now);
        hf.type = 'lowpass';
        hf.frequency.setValueAtTime(Math.min(6200, freq * 7), now);
        hf.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 1.3), now + 1.15);
        hg.gain.setValueAtTime(0.0001, now);
        hg.gain.linearRampToValueAtTime(0.28 * v, now + 0.007);
        hg.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
        ho1.connect(hf); ho2.connect(hf); hf.connect(hg);
        this._connectOut(hg, 1);
        ho1.start(now); ho2.start(now);
        ho1.stop(now + 1.4); ho2.stop(now + 1.4);
      } else {
        // 默认 celesta / musicbox 钢片琴水晶八音盒
        this._partial(ctx, freq, 'sine', 0.003, 1.15, 0.25 * v, now);
        this._partial(ctx, freq * 2, 'sine', 0.002, 0.72, 0.12 * v, now);
        this._partial(ctx, freq * 5.4, 'sine', 0.001, 0.16, 0.055 * v, now);
      }
    },

    _partial: function (ctx, freq, type, attack, decay, amp, now) {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(g);
      this._connectOut(g, 1);
      osc.start(now);
      osc.stop(now + decay + 0.04);
    },

    /** 精致鼓组合成（kick / snare / cymbal / tom）——给 #11 小熊鼓手 & #13 定音鼓机器人用 */
    playDrum: function (kind, vel) {
      var ctx = this.ensureContext();
      if (!ctx) return;
      var v = vel == null ? 0.9 : vel;
      var now = ctx.currentTime;

      if (kind === 'kick' || kind === 'timpani') {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        var startF = kind === 'timpani' ? 165 : 150;
        var endF = kind === 'timpani' ? 82 : 44;
        var dur = kind === 'timpani' ? 0.55 : 0.32;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(startF, now);
        osc.frequency.exponentialRampToValueAtTime(endF, now + (kind === 'timpani' ? 0.12 : 0.08));
        g.gain.setValueAtTime(0.45 * v, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(g);
        this._connectOut(g, kind === 'timpani' ? 1 : 0);
        osc.start(now); osc.stop(now + dur + 0.02);
      } else if (kind === 'snare') {
        this._noiseBurst(ctx, now, 0.18, 1200, 'highpass', 0.24 * v);
        this._partial(ctx, 195, 'triangle', 0.001, 0.11, 0.22 * v, now);
      } else if (kind === 'cymbal') {
        this._noiseBurst(ctx, now, 0.75, 5200, 'highpass', 0.22 * v);
      } else {
        // 欢快嗵鼓 tom
        var tosc = ctx.createOscillator();
        var tg = ctx.createGain();
        tosc.type = 'sine';
        tosc.frequency.setValueAtTime(240, now);
        tosc.frequency.exponentialRampToValueAtTime(110, now + 0.14);
        tg.gain.setValueAtTime(0.34 * v, now);
        tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
        tosc.connect(tg);
        this._connectOut(tg, 1);
        tosc.start(now); tosc.stop(now + 0.28);
      }
    },

    _noiseBurst: function (ctx, now, dur, cutoff, filterType, amp) {
      var len = Math.floor(ctx.sampleRate * dur);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.value = cutoff;
      var g = ctx.createGain();
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(flt); flt.connect(g);
      this._connectOut(g, 1);
      src.start(now);
    },

    /** #9 黑洞引力蓄力爬升音效 */
    startGravityCharge: function () {
      var ctx = this.ensureContext();
      if (!ctx || this.riserNodes) return;
      var now = ctx.currentTime;
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      var flt = ctx.createBiquadFilter();
      var g = ctx.createGain();
      o1.type = 'sawtooth';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(65, now);
      o2.frequency.setValueAtTime(130, now);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(180, now);
      flt.Q.value = 5;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.15);
      o1.connect(flt); o2.connect(flt); flt.connect(g);
      this._connectOut(g, 1);
      o1.start(now); o2.start(now);
      this.riserNodes = { o1: o1, o2: o2, flt: flt, g: g };
    },

    updateGravityCharge: function (charge01) {
      if (!this.riserNodes || !this.ctx) return;
      var c = Math.max(0, Math.min(1, charge01));
      var now = this.ctx.currentTime;
      this.riserNodes.o1.frequency.setTargetAtTime(65 + c * 360, now, 0.04);
      this.riserNodes.o2.frequency.setTargetAtTime(130 + c * 720, now, 0.04);
      this.riserNodes.flt.frequency.setTargetAtTime(200 + c * 3200, now, 0.04);
      this.riserNodes.g.gain.setTargetAtTime(0.08 + c * 0.18, now, 0.04);
    },

    stopGravityCharge: function (explode) {
      if (this.riserNodes && this.ctx) {
        var n = this.riserNodes;
        this.riserNodes = null;
        var now = this.ctx.currentTime;
        n.g.gain.setTargetAtTime(0.0001, now, 0.03);
        n.o1.stop(now + 0.15);
        n.o2.stop(now + 0.15);
      }
      if (explode) this.playSupernovaChord();
    },

    /** 超新星 / 终极大爆发史诗大调九和弦 (Cmaj9) */
    playSupernovaChord: function () {
      var ctx = this.ensureContext();
      if (!ctx) return;
      this.playDrum('kick', 1.0);
      this.playDrum('cymbal', 0.85);
      var chord = [130.81, 261.63, 329.63, 392.00, 493.88, 587.33, 783.99, 1046.50];
      var self = this;
      chord.forEach(function (f, i) {
        setTimeout(function () {
          self.playFreq(f, 0.72, i < 3 ? 'cello' : (i < 6 ? 'harp' : 'celesta'));
        }, i * 32);
      });
    },

    playCelebration: function (timbreOverride) {
      var self = this;
      [523.25, 659.25, 783.99, 1046.50, 1174.66, 1318.51].forEach(function (f, k) {
        setTimeout(function () {
          self.playFreq(f, 0.78, timbreOverride || 'celesta');
        }, k * 58);
      });
    },

    FREQS: FREQS,
    SCALE: SCALE
  };

  /* =========================================================================
   * 2. 舞台麦克风声学共振引擎
   * ========================================================================= */
  var mic = {
    enabled: false,
    stream: null,
    source: null,
    analyser: null,
    samples: null,
    timer: null,
    level: 0,
    smoothEnergy: 0,
    baseline: 0.015,
    lastBeatAt: 0,
    beatListeners: [],

    onBeat: function (fn) {
      if (typeof fn === 'function') this.beatListeners.push(fn);
    },

    triggerSimulatedBeat: function () {
      this._pulseVignette();
      for (var k = 0; k < this.beatListeners.length; k++) {
        try { this.beatListeners[k](0.45, 0.65); } catch (err) {}
      }
    },

    attachStream: function (stream) {
      var tracks = stream.getAudioTracks ? stream.getAudioTracks() : [];
      if (!tracks.length) return false;
      var ctx = audio.ensureContext();
      if (!ctx) return false;
      try {
        var source = ctx.createMediaStreamSource(stream);
        var analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.25;
        source.connect(analyser);
        this.stream = stream;
        this.source = source;
        this.analyser = analyser;
        this.samples = new Float32Array(analyser.fftSize);
        this.enabled = true;
        this.baseline = 0.015;
        this.lastBeatAt = performance.now() + 500;
        if (this.timer) clearInterval(this.timer);
        var self = this;
        this.timer = setInterval(function () { self._tick(); }, 35);
        this._updateDot(true);
        return true;
      } catch (e) {
        return false;
      }
    },

    startStandalone: function () {
      var self = this;
      if (this.enabled || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      }).catch(function () {
        return navigator.mediaDevices.getUserMedia({ audio: true });
      }).then(function (stream) {
        if (stream) self.attachStream(stream);
      }).catch(function () {
        self._updateDot(false);
      });
    },

    _tick: function () {
      if (!this.enabled || !this.analyser) return;
      var n = this.analyser.fftSize;
      var peak = 0;
      var sum = 0;
      try {
        if (this.analyser.getFloatTimeDomainData) {
          this.analyser.getFloatTimeDomainData(this.samples);
          for (var i = 0; i < n; i++) {
            var v = this.samples[i];
            sum += v * v;
            var av = Math.abs(v);
            if (av > peak) peak = av;
          }
        } else {
          var bytes = new Uint8Array(n);
          this.analyser.getByteTimeDomainData(bytes);
          for (var j = 0; j < n; j++) {
            var bv = bytes[j] / 128 - 1;
            sum += bv * bv;
            var abv = Math.abs(bv);
            if (abv > peak) peak = abv;
          }
        }
      } catch (e) {
        return;
      }
      var rms = Math.sqrt(sum / n);
      var crest = rms > 1e-5 ? peak / rms : 0;
      this.level = peak;
      var targetEnergy = Math.min(1, rms * 5.4);
      this.smoothEnergy += (targetEnergy - this.smoothEnergy) * 0.25;

      var now = performance.now();
      var base = Math.max(this.baseline, 0.015);
      if (peak >= 0.14 && crest >= 1.45 && peak >= base * 1.55 && now - this.lastBeatAt > 360) {
        this.lastBeatAt = now;
        this._pulseVignette();
        for (var k = 0; k < this.beatListeners.length; k++) {
          try { this.beatListeners[k](peak, this.smoothEnergy); } catch (err) {}
        }
      }
      var follow = peak > this.baseline ? 0.018 : 0.10;
      this.baseline += (peak - this.baseline) * follow;

      var dot = document.getElementById('mic-dot');
      if (dot) {
        var s = 1 + Math.min(0.85, this.smoothEnergy * 0.9);
        dot.style.transform = 'scale(' + s.toFixed(2) + ')';
      }
    },

    _pulseVignette: function () {
      var el = document.getElementById('beat-vignette');
      if (!el) return;
      el.classList.add('pulse');
      clearTimeout(this._vigTimer);
      this._vigTimer = setTimeout(function () { el.classList.remove('pulse'); }, 180);
    },

    _updateDot: function (live) {
      var dot = document.getElementById('mic-dot');
      if (dot) dot.classList.toggle('live', !!live);
    }
  };

  /* =========================================================================
   * 3. 共享 AR 控制器（真 AR 盯码 + 一键免码桌面预览无缝切换）
   * ========================================================================= */
  var ar = {
    sceneEl: null,
    markerEl: null,
    stageRoot: null,
    previewAnchor: null,
    previewMode: false,
    markerVisible: false,
    rawMarkerVisible: false,
    lostTimer: null,
    cameraReady: false,
    pendingStart: false,
    lastProj: { a: NaN, b: NaN },
    listeners: { found: [], lost: [] },

    isActive: function () {
      return this.previewMode || this.markerVisible;
    },

    onMarkerChange: function (onFound, onLost) {
      if (onFound) this.listeners.found.push(onFound);
      if (onLost) this.listeners.lost.push(onLost);
    },

    showToast: function (msg) {
      var el = document.getElementById('toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1950);
    },

    syncProjectionInverse: function (camera) {
      if (!camera || !camera.projectionMatrixInverse) return;
      var m = camera.projectionMatrix.elements;
      if (m[0] === this.lastProj.a && m[5] === this.lastProj.b) return;
      this.lastProj.a = m[0];
      this.lastProj.b = m[5];
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },

    /** 切换「免码 3D 预览」与「真实 AR 盯码」——把 stageRoot 的 Three.js 节点在相机前方与 marker 之间无损切换 */
    setPreviewMode: function (on) {
      var THREE = window.AFRAME && window.AFRAME.THREE;
      if (!THREE || !this.stageRoot || !this.sceneEl) return;
      this.previewMode = !!on;

      var camEl = this.sceneEl.querySelector('[camera]');
      if (!this.previewAnchor && camEl) {
        this.previewAnchor = new THREE.Group();
        this.previewAnchor.position.set(0, -0.05, -4.1);
        camEl.object3D.add(this.previewAnchor);
      }

      var obj = this.stageRoot.object3D;
      if (this.previewMode && this.previewAnchor) {
        this._savedTransform = {
          pos: obj.position.clone(),
          rot: obj.rotation.clone(),
          scale: obj.scale.clone()
        };
        this.previewAnchor.add(obj);
        obj.position.set(0, 0, 0);
        obj.rotation.set(0, 0, 0);
        obj.scale.setScalar(1.0);
        obj.visible = true;
        if (!this.cameraReady) document.body.classList.add('preview-backdrop');
      } else if (this.markerEl) {
        document.body.classList.remove('preview-backdrop');
        this.markerEl.object3D.add(obj);
        if (this._savedTransform) {
          obj.position.copy(this._savedTransform.pos);
          obj.rotation.copy(this._savedTransform.rot);
          obj.scale.copy(this._savedTransform.scale);
        }
      }

      var btn = document.getElementById('btn-preview-toggle');
      if (btn) {
        btn.classList.toggle('active', this.previewMode);
        btn.textContent = this.previewMode ? '📷 切回 AR 盯码' : '👁️ 免码预览';
      }
      this._syncHint();
    },

    init: function () {
      var self = this;
      this.sceneEl = document.querySelector('a-scene');
      this.markerEl = document.getElementById('ar-marker');
      this.stageRoot = document.getElementById('stage-root');

      if (navigator.audioSession) {
        try { navigator.audioSession.type = 'play-and-record'; } catch (e) {}
      }

      // 兼容旧代码读取 markerVisible
      Object.defineProperty(this, 'active', {
        get: function () { return self.previewMode || self.markerVisible; }
      });

      this._limitPixelRatio();
      this._bindMarkerEvents();
      this._bindCamera();
      this._bindStartOverlay();
      this._bindPreviewButtons();

      if (/(?:^|[?&])preview=1(?:&|$)/.test(location.search)) {
        setTimeout(function () { self.setPreviewMode(true); }, 250);
      }
    },

    _bindPreviewButtons: function () {
      var self = this;
      var btn = document.getElementById('btn-preview-toggle');
      if (btn) {
        btn.addEventListener('click', function () {
          audio.ensureContext();
          self.setPreviewMode(!self.previewMode);
        });
      }
      var tip = document.getElementById('scan-preview-btn');
      if (tip) {
        tip.addEventListener('click', function () {
          audio.ensureContext();
          self.setPreviewMode(true);
        });
      }
    },

    _limitPixelRatio: function () {
      var renderer = this.sceneEl && this.sceneEl.renderer;
      if (!renderer) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    },

    _bindMarkerEvents: function () {
      var self = this;
      var onFound = function () {
        self.rawMarkerVisible = true;
        if (self.lostTimer) {
          clearTimeout(self.lostTimer);
          self.lostTimer = null;
        }
        if (self.previewMode) {
          // 如果真正扫到了 AR 识别码，自动切回真 AR 盯码！
          self.setPreviewMode(false);
        }
        if (!self.markerVisible) {
          self.markerVisible = true;
          self._syncHint();
          self.listeners.found.forEach(function (fn) { fn(); });
        }
      };
      var onLost = function () {
        self.rawMarkerVisible = false;
        if (self.lostTimer) clearTimeout(self.lostTimer);
        self.lostTimer = setTimeout(function () {
          self.lostTimer = null;
          if (!self.rawMarkerVisible && self.markerVisible) {
            self.markerVisible = false;
            self._syncHint();
            self.listeners.lost.forEach(function (fn) { fn(); });
          }
        }, 650);
      };
      if (this.markerEl) {
        this.markerEl.addEventListener('markerFound', onFound);
        this.markerEl.addEventListener('markerLost', onLost);
      }
      window.addEventListener('markerFound', onFound);
      window.addEventListener('markerLost', onLost);
    },

    _syncHint: function () {
      var hint = document.getElementById('scan-hint');
      var status = document.getElementById('hud-status-text');
      var active = this.previewMode || this.markerVisible;
      if (hint) hint.classList.toggle('hidden', active);
      if (status) {
        if (this.previewMode) status.textContent = '✨ 免码预览中（扫到码自动切回AR）';
        else status.textContent = this.markerVisible ? '✨ 已锁定舞台 · 互动中' : '对准大屏音符识别码';
      }
    },

    _findArVideo: function () {
      var video = document.querySelector('#arjs-video');
      if (video) return video;
      var arjs = this.sceneEl && this.sceneEl.systems && this.sceneEl.systems.arjs;
      var source = arjs && arjs._arSession && arjs._arSession.arSource;
      return (source && source.domElement) || null;
    },

    _isVideoLive: function (video) {
      return !!(video && video.tagName === 'VIDEO' && video.srcObject && video.readyState >= 2);
    },

    _forceCanvasSize: function () {
      var renderer = this.sceneEl && this.sceneEl.renderer;
      if (!renderer) return;
      var canvas = renderer.domElement;
      var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
      var w = Math.max(1, (rect && rect.width) || window.innerWidth || 0);
      var h = Math.max(1, (rect && rect.height) || window.innerHeight || 0);
      var ratio = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
      if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
        renderer.setSize(w, h, false);
      }
    },

    _bindCamera: function () {
      var self = this;
      window.addEventListener('arjs-video-loaded', function (ev) {
        var video = (ev.detail && ev.detail.component) || self._findArVideo();
        if (!video || video.tagName !== 'VIDEO') return;
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
        video.setAttribute('muted', '');
        video.muted = true;
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
        if (self._isVideoLive(video)) self._onCameraLive();
        else video.addEventListener('loadeddata', function () { self._onCameraLive(); }, { once: true });
      });

      window.addEventListener('camera-error', function () {
        if (!self.cameraReady && !self.previewMode) {
          var gate = document.getElementById('tap-gate');
          if (gate) gate.classList.add('show');
        }
      });

      var gate = document.getElementById('tap-gate');
      if (gate) {
        gate.addEventListener('click', function () {
          audio.ensureContext();
          self._openCameraByGesture(true);
        });
      }

      setTimeout(function () { self._forceCanvasSize(); }, 350);
      setTimeout(function () { self._forceCanvasSize(); }, 1500);
      window.addEventListener('resize', function () { self._forceCanvasSize(); });
    },

    _onCameraLive: function () {
      if (this.cameraReady) return;
      this.cameraReady = true;
      document.body.classList.remove('preview-backdrop');
      this._closeOverlay();
      var gate = document.getElementById('tap-gate');
      if (gate) gate.classList.remove('show');
      var err = document.getElementById('ar-error');
      if (err) err.textContent = '';
      this._syncHint();
    },

    _closeOverlay: function () {
      if (!this.pendingStart) return;
      this.pendingStart = false;
      var ov = document.getElementById('start-overlay');
      if (ov) ov.classList.add('hidden');
    },

    _recoverArSource: function (video) {
      video.style.position = 'fixed';
      video.style.top = '0';
      video.style.left = '0';
      video.style.zIndex = '0';
      video.setAttribute('id', 'arjs-video');
      document.body.appendChild(video);
      var arjs = this.sceneEl && this.sceneEl.systems && this.sceneEl.systems.arjs;
      var source = arjs && arjs._arSession && arjs._arSession.arSource;
      if (source) source.ready = true;
      window.dispatchEvent(new CustomEvent('arjs-video-loaded', { detail: { component: video } }));
    },

    _attachStream: function (video, stream) {
      var self = this;
      if (!video.parentNode) this._recoverArSource(video);
      video.srcObject = stream;
      video.muted = true;
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
      if (this._isVideoLive(video)) this._onCameraLive();
      else {
        video.addEventListener('loadeddata', function () { self._onCameraLive(); }, { once: true });
        setTimeout(function () { self._onCameraLive(); }, 800);
      }
    },

    _openCameraByGesture: function (withAudio) {
      var self = this;
      var gate = document.getElementById('tap-gate');
      if (gate) gate.classList.remove('show');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this._closeOverlay();
        this.setPreviewMode(true);
        return;
      }
      var videoCfg = { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } };
      var audioCfg = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

      var req = function (aud) {
        return navigator.mediaDevices.getUserMedia({ video: videoCfg, audio: aud });
      };

      req(withAudio ? audioCfg : false).catch(function () {
        return req(false);
      }).then(function (stream) {
        var aTracks = stream.getAudioTracks ? stream.getAudioTracks() : [];
        var vTracks = stream.getVideoTracks ? stream.getVideoTracks() : [];
        var videoStream = stream;
        if (aTracks.length && vTracks.length && window.MediaStream) {
          mic.attachStream(new MediaStream(aTracks));
          videoStream = new MediaStream(vTracks);
        } else if (aTracks.length) {
          mic.attachStream(stream);
        }
        var videoEl = self._findArVideo();
        if (videoEl) self._attachStream(videoEl, videoStream);
        else self._onCameraLive();
      }).catch(function () {
        // 无摄像头或拒绝摄像头时，优雅自动进入免码 3D 预览模式，绝不黑屏卡死
        self._closeOverlay();
        self.setPreviewMode(true);
        self.showToast('未检测到摄像头权限，已自动开启免码 3D 预览');
      });
    },

    _bindStartOverlay: function () {
      var self = this;
      var btn = document.getElementById('start-ar-btn');
      if (!btn) return;
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        audio.ensureContext();
        audio.playNote(2, 0.35, 'celesta');
        btn.disabled = true;
        btn.textContent = '正在唤醒奇幻舞台…';
        self.pendingStart = true;

        if (window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === 'function') {
          DeviceMotionEvent.requestPermission().catch(function () {});
        }

        var video = self._findArVideo();
        if (video && self._isVideoLive(video)) {
          mic.startStandalone();
          self._closeOverlay();
          self._onCameraLive();
        } else if (video && video.srcObject) {
          mic.startStandalone();
          self._attachStream(video, video.srcObject);
        } else {
          self._openCameraByGesture(true);
        }

        setTimeout(function () {
          if (self.pendingStart) {
            self._closeOverlay();
            self._syncHint();
          }
        }, 5500);
      });
    }
  };

  window.CONCERT_AUDIO = audio;
  window.CONCERT_MIC = mic;
  window.CONCERT_AR = ar;

  (function waitScene() {
    var scene = document.querySelector('a-scene');
    if (!scene) {
      document.addEventListener('DOMContentLoaded', waitScene, { once: true });
      return;
    }
    if (scene.hasLoaded) ar.init();
    else scene.addEventListener('loaded', function () { ar.init(); }, { once: true });
  })();
})();
