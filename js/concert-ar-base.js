/**
 * 《生命之歌 · AI 交互音乐会》第二章「拨动时光的琴弦」
 * 共享 AR 底座：相机启动、防手抖丢码缓冲、多音色五声音阶合成器、现场舞台麦克风声学共振
 */
(function () {
  'use strict';

  var SCALE = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66]; // C5 D5 E5 G5 A5 C6 D6
  var NOTE_NAMES = ['Do', 'Re', 'Mi', 'Sol', 'La', 'Do+', 'Re+'];

  /* =========================================================================
   * 1. 多音色 Web Audio 合成器（竖琴 / 水晶八音盒 / 魔法风铃）
   * ========================================================================= */
  var audio = {
    ctx: null,
    master: null,
    timbre: 'harp', // 'harp' | 'musicbox' | 'chime'

    ensureContext: function () {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.72;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(function () {});
      }
      return this.ctx;
    },

    setTimbre: function (name) {
      if (name === 'harp' || name === 'musicbox' || name === 'chime') {
        this.timbre = name;
      }
    },

    playNote: function (index, velocity, timbreOverride) {
      var ctx = this.ensureContext();
      if (!ctx || !this.master) return;
      var i = Math.max(0, Math.min(SCALE.length - 1, index | 0));
      var freq = SCALE[i];
      var vel = Math.max(0.15, Math.min(1.0, velocity == null ? 0.85 : velocity));
      var mode = timbreOverride || this.timbre;
      var now = ctx.currentTime;

      if (mode === 'musicbox') {
        // 水晶八音盒：清透基频 + 晶莹泛音
        this._tone(ctx, freq * 2, 'sine', 0.003, 0.75, 0.24 * vel, now);
        this._tone(ctx, freq * 4, 'sine', 0.002, 0.35, 0.09 * vel, now);
        this._tone(ctx, freq * 5.5, 'triangle', 0.001, 0.14, 0.04 * vel, now);
      } else if (mode === 'chime') {
        // 魔法风铃：双音微失谐 + 飘逸余韵
        this._tone(ctx, freq * 2, 'sine', 0.006, 1.45, 0.17 * vel, now);
        this._tone(ctx, freq * 2.008, 'sine', 0.008, 1.35, 0.14 * vel, now);
        this._tone(ctx, freq * 3.01, 'triangle', 0.004, 0.65, 0.05 * vel, now);
      } else {
        // 星光竖琴：温暖拨弦 + 柔和滤波收尾
        var osc1 = ctx.createOscillator();
        var osc2 = ctx.createOscillator();
        var filter = ctx.createBiquadFilter();
        var gain = ctx.createGain();
        osc1.type = 'triangle';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 2, now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(4800, freq * 6), now);
        filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.4), now + 0.9);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.28 * vel, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 1.3);
        osc2.stop(now + 1.3);
      }
    },

    _tone: function (ctx, freq, type, attack, decay, amp, now) {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + decay + 0.05);
    },

    playCelebration: function (timbreOverride) {
      var self = this;
      [0, 2, 3, 5, 6].forEach(function (idx, k) {
        setTimeout(function () {
          self.playNote(idx, 0.72, timbreOverride);
        }, k * 65);
      });
    },

    SCALE: SCALE,
    NOTE_NAMES: NOTE_NAMES
  };

  /* =========================================================================
   * 2. 舞台麦克风声学共振（与音频共用同一个 AudioContext，兼容 iOS Safari）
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
        console.warn('CONCERT_MIC_ATTACH_FAIL', e);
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
      var targetEnergy = Math.min(1, rms * 5.2);
      this.smoothEnergy += (targetEnergy - this.smoothEnergy) * 0.25;

      var now = performance.now();
      var base = Math.max(this.baseline, 0.015);
      // 舞台强音/鼓点/欢呼检测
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
   * 3. 共享 AR 生命周期控制器（相机、防抖丢码缓冲、射线投影同步、Toast）
   * ========================================================================= */
  var ar = {
    sceneEl: null,
    markerEl: null,
    stageRoot: null,
    markerVisible: false,
    rawMarkerVisible: false,
    lostTimer: null,
    cameraReady: false,
    pendingStart: false,
    lastProj: { a: NaN, b: NaN },
    listeners: { found: [], lost: [] },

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
      this._toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
    },

    syncProjectionInverse: function (camera) {
      if (!camera || !camera.projectionMatrixInverse) return;
      var m = camera.projectionMatrix.elements;
      if (m[0] === this.lastProj.a && m[5] === this.lastProj.b) return;
      this.lastProj.a = m[0];
      this.lastProj.b = m[5];
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },

    init: function () {
      var self = this;
      this.sceneEl = document.querySelector('a-scene');
      this.markerEl = document.getElementById('ar-marker');
      this.stageRoot = document.getElementById('stage-root');

      if (navigator.audioSession) {
        try { navigator.audioSession.type = 'play-and-record'; } catch (e) {}
      }

      this._limitPixelRatio();
      this._bindMarkerEvents();
      this._bindCamera();
      this._bindStartOverlay();
    },

    _limitPixelRatio: function () {
      var renderer = this.sceneEl && this.sceneEl.renderer;
      if (!renderer) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    },

    _bindMarkerEvents: function () {
      var self = this;
      var onFound = function () {
        self.rawMarkerVisible = true;
        if (self.lostTimer) {
          clearTimeout(self.lostTimer);
          self.lostTimer = null;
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
        // 650ms 缓冲：小朋友手稍微一抖不会立刻消失闪烁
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
      if (hint) hint.classList.toggle('hidden', this.markerVisible);
      if (status) {
        status.textContent = this.markerVisible ? '✨ 已连接舞台 · 互动中' : '对准大屏音符识别码';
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
        if (!self.cameraReady) {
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
        this._showError('当前浏览器不支持摄像头，请使用系统自带浏览器或 Safari 打开。');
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
      }).catch(function (err) {
        self._showError('摄像头权限未开启（' + (err && err.name || 'Error') + '），请在浏览器设置中允许摄像头后点此刷新。');
      });
    },

    _showError: function (msg) {
      this._closeOverlay();
      var el = document.getElementById('ar-error');
      if (el) {
        el.textContent = msg;
        el.onclick = function () { location.reload(); };
      }
    },

    _bindStartOverlay: function () {
      var self = this;
      var btn = document.getElementById('start-ar-btn');
      if (!btn) return;
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        audio.ensureContext();
        audio.playNote(0, 0.35); // 轻柔解锁反馈音
        btn.disabled = true;
        btn.textContent = '正在开启 AR 镜头…';
        self.pendingStart = true;

        // 请求 iOS 陀螺仪权限（给风铃/晃动玩法用，非阻塞）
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
        }, 6500);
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
