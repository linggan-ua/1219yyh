/**
 * AR 光剑切音块 — 严格对齐官方 cubemap.html 的稳定 AR 底座（纯摄像头，零麦克风）
 * - 不篡改 AR.js 的 video/canvas 尺寸与居中偏移，确保 3D 纵深与跑道完全不歪斜
 * - 支持右上角一键「预览」模式，扫到真码自动无缝切回 AR 盯码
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
    started: false,
    lastProj: { a: NaN, b: NaN },

    isActive: function () {
      return this.started && (this.previewMode || this.markerVisible);
    },

    syncProjectionInverse: function (camera) {
      if (!camera || !camera.projectionMatrixInverse) return;
      var m = camera.projectionMatrix.elements;
      if (m[0] === this.lastProj.a && m[5] === this.lastProj.b) return;
      this.lastProj.a = m[0];
      this.lastProj.b = m[5];
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },

    worldToScreen: function (worldVec3) {
      var camera = this.sceneEl && this.sceneEl.camera;
      var canvas = this.sceneEl && this.sceneEl.renderer && this.sceneEl.renderer.domElement;
      if (!camera || !canvas) return { x: 0, y: 0, visible: false };
      this.syncProjectionInverse(camera);
      camera.updateMatrixWorld(true);
      var v = worldVec3.clone().project(camera);
      var rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
        visible: v.z >= -1 && v.z <= 1 && isFinite(v.x) && isFinite(v.y)
      };
    },

    init: function () {
      var self = this;
      this.sceneEl = document.querySelector('a-scene');
      this.markerEl = document.getElementById('ar-marker');
      this.stageRoot = document.getElementById('stage-root');

      if (navigator.audioSession) {
        try { navigator.audioSession.type = 'playback'; } catch (e) {}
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
        this.previewAnchor.position.set(0, -0.05, -2.55);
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
          window.SABER_AUDIO.init();
          self.started = true;
          self.setPreviewMode(!self.previewMode);
        });
      }
      var retLink = document.getElementById('reticle-preview');
      if (retLink) {
        retLink.addEventListener('click', function () {
          window.SABER_AUDIO.init();
          self.started = true;
          self.setPreviewMode(true);
        });
      }
      var btnMute = document.getElementById('btn-mute');
      if (btnMute) {
        btnMute.addEventListener('click', function () {
          var next = !window.SABER_AUDIO.muted;
          window.SABER_AUDIO.setMuted(next);
          btnMute.classList.toggle('on', next);
          btnMute.textContent = next ? '静音' : '声音';
        });
      }
      var startPreview = document.getElementById('start-preview-btn');
      if (startPreview) {
        startPreview.addEventListener('click', function () {
          window.SABER_AUDIO.init();
          self.started = true;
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
        }, 700);
      };
      if (this.markerEl) {
        this.markerEl.addEventListener('markerFound', onFound);
        this.markerEl.addEventListener('markerLost', onLost);
      }
      window.addEventListener('markerFound', onFound);
      window.addEventListener('markerLost', onLost);
    },

    _syncHud: function () {
      var visible = this.previewMode || this.markerVisible;
      var ret = document.getElementById('scan-reticle');
      if (ret) ret.classList.toggle('hidden', visible);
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
          window.SABER_AUDIO.init();
          self.started = true;
          self._openCamera();
        });
      }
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
      // 严格 640x480 (4:3) 匹配 AR.js camera_para.dat
      navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      }).then(function (stream) {
        var v = self._findVideo();
        if (!v) { self._onLive(); return; }
        if (!v.parentNode) {
          v.style.position = 'absolute';
          v.style.top = '0px';
          v.style.left = '0px';
          v.style.zIndex = '-2';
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
        v.addEventListener('loadedmetadata', function () {
          window.dispatchEvent(new Event('resize'));
        }, { once: true });
        if (self._isLive(v)) self._onLive();
        else {
          v.addEventListener('loadeddata', function () {
            window.dispatchEvent(new Event('resize'));
            self._onLive();
          }, { once: true });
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
        window.SABER_AUDIO.init();
        window.SABER_AUDIO.playWhoosh();
        self.started = true;
        btn.disabled = true;
        btn.textContent = '启动 AR 光剑…';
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

  window.SABER_AR = ar;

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
