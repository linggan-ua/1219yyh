/**
 * AR 光剑切音块 v2 — Moon Rider 级 3D 视觉与手持手机人体工学玩法引擎
 * - 双 3D 实体悬浮等离子光剑（左红 #ff1f71 / 右蓝 #00f0ff）+ 3D 扇形立体刀光残影
 * - 手持 AR 专属优化：屏幕任意位置（含底部拇指舒适区）轻划 12px 即零延迟驱动 3D 光剑挥砍，不挡镜头、不晃手机！
 * - 畅爽模式支持「轻点即斩 + 顺向挥砍暴击 PERFECT」，大师模式支持「三轨严格方向挑战」
 * - 每个音块自带「空间缩圈准星 (Timing Ring)」，解决手机平面看 3D 纵深难卡拍的痛点
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;

  var LANE_X = [-0.46, 0.0, 0.46];
  var ROW_Y = [-0.18, 0.24];
  var SPAWN_Z = -5.2;
  var HIT_Z = 0.55;
  var MISS_Z = 1.32;

  var DIR_VEC = {
    up: { x: 0, y: -1, rot: 0, slashAngle: Math.PI * 0.5 },
    down: { x: 0, y: 1, rot: Math.PI, slashAngle: -Math.PI * 0.5 },
    left: { x: -1, y: 0, rot: -Math.PI / 2, slashAngle: Math.PI },
    right: { x: 1, y: 0, rot: Math.PI / 2, slashAngle: 0 },
    any: { x: 0, y: 1, rot: 0, slashAngle: -Math.PI * 0.35 }
  };

  function makeGlowTex() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.68)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  /** 高清立体斜角霓虹箭头贴图 */
  function makeBlockFaceTexture(colorHex, dir) {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');

    var isCyan = colorHex === '#00f0ff';
    var bg = ctx.createLinearGradient(0, 0, 256, 256);
    bg.addColorStop(0, isCyan ? '#0a465c' : '#590a2e');
    bg.addColorStop(1, '#070914');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);

    // 双层霓虹倒角边框
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 16;
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 24;
    ctx.strokeRect(16, 16, 224, 224);

    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.shadowBlur = 0;
    ctx.strokeRect(28, 28, 200, 200);

    // 醒目 Beat Saber 风格 V 型发光箭头或中心能量点
    ctx.save();
    ctx.translate(128, 128);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 22;

    if (dir === 'any') {
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 52, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.rotate(DIR_VEC[dir].rot);
      // 经典 Beat Saber 宽翼箭头（一眼看清方向）
      ctx.beginPath();
      ctx.moveTo(0, -68);
      ctx.lineTo(72, 16);
      ctx.lineTo(42, 42);
      ctx.lineTo(0, -8);
      ctx.lineTo(-42, 42);
      ctx.lineTo(-72, 16);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return new THREE.CanvasTexture(c);
  }

  /** 3D 刀光扇面渐变贴图 */
  function makeSlashArcTexture(colorHex) {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');
    ctx.translate(128, 128);
    var g = ctx.createRadialGradient(0, 0, 36, 0, 0, 124);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, colorHex);
    g.addColorStop(0.88, '#ffffff');
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 124, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.closePath();
    ctx.fill();
    return new THREE.CanvasTexture(c);
  }

  function showJudge(x, y, text, cls) {
    var layer = document.getElementById('fx-layer');
    if (!layer) return;
    var el = document.createElement('div');
    el.className = 'judge-pop ' + cls;
    el.textContent = text;
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    layer.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 600);
  }

  AFRAME.registerComponent('ar-beat-saber', {
    init: function () {
      var self = this;
      var root = this.el.object3D;
      this.time = 0;
      this.trackKey = 'pulse';
      this.difficulty = 'casual';
      this.finished = false;
      this.isDropSection = false;

      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.hitCount = 0;
      this.totalBlocks = 0;
      this.beatPulse = 0;
      this.cameraShake = 0;
      this.hasInteracted = false;

      this.blocks = [];
      this.halves = [];
      this.sparks = [];
      this.slashArcs = [];
      this.gridBars = [];
      this.trail = [];

      this.glowTex = makeGlowTex();
      this.slashTexCyan = makeSlashArcTexture('rgba(0,240,255,0.82)');
      this.slashTexPink = makeSlashArcTexture('rgba(255,31,113,0.82)');

      this.faceCache = {};
      ['cyan', 'pink'].forEach(function (col) {
        var hex = col === 'cyan' ? '#00f0ff' : '#ff1f71';
        ['up', 'down', 'left', 'right', 'any'].forEach(function (d) {
          self.faceCache[col + '_' + d] = makeBlockFaceTexture(hex, d);
        });
      });

      // 畅爽模式音块更大 (0.38)，手机上极清晰好切
      this.blockGeo = new THREE.BoxGeometry(0.37, 0.37, 0.37);
      this.halfGeoH = new THREE.BoxGeometry(0.37, 0.17, 0.37);
      this.halfGeoV = new THREE.BoxGeometry(0.17, 0.37, 0.37);
      this.sparkGeo = new THREE.OctahedronGeometry(0.042, 0);
      this.timingRingGeo = new THREE.RingGeometry(0.24, 0.265, 4);

      this.worldContainer = new THREE.Group();
      root.add(this.worldContainer);

      // 1. Moon Rider 风格 3D 霓虹镜面跑道 + 舞台激光束
      this.runwayGroup = new THREE.Group();
      this.worldContainer.add(this.runwayGroup);
      this._buildMoonRiderHighway();

      // 2. 左右双持 3D 悬浮等离子光剑
      this.saberL = this._build3DSaber(0xff1f71, -0.72);
      this.saberR = this._build3DSaber(0x00f0ff, 0.72);
      this.worldContainer.add(this.saberL.pivot);
      this.worldContainer.add(this.saberR.pivot);

      // 3. 音块与切割碎片容器
      this.blockGroup = new THREE.Group();
      this.worldContainer.add(this.blockGroup);
      this.fxGroup = new THREE.Group();
      this.worldContainer.add(this.fxGroup);

      this._initSaberCanvas();
      this._bindAudioCallbacks();
      this._bindArLifecycle();
      this._bindPointer();
      this._bindControls();
    },

    _buildMoonRiderHighway: function () {
      var railLen = HIT_Z - SPAWN_Z + 0.5;
      var centerZ = (HIT_Z + SPAWN_Z) * 0.5;
      var floorY = -0.52;

      // 暗黑镜面跑道甲板（衬托音块，即使复杂舞台背景也能一眼看清音块！）
      var deckMat = new THREE.MeshBasicMaterial({
        color: 0x060814, transparent: true, opacity: 0.62, side: THREE.DoubleSide
      });
      var deck = new THREE.Mesh(new THREE.PlaneGeometry(1.56, railLen), deckMat);
      deck.rotation.x = -Math.PI / 2;
      deck.position.set(0, floorY, centerZ);
      this.runwayGroup.add(deck);

      // 左右双色高光导轨
      var pinkMat = new THREE.MeshBasicMaterial({ color: 0xff1f71 });
      var cyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
      var railGeo = new THREE.BoxGeometry(0.032, 0.022, railLen);
      var railL = new THREE.Mesh(railGeo, pinkMat);
      railL.position.set(-0.78, floorY + 0.01, centerZ);
      var railR = new THREE.Mesh(railGeo, cyanMat);
      railR.position.set(0.78, floorY + 0.01, centerZ);
      this.runwayGroup.add(railL);
      this.runwayGroup.add(railR);

      // 动态向前流动的速度横格线（营造高速飞行纵深感）
      var barGeo = new THREE.PlaneGeometry(1.52, 0.025);
      var barMat = new THREE.MeshBasicMaterial({
        color: 0x8be9ff, transparent: true, opacity: 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      for (var g = 0; g < 10; g++) {
        var bar = new THREE.Mesh(barGeo, barMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(0, floorY + 0.006, SPAWN_Z + (g / 10) * railLen);
        this.runwayGroup.add(bar);
        this.gridBars.push(bar);
      }

      // 6 座 Moon Rider 尖顶霓虹光门
      this.arches = [];
      for (var i = 0; i < 6; i++) {
        var az = SPAWN_Z + (i / 5) * (HIT_Z - SPAWN_Z - 0.5);
        var col = i % 2 === 0 ? 0x00f0ff : 0xff1f71;
        var aMat = new THREE.MeshBasicMaterial({
          color: col, transparent: true, opacity: 0.2 + (i / 6) * 0.24,
          blending: THREE.AdditiveBlending
        });
        var arch = new THREE.Group();
        arch.position.set(0, 0.05, az);

        // 三角拱顶造型
        var legL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.35, 0.02), aMat);
        legL.position.set(-0.72, 0.05, 0);
        legL.rotation.z = -0.36;
        var legR = legL.clone();
        legR.position.x = 0.72;
        legR.rotation.z = 0.36;
        arch.add(legL); arch.add(legR);
        this.runwayGroup.add(arch);
        this.arches.push({ group: arch, mat: aMat, baseOp: aMat.opacity });
      }

      // 前方黄金比例打击判定框 (z = HIT_Z)
      this.hitFrameMat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending
      });
      var hf = new THREE.Group();
      hf.position.set(0, -0.02, HIT_Z);
      var hTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.018, 0.018), this.hitFrameMat);
      hTop.position.y = 0.56;
      var hBot = hTop.clone(); hBot.position.y = -0.50;
      var hL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.08, 0.018), this.hitFrameMat);
      hL.position.set(-0.78, 0.03, 0);
      var hR = hL.clone(); hR.position.x = 0.78;
      hf.add(hTop); hf.add(hBot); hf.add(hL); hf.add(hR);
      this.runwayGroup.add(hf);

      // 高连击 Fever 演唱会侧翼激光束（×4 / ×8 时点亮扫射！）
      this.lasers = [];
      var laserGeo = new THREE.CylinderGeometry(0.012, 0.028, 3.6, 8);
      for (var l = 0; l < 4; l++) {
        var side = l < 2 ? -1 : 1;
        var lCol = side < 0 ? 0xff1f71 : 0x00f0ff;
        var lMat = new THREE.MeshBasicMaterial({
          color: lCol, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false
        });
        var beam = new THREE.Mesh(laserGeo, lMat);
        beam.position.set(side * (1.05 + (l % 2) * 0.35), 0.7, -1.4 - (l % 2) * 1.4);
        this.runwayGroup.add(beam);
        this.lasers.push({ mesh: beam, mat: lMat, side: side, phase: l * 1.3 });
      }
    },

    /** 构建 3D 悬浮等离子光剑（金属剑柄 + 炽白剑芯 + 霓虹辉光外鞘） */
    _build3DSaber: function (hex, restX) {
      var pivot = new THREE.Group();
      pivot.position.set(restX, -0.34, HIT_Z + 0.16);

      var bladeHolder = new THREE.Group();
      pivot.add(bladeHolder);

      var hilt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.028, 0.22, 12),
        new THREE.MeshStandardMaterial({ color: 0x1e2436, roughness: 0.25, metalness: 0.85 })
      );
      bladeHolder.add(hilt);

      var core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.013, 0.016, 0.86, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      core.position.y = 0.52;
      bladeHolder.add(core);

      var glow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.042, 0.90, 12),
        new THREE.MeshBasicMaterial({
          color: hex, transparent: true, opacity: 0.52,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      glow.position.y = 0.52;
      bladeHolder.add(glow);

      // 待机斜举姿态
      var sideSign = restX < 0 ? -1 : 1;
      bladeHolder.rotation.set(-0.38, 0, -sideSign * 0.32);

      return {
        pivot: pivot,
        holder: bladeHolder,
        restX: restX,
        sideSign: sideSign,
        hex: hex,
        swingT: 1,
        fromRotZ: -sideSign * 0.32,
        toRotZ: -sideSign * 0.32,
        fromRotX: -0.38,
        toRotX: -0.38
      };
    },

    /** 触发 3D 光剑挥砍动作 + 3D 立体刀光扇面 */
    _swing3DSaber: function (isRight, angleRad, hitPos) {
      var sb = isRight ? this.saberR : this.saberL;
      sb.swingT = 0;
      sb.fromRotZ = angleRad + Math.PI * 0.45;
      sb.toRotZ = angleRad - Math.PI * 0.45;
      sb.fromRotX = -0.15;
      sb.toRotX = -0.75;

      // 在打击平面生成一道炫酷的 3D 扇形激光刀光残影
      var arcMat = new THREE.MeshBasicMaterial({
        map: isRight ? this.slashTexCyan : this.slashTexPink,
        transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var arcMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), arcMat);
      if (hitPos) {
        arcMesh.position.copy(hitPos);
        arcMesh.position.z += 0.08;
      } else {
        arcMesh.position.set(isRight ? 0.38 : -0.38, 0.0, HIT_Z + 0.05);
      }
      arcMesh.rotation.z = angleRad;
      this.fxGroup.add(arcMesh);
      this.slashArcs.push({ mesh: arcMesh, mat: arcMat, life: 0, maxLife: 0.24 });
    },

    _bindAudioCallbacks: function () {
      var self = this;
      var A = window.SABER_AUDIO;

      A.onBeatCallback = function (bar, beatInBar, isDrop) {
        self.beatPulse = isDrop ? 1.25 : 0.85;
        self.isDropSection = !!isDrop;
      };

      A.onSpawnNoteCallback = function (spec) {
        self._spawnBlock(spec);
      };

      A.onSongEndCallback = function () {
        // 等场上最后一颗音块飞完再弹结算卡
        setTimeout(function () {
          if (!self.finished) self._finishRound();
        }, Math.round(A.getTravelTime() * 1000) + 450);
      };
    },

    _bindArLifecycle: function () {
      var self = this;
      window.SABER_AR.onActiveChange = function (active) {
        var A = window.SABER_AUDIO;
        if (active) {
          if (self.finished) return;
          if (!A.playing) {
            self.startNewRound();
          } else if (A.paused) {
            A.setPaused(false);
          }
        } else {
          if (A.playing && !A.paused) {
            A.setPaused(true);
          }
        }
      };
    },

    _initSaberCanvas: function () {
      var c = document.getElementById('saber-canvas');
      if (!c) return;
      this.saberCanvas = c;
      this.saberCtx = c.getContext('2d');
      var resize = function () {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        c.width = Math.floor(window.innerWidth * dpr);
        c.height = Math.floor(window.innerHeight * dpr);
      };
      resize();
      window.addEventListener('resize', resize);
    },

    _bindControls: function () {
      var self = this;
      var trackTabs = document.querySelectorAll('[data-track]');
      trackTabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          self.trackKey = tab.getAttribute('data-track');
          trackTabs.forEach(function (b) { b.classList.toggle('active', b === tab); });
          if (window.SABER_AR.isActive()) self.startNewRound();
        });
      });

      var diffTabs = document.querySelectorAll('[data-diff]');
      diffTabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          self.difficulty = tab.getAttribute('data-diff');
          diffTabs.forEach(function (b) { b.classList.toggle('active', b === tab); });
          if (window.SABER_AR.isActive()) self.startNewRound();
        });
      });

      var btnReplay = document.getElementById('btn-replay');
      if (btnReplay) btnReplay.addEventListener('click', function () { self.startNewRound(); });

      var btnRestart = document.getElementById('btn-restart');
      if (btnRestart) btnRestart.addEventListener('click', function () {
        window.SABER_AUDIO.init();
        self.startNewRound();
      });
    },

    startNewRound: function () {
      for (var i = 0; i < this.blocks.length; i++) this.blockGroup.remove(this.blocks[i].mesh);
      this.blocks = [];
      for (var j = 0; j < this.halves.length; j++) this.fxGroup.remove(this.halves[j].mesh);
      this.halves = [];

      this.finished = false;
      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.hitCount = 0;
      this.totalBlocks = 0;
      this._syncScoreHud();

      var modal = document.getElementById('result-modal');
      if (modal) modal.classList.remove('show');

      window.SABER_AUDIO.startSong(this.trackKey, this.difficulty);
    },

    /**
     * 手持手机人体工学输入：
     * 1) 轻划 >= 12px 立即判定挥砍（无需等抬手，零输入延迟！）
     * 2) 既支持直接划过方块，也支持在底部拇指舒适区遥控挥动左/右 3D 光剑（不挡镜头、单手不晃！）
     * 3) 畅爽模式下轻点左/右半屏也能顺畅劈开音块！
     */
    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.hud-bottom') || ev.target.closest('.hud-actions') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate') || ev.target.closest('#result-modal') || ev.target.closest('#reticle-preview')));
      };

      var activeTouch = null;

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !window.SABER_AR.isActive() || self.finished) return;
        window.SABER_AUDIO.init();
        if (!self.hasInteracted) {
          self.hasInteracted = true;
          var ph = document.getElementById('play-hint');
          if (ph) ph.classList.add('faded');
        }
        activeTouch = {
          startX: ev.clientX,
          startY: ev.clientY,
          lastX: ev.clientX,
          lastY: ev.clientY,
          slashedCount: 0,
          whooshed: false
        };
        self._addTrailPoint(ev.clientX, ev.clientY);
      }, { passive: true });

      window.addEventListener('pointermove', function (ev) {
        if (!activeTouch || isUi(ev) || !window.SABER_AR.isActive() || self.finished) return;
        var dxStep = ev.clientX - activeTouch.lastX;
        var dyStep = ev.clientY - activeTouch.lastY;
        if (Math.hypot(dxStep, dyStep) < 5) return;

        var p0 = { x: activeTouch.lastX, y: activeTouch.lastY };
        var p1 = { x: ev.clientX, y: ev.clientY };
        activeTouch.lastX = ev.clientX;
        activeTouch.lastY = ev.clientY;
        self._addTrailPoint(ev.clientX, ev.clientY);

        var totalDx = ev.clientX - activeTouch.startX;
        var totalDy = ev.clientY - activeTouch.startY;
        var totalDist = Math.hypot(totalDx, totalDy);

        if (totalDist >= 12) {
          var ux = totalDx / totalDist;
          var uy = totalDy / totalDist;
          var isRight = activeTouch.startX >= (window.innerWidth || 1) * 0.5;
          var angleRad = Math.atan2(-uy, ux);

          if (!activeTouch.whooshed) {
            activeTouch.whooshed = true;
            window.SABER_AUDIO.playWhoosh(isRight);
            self._swing3DSaber(isRight, angleRad, null);
          }

          var hits = self._evaluateSlash(p0, p1, ux, uy, isRight, angleRad, false);
          activeTouch.slashedCount += hits;
        }
      }, { passive: true });

      var end = function (ev) {
        if (!activeTouch) return;
        var t = activeTouch;
        activeTouch = null;
        if (!window.SABER_AR.isActive() || self.finished) return;

        // 畅爽模式贴心兜底：如果单手握手机只是轻点了一下屏幕 (<12px)，也挥剑劈开该侧当前音块！
        if (t.slashedCount === 0 && self.difficulty === 'casual') {
          var x = ev.clientX || t.startX;
          var y = ev.clientY || t.startY;
          var isRight = x >= (window.innerWidth || 1) * 0.5;
          window.SABER_AUDIO.playWhoosh(isRight);
          self._swing3DSaber(isRight, -Math.PI * 0.5, null);
          self._evaluateSlash({ x: x, y: y }, { x: x, y: y + 10 }, 0, 1, isRight, -Math.PI * 0.5, true);
        }
      };
      window.addEventListener('pointerup', end, { passive: true });
      window.addEventListener('pointercancel', end, { passive: true });
    },

    _addTrailPoint: function (x, y) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var col = x < (window.innerWidth * 0.5) ? '#ff1f71' : '#00f0ff';
      this.trail.push({ x: x * dpr, y: y * dpr, life: 1.0, col: col });
      if (this.trail.length > 20) this.trail.shift();
    },

    _distSegPoint: function (ax, ay, bx, by, px, py) {
      var dx = bx - ax, dy = by - ay;
      var l2 = dx * dx + dy * dy;
      var t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    },

    /**
     * 双重命中判定（兼顾「直接切」与「底部拇指遥控挥剑」）：
     *   A) 屏幕直接命中：刀轨经过音块投影半径内
     *   B) 拇指分区遥控命中：左半屏挥剑可斩断左轨/中轨音块，右半屏挥剑可斩断右轨/中轨音块（不挡镜头、远距离大屏也能百发百中！）
     */
    _evaluateSlash: function (p0, p1, ux, uy, isRightSide, angleRad, isTapFallback) {
      this.blockGroup.updateMatrixWorld(true);
      var wPos = new THREE.Vector3();
      var hits = 0;

      // 优先切离判定框最近的音块
      var candidates = [];
      for (var i = 0; i < this.blocks.length; i++) {
        var b = this.blocks[i];
        // 宽裕的纵深打击区间
        var minZ = this.difficulty === 'casual' ? (HIT_Z - 1.55) : (HIT_Z - 1.15);
        var maxZ = HIT_Z + 0.68;
        if (b.z < minZ || b.z > maxZ) continue;
        candidates.push({ idx: i, block: b, zDist: Math.abs(b.z - HIT_Z) });
      }
      candidates.sort(function (a, b) { return a.zDist - b.zDist; });

      for (var c = 0; c < candidates.length; c++) {
        var item = candidates[c];
        var blk = item.block;
        blk.mesh.getWorldPosition(wPos);
        var sc = window.SABER_AR.worldToScreen(wPos);

        var directHit = sc.visible && this._distSegPoint(p0.x, p0.y, p1.x, p1.y, sc.x, sc.y) <= 105;
        var remoteLaneHit = isRightSide ? (blk.lane >= 1) : (blk.lane <= 1);

        if (!directHit && !remoteLaneHit) continue;

        var req = DIR_VEC[blk.dir];
        var dot = ux * req.x + uy * req.y;
        var dirMatched = blk.dir === 'any' || dot > (this.difficulty === 'pro' ? 0.36 : 0.05);

        // 畅爽模式下绝不因角度微偏而断连击：方向对给 PERFECT 115，微偏/轻点也给 GOOD 75！
        var dirOk = this.difficulty === 'casual' ? true : dirMatched;
        var isPerfect = !isTapFallback && dirMatched && item.zDist < 0.58;

        this._swing3DSaber(blk.lane >= 1, angleRad, blk.mesh.position);
        this._cleaveBlock(blk, sc.visible ? sc.x : p1.x, sc.visible ? sc.y : p1.y, dirOk, isPerfect, angleRad);
        hits++;
        // 单次拇指轻划最多同时斩破同一拍的音块，避免误把后一拍提前切掉
        if (!directHit) break;
      }
      return hits;
    },

    _cleaveBlock: function (b, sx, sy, dirOk, isPerfect, angleRad) {
      var idx = this.blocks.indexOf(b);
      if (idx !== -1) this.blocks.splice(idx, 1);
      this.blockGroup.remove(b.mesh);

      var hex = b.color === 'cyan' ? 0x00f0ff : 0xff1f71;

      if (dirOk) {
        this.combo++;
        this.hitCount++;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        var mul = this.combo >= 16 ? 8 : (this.combo >= 8 ? 4 : (this.combo >= 4 ? 2 : 1));
        var pts = (isPerfect ? 115 : 75) * mul;
        this.score += pts;
        this.hitFrameMat.opacity = 0.98;
        this.cameraShake = isPerfect ? 0.032 : 0.018;

        if (navigator.vibrate) {
          try { navigator.vibrate(isPerfect ? 14 : 8); } catch (e) {}
        }

        window.SABER_AUDIO.playSliceHit(this.combo, isPerfect);
        showJudge(sx, sy, isPerfect ? ('PERFECT +' + pts) : ('GOOD +' + pts), isPerfect ? 'perfect' : 'good');
        this._spawnCutHalves(b.mesh.position, hex, Math.abs(Math.cos(angleRad)) > 0.7);
        this._spawnSparks(b.mesh.position, hex, isPerfect ? 20 : 12);
      } else {
        this.combo = 0;
        window.SABER_AUDIO.playBadCut();
        showJudge(sx, sy, 'BAD CUT', 'bad');
        this._spawnSparks(b.mesh.position, 0xff3b6b, 8);
      }
      this._syncScoreHud();
    },

    _spawnCutHalves: function (pos, hex, isHorizontalCut) {
      var geo = isHorizontalCut ? this.halfGeoH : this.halfGeoV;
      for (var s = -1; s <= 1; s += 2) {
        var mat = new THREE.MeshStandardMaterial({
          color: hex, emissive: 0xffffff, emissiveIntensity: 0.55,
          roughness: 0.18, metalness: 0.45, transparent: true, opacity: 0.96
        });
        var m = new THREE.Mesh(geo, mat);
        m.position.copy(pos);
        if (isHorizontalCut) m.position.y += s * 0.10;
        else m.position.x += s * 0.10;
        this.fxGroup.add(m);
        this.halves.push({
          mesh: m, mat: mat,
          vx: (isHorizontalCut ? (Math.random() - 0.5) * 0.8 : s * 1.5),
          vy: (isHorizontalCut ? s * 1.25 : 0.55) + 0.35,
          vz: 0.7 + Math.random() * 0.5,
          rx: (Math.random() - 0.5) * 12,
          ry: (Math.random() - 0.5) * 12,
          life: 0, maxLife: 0.62
        });
      }
    },

    _spawnSparks: function (pos, hex, count) {
      for (var i = 0; i < count; i++) {
        if (this.sparks.length > 100) break;
        var mat = new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xffffff : hex,
          transparent: true, opacity: 0.96
        });
        var m = new THREE.Mesh(this.sparkGeo, mat);
        m.position.copy(pos);
        var a = Math.random() * Math.PI * 2;
        var spd = 0.9 + Math.random() * 2.1;
        this.fxGroup.add(m);
        this.sparks.push({
          mesh: m, mat: mat,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd + 0.3,
          vz: (Math.random() - 0.25) * 1.3,
          life: 0, maxLife: 0.45 + Math.random() * 0.25
        });
      }
    },

    _spawnBlock: function (spec) {
      var hex = spec.color === 'cyan' ? 0x00f0ff : 0xff1f71;
      var holder = new THREE.Group();

      var sideMat = new THREE.MeshStandardMaterial({
        color: hex, emissive: hex, emissiveIntensity: 0.44, roughness: 0.2, metalness: 0.48
      });
      var frontMat = new THREE.MeshBasicMaterial({
        map: this.faceCache[spec.color + '_' + spec.dir]
      });
      var cube = new THREE.Mesh(this.blockGeo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]);
      holder.add(cube);

      // 空间到达缩圈准星 (Timing Ring)：快到打击面时从 1.9x 收缩贴合到方块边缘！
      var ringMat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var timingRing = new THREE.Mesh(this.timingRingGeo, ringMat);
      timingRing.rotation.z = Math.PI * 0.25;
      timingRing.position.z = 0.20;
      holder.add(timingRing);

      // 柔和霓虹背光晕
      var halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: hex, transparent: true, opacity: 0.42,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      halo.scale.setScalar(0.85);
      holder.add(halo);

      var x = LANE_X[spec.lane];
      var y = ROW_Y[spec.row];
      holder.position.set(x, y, SPAWN_Z);
      cube.rotation.z = Math.PI * 0.5;
      this.blockGroup.add(holder);

      this.totalBlocks++;
      this.blocks.push({
        mesh: holder,
        cube: cube,
        timingRing: timingRing,
        ringMat: ringMat,
        lane: spec.lane,
        row: spec.row,
        color: spec.color,
        dir: spec.dir,
        x: x,
        y: y,
        z: SPAWN_Z,
        age: 0
      });
    },

    _syncScoreHud: function () {
      var sEl = document.getElementById('val-score');
      if (sEl) sEl.textContent = String(this.score);
      var cEl = document.getElementById('val-combo');
      if (cEl) cEl.textContent = String(this.combo);
      var mul = this.combo >= 16 ? 8 : (this.combo >= 8 ? 4 : (this.combo >= 4 ? 2 : 1));
      var mEl = document.getElementById('val-mul');
      if (mEl) {
        mEl.textContent = 'x' + mul;
        mEl.classList.toggle('fever', mul >= 4);
      }
    },

    _finishRound: function () {
      this.finished = true;
      var acc = this.totalBlocks > 0 ? Math.round((this.hitCount / this.totalBlocks) * 100) : 100;
      var grade = acc >= 92 ? 'SS' : (acc >= 82 ? 'S' : (acc >= 68 ? 'A' : 'B'));
      var gEl = document.getElementById('res-grade');
      if (gEl) gEl.textContent = grade;
      var scEl = document.getElementById('res-score');
      if (scEl) scEl.textContent = String(this.score);
      var mcEl = document.getElementById('res-combo');
      if (mcEl) mcEl.textContent = String(this.maxCombo);
      var acEl = document.getElementById('res-acc');
      if (acEl) acEl.textContent = acc + '%';
      var modal = document.getElementById('result-modal');
      if (modal) modal.classList.add('show');
    },

    _update3DSaber: function (sb, dt) {
      if (sb.swingT < 1) {
        sb.swingT = Math.min(1, sb.swingT + dt * 6.8);
        var ease = 1 - Math.pow(1 - sb.swingT, 3);
        sb.holder.rotation.z = sb.fromRotZ + (sb.toRotZ - sb.fromRotZ) * ease;
        sb.holder.rotation.x = sb.fromRotX + (sb.toRotX - sb.fromRotX) * ease;
      } else {
        var restZ = -sb.sideSign * 0.32 + Math.sin(this.time * 3.2) * 0.05;
        var restX = -0.38 + Math.cos(this.time * 3.2) * 0.04 - this.beatPulse * 0.08;
        sb.holder.rotation.z += (restZ - sb.holder.rotation.z) * Math.min(1, dt * 8);
        sb.holder.rotation.x += (restX - sb.holder.rotation.x) * Math.min(1, dt * 8);
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      window.SABER_AR.snapshotCameraRelativePose();
      this._drawSaberTrail(dt);

      var A = window.SABER_AUDIO;
      var active = window.SABER_AR.isActive();

      // 首次进入锚定状态自动开局
      if (active && !A.playing && !this.finished) {
        this.startNewRound();
      }

      this._update3DSaber(this.saberL, dt);
      this._update3DSaber(this.saberR, dt);

      if (!active || A.paused || this.finished) return;

      // 打击震屏反馈回弹
      this.cameraShake *= Math.exp(-dt * 18);
      this.worldContainer.position.set(
        (Math.random() - 0.5) * this.cameraShake,
        (Math.random() - 0.5) * this.cameraShake,
        0
      );

      var progEl = document.getElementById('song-progress-fill');
      if (progEl) progEl.style.width = (A.getProgress() * 100).toFixed(1) + '%';

      // 1. 跑道横格流动与光门/激光束律动
      var travelTime = A.getTravelTime();
      var speed = (HIT_Z - SPAWN_Z) / travelTime;
      var railLen = HIT_Z - SPAWN_Z + 0.5;

      for (var g = 0; g < this.gridBars.length; g++) {
        var bar = this.gridBars[g];
        bar.position.z += speed * dt;
        if (bar.position.z > HIT_Z + 0.3) bar.position.z -= railLen;
      }

      this.beatPulse *= Math.exp(-dt * 8.5);
      this.hitFrameMat.opacity += (0.48 - this.hitFrameMat.opacity) * Math.min(1, dt * 8);
      for (var a = 0; a < this.arches.length; a++) {
        this.arches[a].mat.opacity = this.arches[a].baseOp + this.beatPulse * 0.42;
      }

      // 高连击 Fever 或 Drop 段落点亮演唱会扫射激光
      var feverOn = this.combo >= 8 || this.isDropSection;
      for (var l = 0; l < this.lasers.length; l++) {
        var ls = this.lasers[l];
        var targetOp = feverOn ? (0.18 + this.beatPulse * 0.22) : 0;
        ls.mat.opacity += (targetOp - ls.mat.opacity) * Math.min(1, dt * 5);
        ls.mesh.rotation.z = ls.side * (-0.32 + Math.sin(this.time * 2.6 + ls.phase) * 0.26);
      }

      // 2. 推进音块与空间缩圈准星
      for (var i = this.blocks.length - 1; i >= 0; i--) {
        var b = this.blocks[i];
        b.age += dt;
        b.z += speed * dt;
        b.mesh.position.z = b.z;

        var flipK = Math.min(1, b.age / 0.35);
        b.cube.rotation.z = (1 - Math.pow(flipK, 2)) * (Math.PI * 0.5);

        // 接近打击面 1.6m 内显示缩圈准星，正好在 HIT_Z 缩到 1.0x
        var distToHit = HIT_Z - b.z;
        if (distToHit < 1.6 && distToHit > -0.35) {
          var ringScale = Math.max(0.96, 1.0 + (distToHit / 1.6) * 0.95);
          b.timingRing.scale.setScalar(ringScale);
          b.ringMat.opacity = Math.max(0, 1 - Math.abs(distToHit) / 1.4) * 0.85;
        } else {
          b.ringMat.opacity = 0;
        }

        if (b.z > MISS_Z) {
          this.blockGroup.remove(b.mesh);
          this.blocks.splice(i, 1);
          this.combo = 0;
          this._syncScoreHud();
        }
      }

      // 3. 更新 3D 刀光扇面、裂开半块与火花
      for (var sa = this.slashArcs.length - 1; sa >= 0; sa--) {
        var arc = this.slashArcs[sa];
        arc.life += dt;
        if (arc.life >= arc.maxLife) {
          this.fxGroup.remove(arc.mesh);
          arc.mat.dispose();
          this.slashArcs.splice(sa, 1);
          continue;
        }
        var ap = arc.life / arc.maxLife;
        arc.mesh.scale.setScalar(0.85 + ap * 0.45);
        arc.mat.opacity = (1 - ap) * 0.92;
      }

      for (var h = this.halves.length - 1; h >= 0; h--) {
        var hf = this.halves[h];
        hf.life += dt;
        if (hf.life >= hf.maxLife) {
          this.fxGroup.remove(hf.mesh);
          hf.mat.dispose();
          this.halves.splice(h, 1);
          continue;
        }
        var hp = hf.life / hf.maxLife;
        hf.vy -= 4.4 * dt;
        hf.mesh.position.x += hf.vx * dt;
        hf.mesh.position.y += hf.vy * dt;
        hf.mesh.position.z += hf.vz * dt;
        hf.mesh.rotation.x += hf.rx * dt;
        hf.mesh.rotation.y += hf.ry * dt;
        hf.mat.emissiveIntensity = Math.max(0.2, 0.8 - hp);
        hf.mat.opacity = 1 - hp;
      }

      for (var s = this.sparks.length - 1; s >= 0; s--) {
        var sp = this.sparks[s];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          this.fxGroup.remove(sp.mesh);
          sp.mat.dispose();
          this.sparks.splice(s, 1);
          continue;
        }
        var p = sp.life / sp.maxLife;
        sp.vy -= 3.2 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.mesh.scale.setScalar(1 - p * 0.8);
        sp.mat.opacity = 1 - p;
      }
    },

    _drawSaberTrail: function (dt) {
      var ctx = this.saberCtx;
      if (!ctx || !this.saberCanvas) return;
      ctx.clearRect(0, 0, this.saberCanvas.width, this.saberCanvas.height);

      if (this.trail.length > 1) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (var i = 1; i < this.trail.length; i++) {
          var p0 = this.trail[i - 1];
          var p1 = this.trail[i];
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = p1.col;
          ctx.globalAlpha = p1.life * 0.72;
          ctx.lineWidth = p1.life * 22;
          ctx.shadowColor = p1.col;
          ctx.shadowBlur = 22;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = '#ffffff';
          ctx.globalAlpha = p1.life * 0.96;
          ctx.lineWidth = p1.life * 7;
          ctx.shadowBlur = 0;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      for (var k = this.trail.length - 1; k >= 0; k--) {
        this.trail[k].life -= dt * 5.5;
        if (this.trail[k].life <= 0) this.trail.splice(k, 1);
      }
    }
  });
})();
