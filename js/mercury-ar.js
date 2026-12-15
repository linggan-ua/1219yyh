/**
 * 液态声塑 · MERCURY — 轻量独立 AR 底座（纯摄像头，零麦克风请求）
 * - 默认 AR.js 识别码锚定（含 650ms 防抖缓冲）
 * - 右上角可一键切入「预览」模式近距离把玩，扫到真码时自动无缝切回 AR 盯码
 */
(function () {
  'use strict';

  var ar = {
    sceneEl: null,
    markerEl: null,
    stageRoot: null,
    previewAnchor: null,
    previewMode: false,
    markerVisible: false,
    rawVisible: false,
    lostTimer: null,
    cameraReady: false,
    pendingStart: false,

    isActive: function () {
      return this.previewMode || this.markerVisible;
    },

    init: function () {
      var self = this;
      this.sceneEl = document.querySelector('a-scene');
      this.markerEl = document.getElementById('ar-marker');
      this.stageRoot = document.getElementById('stage-root');

      // iOS 显式声明 playback 走外放扬声器，音质不被录音通道压缩
      if (navigator.audioSession) {
        try { navigator.audioSession.type = 'playback'; } catch (e) {}
      }

      if (this.sceneEl && this.sceneEl.renderer) {
        this.sceneEl.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      }

      this._bindMarker();
      this._bindCamera();
      this._bindStart();
      this._bindHudButtons();

      if (/(?:^|[?&])preview=1(?:&|$)/.test(location.search)) {
        setTimeout(function () { self.setPreviewMode(true); }, 200);
      }
    },

    setPreviewMode: function (on) {
      var THREE = window.AFRAME && window.AFRAME.THREE;
      if (!THREE || !this.stageRoot || !this.sceneEl) return;
      this.previewMode = !!on;

      var camEl = this.sceneEl.querySelector('[camera]');
      if (!this.previewAnchor && camEl) {
        this.previewAnchor = new THREE.Group();
        this.previewAnchor.position.set(0, 0, -3.55);
        camEl.object3D.add(this.previewAnchor);
      }

      var obj = this.stageRoot.object3D;
      if (this.previewMode && this.previewAnchor) {
        this._saved = { pos: obj.position.clone(), rot: obj.rotation.clone(), scale: obj.scale.clone() };
        this.previewAnchor.add(obj);
        obj.position.set(0, 0, 0);
        obj.rotation.set(0, 0, 0);
        obj.scale.setScalar(1.0);
        obj.visible = true;
        if (!this.cameraReady) document.body.classList.add('preview-backdrop');
      } else if (this.markerEl) {
        document.body.classList.remove('preview-backdrop');
        this.markerEl.object3D.add(obj);
        if (this._saved) {
          obj.position.copy(this._saved.pos);
          obj.rotation.copy(this._saved.rot);
          obj.scale.copy(this._saved.scale);
        }
      }

      var btn = document.getElementById('btn-preview');
      if (btn) {
        btn.classList.toggle('on', this.previewMode);
        btn.textContent = this.previewMode ? 'AR 盯码' : '预览';
      }
      this._syncHud();
    },

    _bindHudButtons: function () {
      var self = this;
      var btnPrev = document.getElementById('btn-preview');
      if (btnPrev) {
        btnPrev.addEventListener('click', function () {
          window.MERCURY_AUDIO.init();
          self.setPreviewMode(!self.previewMode);
        });
      }
      var retLink = document.getElementById('reticle-preview');
      if (retLink) {
        retLink.addEventListener('click', function () {
          window.MERCURY_AUDIO.init();
          self.setPreviewMode(true);
        });
      }
      var btnMute = document.getElementById('btn-mute');
      if (btnMute) {
        btnMute.addEventListener('click', function () {
          var next = !window.MERCURY_AUDIO.muted;
          window.MERCURY_AUDIO.setMuted(next);
          btnMute.classList.toggle('on', next);
          btnMute.textContent = next ? '已静音' : '声音';
        });
      }
      var startPreview = document.getElementById('start-preview-btn');
      if (startPreview) {
        startPreview.addEventListener('click', function () {
          window.MERCURY_AUDIO.init();
          window.MERCURY_AUDIO.playBloomChord(0.5);
          var ov = document.getElementById('start-overlay');
          if (ov) ov.classList.add('hidden');
          self.setPreviewMode(true);
        });
      }
    },

    _bindMarker: function () {
      var self = this;
      var onFound = function () {
        self.rawVisible = true;
        if (self.lostTimer) { clearTimeout(self.lostTimer); self.lostTimer = null; }
        if (self.previewMode) self.setPreviewMode(false);
        if (!self.markerVisible) {
          self.markerVisible = true;
          self._syncHud();
        }
      };
      var onLost = function () {
        self.rawVisible = false;
        if (self.lostTimer) clearTimeout(self.lostTimer);
        self.lostTimer = setTimeout(function () {
          self.lostTimer = null;
          if (!self.rawVisible && self.markerVisible) {
            self.markerVisible = false;
            self._syncHud();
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

    _syncHud: function () {
      var active = this.isActive();
      var ret = document.getElementById('scan-reticle');
      if (ret) ret.classList.toggle('hidden', active);
      var dot = document.getElementById('status-dot');
      if (dot) dot.classList.toggle('active', active);
      var txt = document.getElementById('status-text');
      if (txt) {
        if (this.previewMode) txt.textContent = '预览模式';
        else txt.textContent = this.markerVisible ? '已锚定舞台' : '对准识别码';
      }
    },

    _findVideo: function () {
      var v = document.querySelector('#arjs-video');
      if (v) return v;
      var arjs = this.sceneEl && this.sceneEl.systems && this.sceneEl.systems.arjs;
      return (arjs && arjs._arSession && arjs._arSession.arSource && arjs._arSession.arSource.domElement) || null;
    },

    _isLive: function (v) {
      return !!(v && v.tagName === 'VIDEO' && v.srcObject && v.readyState >= 2);
    },

    _forceSize: function () {
      var r = this.sceneEl && this.sceneEl.renderer;
      if (!r) return;
      var c = r.domElement;
      var rect = c.getBoundingClientRect ? c.getBoundingClientRect() : null;
      var w = Math.max(1, (rect && rect.width) || window.innerWidth || 0);
      var h = Math.max(1, (rect && rect.height) || window.innerHeight || 0);
      var dpr = r.getPixelRatio ? r.getPixelRatio() : 1;
      if (c.width !== Math.floor(w * dpr) || c.height !== Math.floor(h * dpr)) {
        r.setSize(w, h, false);
      }
    },

    _bindCamera: function () {
      var self = this;
      window.addEventListener('arjs-video-loaded', function (ev) {
        var v = (ev.detail && ev.detail.component) || self._findVideo();
        if (!v || v.tagName !== 'VIDEO') return;
        v.setAttribute('playsinline', '');
        v.setAttribute('webkit-playsinline', '');
        v.setAttribute('muted', '');
        v.muted = true;
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
        if (self._isLive(v)) self._onLive();
        else v.addEventListener('loadeddata', function () { self._onLive(); }, { once: true });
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
          window.MERCURY_AUDIO.init();
          self._openCamera();
        });
      }

      setTimeout(function () { self._forceSize(); }, 300);
      setTimeout(function () { self._forceSize(); }, 1400);
      window.addEventListener('resize', function () { self._forceSize(); });
    },

    _onLive: function () {
      if (this.cameraReady) return;
      this.cameraReady = true;
      document.body.classList.remove('preview-backdrop');
      this._closeOverlay();
      var gate = document.getElementById('tap-gate');
      if (gate) gate.classList.remove('show');
      this._syncHud();
    },

    _closeOverlay: function () {
      if (!this.pendingStart) return;
      this.pendingStart = false;
      var ov = document.getElementById('start-overlay');
      if (ov) ov.classList.add('hidden');
    },

    _openCamera: function () {
      var self = this;
      var gate = document.getElementById('tap-gate');
      if (gate) gate.classList.remove('show');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this._closeOverlay();
        this.setPreviewMode(true);
        return;
      }
      navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      }).then(function (stream) {
        var v = self._findVideo();
        if (!v) { self._onLive(); return; }
        if (!v.parentNode) {
          v.style.cssText = 'position:fixed;top:0;left:0;z-index:0;';
          v.id = 'arjs-video';
          document.body.appendChild(v);
          var arjs = self.sceneEl && self.sceneEl.systems && self.sceneEl.systems.arjs;
          if (arjs && arjs._arSession && arjs._arSession.arSource) arjs._arSession.arSource.ready = true;
          window.dispatchEvent(new CustomEvent('arjs-video-loaded', { detail: { component: v } }));
        }
        v.srcObject = stream;
        v.muted = true;
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
        if (self._isLive(v)) self._onLive();
        else {
          v.addEventListener('loadeddata', function () { self._onLive(); }, { once: true });
          setTimeout(function () { self._onLive(); }, 800);
        }
      }).catch(function () {
        self._closeOverlay();
        self.setPreviewMode(true);
      });
    },

    _bindStart: function () {
      var self = this;
      var btn = document.getElementById('start-ar-btn');
      if (!btn) return;
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        window.MERCURY_AUDIO.init();
        window.MERCURY_AUDIO.playBloomChord(0.45);
        btn.disabled = true;
        btn.textContent = '正在启动镜头';
        self.pendingStart = true;

        var v = self._findVideo();
        if (v && self._isLive(v)) {
          self._closeOverlay();
          self._onLive();
        } else if (v && v.srcObject) {
          v.play().catch(function () {});
          self._closeOverlay();
          self._onLive();
        } else {
          self._openCamera();
        }

        setTimeout(function () {
          if (self.pendingStart) {
            self._closeOverlay();
            self._syncHud();
          }
        }, 5000);
      });
    }
  };

  window.MERCURY_AR = ar;

  (function boot() {
    var scene = document.querySelector('a-scene');
    if (!scene) {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
      return;
    }
    if (scene.hasLoaded) ar.init();
    else scene.addEventListener('loaded', function () { ar.init(); }, { once: true });
  })();
})();
