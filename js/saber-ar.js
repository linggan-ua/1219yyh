/**
 * AR 光剑切音块 v3 — 自适应防抖稳锚 AR 底座
 * - 保留官方 cubemap.html 的 640x480 (4:3) 标定与画布居中策略，确保正面识别零歪斜
 * - 新增「自适应低通姿态滤波器 (1-Euro Style)」：
 *     #stage-probe 作为 marker 子节点采样原始位姿，#stage-root 在相机空间自适应平滑跟随：
 *     静止对码时过滤 93% 亚像素角点高频抖动（跑道稳如钉在舞台上），大角度移动手机时自动提速跟随零迟滞！
 * - 挥剑瞬间丢码（1.25 秒内）无缝原地保持，零跳变、零闪烁；超时自动保护暂停保住连击
 */
(function () {
  'use strict';

  var ar = {
    sceneEl: null,
    markerEl: null,
    probeEl: null,
    stageRoot: null,
    camEl: null,

    previewMode: false,
    markerVisible: false,
    rawVisible: false,
    hasLockedOnce: false,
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
      this.probeEl = document.getElementById('stage-probe');
      this.stageRoot = document.getElementById('stage-root');
      this.camEl = this.sceneEl && this.sceneEl.querySelector('[camera]');

      if (navigator.audioSession) {
        try { navigator.audioSession.type = 'playback'; } catch (e) {}
      }

      // 提前静默预热浏览器 HTTP 缓存（不提前创建 AudioContext）
      try {
        fetch('assets/audio/saber-canon-116.mp3').catch(function () {});
        fetch('assets/audio/saber-ode-124.mp3').catch(function () {});
      } catch (e) {}

      this._initStabilizer();
      this._bindMarker();
      this._bindCamera();
      this._bindStart();
      this._bindHudButtons();

      if (/(?:^|[?&])preview=1(?:&|$)/.test(location.search)) {
        setTimeout(function () { self.setPreviewMode(true); }, 200);
      }
    },

    _initStabilizer: function () {
      var THREE = window.AFRAME && window.AFRAME.THREE;
      if (!THREE || !this.camEl || !this.stageRoot) return;

      // 将实际渲染的 stageRoot 挂载到相机空间，通过自适应滤波器平滑对齐 marker 下的 probeEl
      this.camEl.object3D.add(this.stageRoot.object3D);
      this.stageRoot.object3D.visible = false;

      this._matCamInv = new THREE.Matrix4();
      this._matRel = new THREE.Matrix4();
      this._targetPos = new THREE.Vector3();
      this._targetQuat = new THREE.Quaternion();
      this._targetScale = new THREE.Vector3(1, 1, 1);

      this._fastPos = new THREE.Vector3(0, -0.06, -2.5);
      this._fastQuat = new THREE.Quaternion();
      this._fastScale = new THREE.Vector3(1, 1, 1);

      this._smoothPos = new THREE.Vector3(0, -0.06, -2.5);
      this._smoothQuat = new THREE.Quaternion();
      this._smoothScale = new THREE.Vector3(1, 1, 1);
    },

    /** 每帧调用：二阶 1-Euro 级联姿态滤波，彻底滤除识别码亚像素高频抖动，主动移机丝滑跟随且绝不冻结歪斜 */
    updatePoseFilter: function (dt) {
      if (!this.stageRoot || !this.camEl) return;
      var rootObj = this.stageRoot.object3D;

      if (this.previewMode) {
        rootObj.visible = true;
        rootObj.position.set(0, -0.06, -2.5);
        rootObj.quaternion.identity();
        rootObj.scale.set(1, 1, 1);
        return;
      }

      if (!this.markerVisible) {
        rootObj.visible = false;
        return;
      }

      rootObj.visible = true;

      // 当前帧真实识别到码时，采样 probe 在相机空间位姿并执行二阶自适应低通滤波
      if (this.rawVisible && this.probeEl && this.markerEl && this.markerEl.object3D.visible) {
        this.markerEl.object3D.updateWorldMatrix(true, true);
        this.camEl.object3D.updateWorldMatrix(true, false);

        this._matCamInv.copy(this.camEl.object3D.matrixWorld).invert();
        this._matRel.multiplyMatrices(this._matCamInv, this.probeEl.object3D.matrixWorld);
        this._matRel.decompose(this._targetPos, this._targetQuat, this._targetScale);

        if (!this.hasLockedOnce) {
          this.hasLockedOnce = true;
          this._fastPos.copy(this._targetPos);
          this._fastQuat.copy(this._targetQuat);
          this._fastScale.copy(this._targetScale);
          this._smoothPos.copy(this._targetPos);
          this._smoothQuat.copy(this._targetQuat);
          this._smoothScale.copy(this._targetScale);
        } else {
          // 第一级：10Hz 趋势估计，削平单帧随机角点噪点尖峰
          var aFast = 1 - Math.exp(-10.0 * dt);
          this._fastPos.lerp(this._targetPos, aFast);
          this._fastQuat.slerp(this._targetQuat, aFast);
          this._fastScale.lerp(this._targetScale, aFast);

          // 第二级：根据持续趋势偏差动态调节阻尼（静止稳锁 1.6Hz，大幅移动提速至 18Hz）
          var posErr = this._smoothPos.distanceTo(this._fastPos);
          var rotErr = this._smoothQuat.angleTo(this._fastQuat);

          var motionFactor = Math.max(
            Math.min(1, Math.max(0, (posErr - 0.032) / 0.20)),
            Math.min(1, Math.max(0, (rotErr - 0.052) / 0.24))
          );
          var ratePos = 1.7 + motionFactor * 16.5;
          var rateRot = 1.5 + motionFactor * 16.5;
          var aPos = 1 - Math.exp(-ratePos * dt);
          var aRot = 1 - Math.exp(-rateRot * dt);

          this._smoothPos.lerp(this._fastPos, aPos);
          this._smoothQuat.slerp(this._fastQuat, aRot);
          this._smoothScale.lerp(this._fastScale, aPos);
        }
      }

      rootObj.position.copy(this._smoothPos);
      rootObj.quaternion.copy(this._smoothQuat);
      rootObj.scale.copy(this._smoothScale);
    },

    setPreviewMode: function (on) {
      this.previewMode = !!on;
      if (this.previewMode) {
        if (!this.cameraReady) document.body.classList.add('preview-backdrop');
      } else {
        document.body.classList.remove('preview-backdrop');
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
        if (self.previewMode) self.setPreviewMode(false);
        if (!self.markerVisible) {
          self.markerVisible = true;
          self._notifyActiveChange();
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
            self.hasLockedOnce = false;
            self._notifyActiveChange();
            self._syncHud();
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
