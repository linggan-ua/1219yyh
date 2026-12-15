/**
 * AR 光剑切音块 v2 — 稳锚与手持防抖 AR 底座
 * - 严格保留官方 cubemap.html 的 640x480 4:3 标定与画布居中策略（零透视畸变）
 * - 新增「手持挥砍防抖姿态保持」：挥剑手抖导致瞬间丢码（1.2秒内）时，将跑道无缝保持在相机前最后有效姿态，画面绝不闪烁断连！
 * - 超过 1.2 秒移开镜头时自动触发「断码保护暂停」，保住玩家当前 Combo，重新对准大屏即无缝续玩！
 */
(function () {
  'use strict';

  var ar = {
    sceneEl: null,
    markerEl: null,
    stageRoot: null,
    previewAnchor: null,
    holdAnchor: null,
    holdingPose: false,
    previewMode: false,
    markerVisible: false,
    rawVisible: false,
    lostTimer: null,
    cameraReady: false,
    pendingStart: false,
    started: false,
    lastProj: { a: NaN, b: NaN },
    onActiveChange: null,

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

      this._setupAnchors();
      this._bindMarker();
      this._bindCamera();
      this._bindStart();
      this._bindHudButtons();

      if (/(?:^|[?&])preview=1(?:&|$)/.test(location.search)) {
        setTimeout(function () { self.setPreviewMode(true); }, 200);
      }
    },

    _setupAnchors: function () {
      var THREE = window.AFRAME && window.AFRAME.THREE;
      if (!THREE || !this.sceneEl || !this.stageRoot) return;
      var camEl = this.sceneEl.querySelector('[camera]');
      if (!camEl) return;

      this.previewAnchor = new THREE.Group();
      this.previewAnchor.position.set(0, -0.08, -2.5);
      camEl.object3D.add(this.previewAnchor);

      this.holdAnchor = new THREE.Group();
      camEl.object3D.add(this.holdAnchor);

      var obj = this.stageRoot.object3D;
      this._markerLocal = {
        pos: obj.position.clone(),
        rot: obj.rotation.clone(),
        scale: obj.scale.clone()
      };
    },

    /** 每帧在 marker 真可见时快照 stageRoot 在相机坐标系下的姿态，供防抖冻结使用 */
    snapshotCameraRelativePose: function () {
      var THREE = window.AFRAME && window.AFRAME.THREE;
      if (!THREE || !this.rawVisible || this.previewMode || this.holdingPose) return;
      var camEl = this.sceneEl && this.sceneEl.querySelector('[camera]');
      if (!camEl || !this.stageRoot) return;

      this.stageRoot.object3D.updateWorldMatrix(true, false);
      camEl.object3D.updateWorldMatrix(true, false);

      if (!this._camRelMat) this._camRelMat = new THREE.Matrix4();
      this._camRelMat.copy(camEl.object3D.matrixWorld).invert().multiply(this.stageRoot.object3D.matrixWorld);
    },

    _enterHoldPose: function () {
      if (this.previewMode || this.holdingPose || !this._camRelMat || !this.holdAnchor) return;
      this.holdingPose = true;
      var obj = this.stageRoot.object3D;
      this._camRelMat.decompose(this.holdAnchor.position, this.holdAnchor.quaternion, this.holdAnchor.scale);
      this.holdAnchor.add(obj);
      obj.position.set(0, 0, 0);
      obj.rotation.set(0, 0, 0);
      obj.scale.set(1, 1, 1);
      obj.visible = true;
    },

    _exitHoldPoseToMarker: function () {
      if (!this.holdingPose || !this.markerEl || !this.stageRoot) return;
      this.holdingPose = false;
      var obj = this.stageRoot.object3D;
      this.markerEl.object3D.add(obj);
      if (this._markerLocal) {
        obj.position.copy(this._markerLocal.pos);
        obj.rotation.copy(this._markerLocal.rot);
        obj.scale.copy(this._markerLocal.scale);
      }
    },

    setPreviewMode: function (on) {
      if (!this.stageRoot || !this.previewAnchor) return;
      this.previewMode = !!on;
      this.holdingPose = false;
      var obj = this.stageRoot.object3D;

      if (this.previewMode) {
        this.previewAnchor.add(obj);
        obj.position.set(0, 0, 0);
        obj.rotation.set(0, 0, 0);
        obj.scale.setScalar(1.0);
        obj.visible = true;
        if (!this.cameraReady) document.body.classList.add('preview-backdrop');
      } else if (this.markerEl) {
        document.body.classList.remove('preview-backdrop');
        this.markerEl.object3D.add(obj);
        if (this._markerLocal) {
          obj.position.copy(this._markerLocal.pos);
          obj.rotation.copy(this._markerLocal.rot);
          obj.scale.copy(this._markerLocal.scale);
        }
      }

      var btn = document.getElementById('btn-preview');
      if (btn) {
        btn.classList.toggle('on', this.previewMode);
        btn.textContent = this.previewMode ? 'AR 盯码' : '预览';
      }
      this._notifyActiveChange();
      this._syncHud();
    },

    _notifyActiveChange: function () {
      if (this.onActiveChange) this.onActiveChange(this.isActive());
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
        if (self.holdingPose) self._exitHoldPoseToMarker();
        if (self.previewMode) self.setPreviewMode(false);
        if (!self.markerVisible) {
          self.markerVisible = true;
          self._notifyActiveChange();
          self._syncHud();
        }
      };
      var onLost = function () {
        self.rawVisible = false;
        // 手抖瞬间丢码时，立刻切入 1.2 秒相机相对姿态保持，画面丝毫不闪！
        if (!self.previewMode && self.markerVisible) {
          self._enterHoldPose();
        }
        if (self.lostTimer) clearTimeout(self.lostTimer);
        self.lostTimer = setTimeout(function () {
          self.lostTimer = null;
          if (!self.rawVisible) {
            self._exitHoldPoseToMarker();
            if (self.markerVisible) {
              self.markerVisible = false;
              self._notifyActiveChange();
              self._syncHud();
            }
          }
        }, 1250);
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
      var retText = document.getElementById('reticle-text');
      if (retText && this.started) {
        retText.textContent = window.SABER_AUDIO.playing
          ? '对局已保护暂停 · 对准识别码继续连击'
          : '对准舞台识别码启动光剑跑道';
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
      this._notifyActiveChange();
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
        this.setPreviewMode(true);
      });
    },

    _bindStart: function () {
      var self = this;
      var btn = document.getElementById('start-ar-btn');
      if (!btn) return;
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        window.SABER_AUDIO.init();
        window.SABER_AUDIO.playWhoosh(true);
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
            self._notifyActiveChange();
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
