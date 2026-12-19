/**
 * 生命之树 3D AR 稳锚底座 + 复用 aoyuar 空间调试器
 * - 严格保留 cubemap.html / aoyuar 的 640x480 4:3 正交标定与画布居中，杜绝透视歪斜
 * - 集成二阶 1-Euro 级联姿态滤波 + 1.4s 丢码平滑原地保持，手机举着不抖不闪
 * - 完整复用 AOYU_TANK 空间配置思路，内置可视化空间调试面板（位置 XYZ / 旋转 XYZ / 缩放 / 空间边界盒开关 / localStorage 持久化）
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'yyh-ar-tree-space-v2';
  var DEFAULTS = {
    px: 0, py: 0.45, pz: 2,
    rx: -90, ry: 0, rz: 0,
    scale: 1.1,
    showBox: false
  };

  function loadSpaceCfg() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        return Object.assign({}, DEFAULTS, parsed);
      }
    } catch (e) {}
    return Object.assign({}, DEFAULTS);
  }

  function saveSpaceCfg(cfg) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  var ar = {
    sceneEl: null,
    markerEl: null,
    probeEl: null,
    stageRoot: null,
    camEl: null,
    debugBoxMesh: null,

    spaceCfg: loadSpaceCfg(),
    previewMode: false,
    markerVisible: false,
    rawVisible: false,
    hasLockedOnce: false,
    lostTimer: null,
    cameraReady: false,
    pendingStart: false,
    started: false,
    onActiveChange: null,

    isActive: function () {
      return this.started && (this.previewMode || this.markerVisible);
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

      this._initStabilizer();
      this._applySpaceCfg();
      this._bindMarker();
      this._bindCamera();
      this._bindDebugPanel();

      if (/(?:^|[?&])preview=1(?:&|$)/.test(location.search)) {
        setTimeout(function () { self.setPreviewMode(true); }, 200);
      }
    },

    _initStabilizer: function () {
      var THREE = window.AFRAME && window.AFRAME.THREE;
      if (!THREE || !this.camEl || !this.stageRoot) return;

      this.camEl.object3D.add(this.stageRoot.object3D);
      this.stageRoot.object3D.visible = false;

      // 空间调试线框盒 + 坐标轴（复用 aoyuar 空间校准体验）
      var boxGroup = new THREE.Group();
      var edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.4, 2.6, 2.4));
      var line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({
        color: 0x3bf0ff, transparent: true, opacity: 0.65
      }));
      line.position.y = 1.2;
      boxGroup.add(line);
      var axes = new THREE.AxesHelper(1.2);
      boxGroup.add(axes);
      boxGroup.visible = !!this.spaceCfg.showBox;
      this.stageRoot.object3D.add(boxGroup);
      this.debugBoxMesh = boxGroup;

      this._matCamInv = new THREE.Matrix4();
      this._matRel = new THREE.Matrix4();
      this._targetPos = new THREE.Vector3();
      this._targetQuat = new THREE.Quaternion();
      this._targetScale = new THREE.Vector3(1, 1, 1);

      this._fastPos = new THREE.Vector3(0, -0.78, -3.1);
      this._fastQuat = new THREE.Quaternion();
      this._fastScale = new THREE.Vector3(1, 1, 1);

      this._smoothPos = new THREE.Vector3(0, -0.78, -3.1);
      this._smoothQuat = new THREE.Quaternion();
      this._smoothScale = new THREE.Vector3(1, 1, 1);
    },

    _applySpaceCfg: function () {
      var c = this.spaceCfg;
      if (this.probeEl) {
        this.probeEl.setAttribute('position', c.px + ' ' + c.py + ' ' + c.pz);
        this.probeEl.setAttribute('rotation', c.rx + ' ' + c.ry + ' ' + c.rz);
        this.probeEl.setAttribute('scale', c.scale + ' ' + c.scale + ' ' + c.scale);
      }
      if (this.debugBoxMesh) {
        this.debugBoxMesh.visible = !!c.showBox;
      }
    },

    /** 每帧执行二阶 1-Euro 级联姿态滤波 */
    updatePoseFilter: function (dt) {
      if (!this.stageRoot || !this.camEl) return;
      var rootObj = this.stageRoot.object3D;

      if (this.previewMode) {
        var c = this.spaceCfg;
        rootObj.visible = true;
        rootObj.position.set(c.px * 0.5, -0.95 + (c.py - 0.45) * 0.5, -3.1 + c.pz * 0.5);
        rootObj.rotation.set(
          ((c.rx + 90) * Math.PI) / 180,
          (c.ry * Math.PI) / 180,
          (c.rz * Math.PI) / 180
        );
        rootObj.scale.setScalar(c.scale);
        return;
      }

      if (!this.markerVisible) {
        rootObj.visible = false;
        return;
      }

      rootObj.visible = true;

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
          var aFast = 1 - Math.exp(-10.0 * dt);
          this._fastPos.lerp(this._targetPos, aFast);
          this._fastQuat.slerp(this._targetQuat, aFast);
          this._fastScale.lerp(this._targetScale, aFast);

          var posErr = this._smoothPos.distanceTo(this._fastPos);
          var rotErr = this._smoothQuat.angleTo(this._fastQuat);
          var motionFactor = Math.max(
            Math.min(1, Math.max(0, (posErr - 0.032) / 0.20)),
            Math.min(1, Math.max(0, (rotErr - 0.052) / 0.24))
          );
          var aPos = 1 - Math.exp(-(1.7 + motionFactor * 16.5) * dt);
          var aRot = 1 - Math.exp(-(1.5 + motionFactor * 16.5) * dt);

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
      if (this.previewMode && !this.cameraReady) {
        document.body.classList.add('preview-backdrop');
      } else {
        document.body.classList.remove('preview-backdrop');
      }
      var btn = document.getElementById('btn-preview');
      if (btn) {
        btn.classList.toggle('on', this.previewMode);
        btn.textContent = this.previewMode ? 'AR 盯码' : '免码预览';
      }
      this._syncHud();
      if (this.onActiveChange) this.onActiveChange(this.isActive());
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
          if (self.onActiveChange) self.onActiveChange(self.isActive());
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
            self._syncHud();
            if (self.onActiveChange) self.onActiveChange(self.isActive());
          }
        }, 1500);
      };
      if (this.markerEl) {
        this.markerEl.addEventListener('markerFound', onFound);
        this.markerEl.addEventListener('markerLost', onLost);
      }
      window.addEventListener('markerFound', onFound);
      window.addEventListener('markerLost', onLost);
    },

    _syncHud: function () {
      var vis = this.previewMode || this.markerVisible;
      var ret = document.getElementById('scan-reticle');
      if (ret) ret.classList.toggle('hidden', vis);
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
          self.setPreviewMode(true);
        }
      });
    },

    _onLive: function () {
      if (this.cameraReady) return;
      this.cameraReady = true;
      document.body.classList.remove('preview-backdrop');
      this._closeOverlay();
      this._syncHud();
    },

    _closeOverlay: function () {
      this.pendingStart = false;
      var ov = document.getElementById('start-overlay');
      if (ov) ov.classList.add('hidden');
    },

    openCameraAndStart: function () {
      var self = this;
      this.started = true;
      this.pendingStart = true;

      var v = this._findVideo();
      if (v && this._isLive(v)) {
        this._closeOverlay();
        this._onLive();
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this._closeOverlay();
        this.setPreviewMode(true);
        return;
      }

      navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      }).then(function (stream) {
        var vid = self._findVideo();
        if (!vid) { self._onLive(); return; }
        if (!vid.parentNode) {
          vid.style.position = 'absolute';
          vid.style.top = '0px';
          vid.style.left = '0px';
          vid.style.zIndex = '-2';
          vid.id = 'arjs-video';
          document.body.appendChild(vid);
          var arjs = self.sceneEl && self.sceneEl.systems && self.sceneEl.systems.arjs;
          if (arjs && arjs._arSession && arjs._arSession.arSource) arjs._arSession.arSource.ready = true;
          window.dispatchEvent(new CustomEvent('arjs-video-loaded', { detail: { component: vid } }));
        }
        vid.srcObject = stream;
        vid.muted = true;
        var p = vid.play();
        if (p && p.catch) p.catch(function () {});
        vid.addEventListener('loadedmetadata', function () { window.dispatchEvent(new Event('resize')); }, { once: true });
        if (self._isLive(vid)) self._onLive();
        else {
          vid.addEventListener('loadeddata', function () {
            window.dispatchEvent(new Event('resize'));
            self._onLive();
          }, { once: true });
          setTimeout(function () { self._onLive(); }, 900);
        }
      }).catch(function () {
        self._closeOverlay();
        self.setPreviewMode(true);
      });
    },

    /** 复用 aoyuar 风格空间调试器 UI 绑定 */
    _bindDebugPanel: function () {
      var self = this;
      var panel = document.getElementById('space-debug-panel');
      var btnToggle = document.getElementById('btn-space-debug');
      if (!panel || !btnToggle) return;

      btnToggle.addEventListener('click', function () {
        var open = panel.classList.toggle('show');
        btnToggle.classList.toggle('on', open);
      });

      var closeBtn = document.getElementById('dbg-close');
      if (closeBtn) {
        closeBtn.addEventListener('click', function () {
          panel.classList.remove('show');
          btnToggle.classList.remove('on');
        });
      }

      var fields = ['px', 'py', 'pz', 'rx', 'ry', 'rz', 'scale'];
      function syncInputs() {
        fields.forEach(function (k) {
          var inp = document.getElementById('dbg-' + k);
          var valEl = document.getElementById('val-' + k);
          if (inp) inp.value = self.spaceCfg[k];
          if (valEl) valEl.textContent = Number(self.spaceCfg[k]).toFixed(k[0] === 'r' ? 0 : 2);
        });
        var boxChk = document.getElementById('dbg-box');
        if (boxChk) boxChk.checked = !!self.spaceCfg.showBox;
      }

      fields.forEach(function (k) {
        var inp = document.getElementById('dbg-' + k);
        if (!inp) return;
        inp.addEventListener('input', function () {
          self.spaceCfg[k] = parseFloat(inp.value);
          var valEl = document.getElementById('val-' + k);
          if (valEl) valEl.textContent = Number(self.spaceCfg[k]).toFixed(k[0] === 'r' ? 0 : 2);
          self._applySpaceCfg();
          saveSpaceCfg(self.spaceCfg);
        });
      });

      var boxChk = document.getElementById('dbg-box');
      if (boxChk) {
        boxChk.addEventListener('change', function () {
          self.spaceCfg.showBox = boxChk.checked;
          self._applySpaceCfg();
          saveSpaceCfg(self.spaceCfg);
        });
      }

      var resetBtn = document.getElementById('dbg-reset');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          self.spaceCfg = Object.assign({}, DEFAULTS);
          self._applySpaceCfg();
          saveSpaceCfg(self.spaceCfg);
          syncInputs();
        });
      }

      syncInputs();
      var isStaff = /(?:^|[?&])(?:debug|preview)=1(?:&|$)/.test(location.search);
      if (isStaff) {
        var btnPrev = document.getElementById('btn-preview');
        var retPrev = document.getElementById('reticle-preview');
        var startPrev = document.getElementById('start-preview-btn');
        if (btnPrev) btnPrev.style.display = '';
        if (retPrev) retPrev.style.display = '';
        if (startPrev) startPrev.style.display = '';
      }
      if (/(?:^|[?&])debug=1(?:&|$)/.test(location.search)) {
        btnToggle.style.display = '';
        panel.classList.add('show');
        btnToggle.classList.add('on');
      }
    }
  };

  window.AR_TREE_SPACE = ar;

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
