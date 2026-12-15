/**
 * AR 光剑切音块 v3 — 硬件音频时钟同步 · 真三维穿块斩击 · 零归零状态机
 * - 修复结算归零：显式五态回合状态机 (idle -> loading -> playing -> ending -> finished)，自然完赛绝不误触发重开清零
 * - 修复光剑朝外挥砍：采用三维向量瞄准解算 (Quaternion.setFromUnitVectors)，剑柄前冲、剑身精准穿过目标音块几何中心向内劈斩
 * - 硬件级音画同步：所有音块 Z 坐标由 AudioBuffer 硬件时钟 (hitTime - songTime) 直接驱动，暂停续玩零漂移
 * - 锚点超稳零震颤：配合 SABER_AR 二阶 1-Euro 级联姿态滤波，并移除舞台整体随机震屏，跑道稳如钉在舞台大屏上
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var UP_VEC = new THREE.Vector3(0, 1, 0);

  var LANE_X = [-0.44, 0.0, 0.44];
  var ROW_Y = [-0.16, 0.22];
  var SPAWN_Z = -4.0;
  var HIT_Z = 0.55;
  var MISS_Z = 1.26;

  var DIR_VEC = {
    up: { x: 0, y: -1, rot: 0 },
    down: { x: 0, y: 1, rot: Math.PI },
    left: { x: -1, y: 0, rot: -Math.PI / 2 },
    right: { x: 1, y: 0, rot: Math.PI / 2 },
    any: { x: 0, y: 1, rot: 0 }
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

    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 16;
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 24;
    ctx.strokeRect(16, 16, 224, 224);

    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.shadowBlur = 0;
    ctx.strokeRect(28, 28, 200, 200);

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

  /** 锐利新月形 3D 等离子剑气贴图（朝向 +X 挥斩弧面） */
  function makeSlashArcTexture(colorHex) {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');
    ctx.translate(128, 128);

    var g = ctx.createRadialGradient(0, 0, 48, 0, 0, 122);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.42, 'rgba(255,255,255,0)');
    g.addColorStop(0.68, colorHex);
    g.addColorStop(0.88, '#ffffff');
    g.addColorStop(1.0, 'rgba(255,255,255,0)');

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 122, -Math.PI * 0.44, Math.PI * 0.44, false);
    ctx.arc(-22, 0, 96, Math.PI * 0.38, -Math.PI * 0.38, true);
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
      this.trackKey = 'canon';
      this.difficulty = 'casual';
      this.roundState = 'idle'; // 'idle' | 'loading' | 'playing' | 'ending' | 'finished'
      this._roundToken = 0;

      this.chart = [];
      this.nextSpawnIdx = 0;
      this.lastBeatIdx = -1;
      this.isDropSection = false;
      this.endingTimer = 0;
      this.endBaseTime = 0;

      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.hitCount = 0;
      this.totalBlocks = 0;
      this.beatPulse = 0;
      this.hasInteracted = false;

      this.blocks = [];
      this.halves = [];
      this.sparks = [];
      this.slashArcs = [];
      this.gridBars = [];
      this.trail = [];
      this.activeTouches = {};
      this.padAimL = { active: false, nx: 0, ny: 0 };
      this.padAimR = { active: false, nx: 0, ny: 0 };

      this._tmpBladeDir = new THREE.Vector3();

      this.glowTex = makeGlowTex();
      this.slashTexCyan = makeSlashArcTexture('rgba(0,240,255,0.92)');
      this.slashTexPink = makeSlashArcTexture('rgba(255,31,113,0.92)');

      this.faceCache = {};
      ['cyan', 'pink'].forEach(function (col) {
        var hex = col === 'cyan' ? '#00f0ff' : '#ff1f71';
        ['up', 'down', 'left', 'right', 'any'].forEach(function (d) {
          self.faceCache[col + '_' + d] = makeBlockFaceTexture(hex, d);
        });
      });

      this.blockGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36);
      this.halfGeo = new THREE.BoxGeometry(0.36, 0.165, 0.36);
      this.sparkGeo = new THREE.OctahedronGeometry(0.04, 0);
      this.timingRingGeo = new THREE.RingGeometry(0.235, 0.26, 4);

      this.worldContainer = new THREE.Group();
      root.add(this.worldContainer);

      // 1. 紧凑稳固的 Moon Rider 3D 霓虹跑道
      this.runwayGroup = new THREE.Group();
      this.worldContainer.add(this.runwayGroup);
      this._buildMoonRiderHighway();

      // 2. 双持向内备战的 3D 悬浮等离子光剑（左粉 #ff1f71 / 右青 #00f0ff）
      this.saberL = this._build3DSaber(0xff1f71, -1);
      this.saberR = this._build3DSaber(0x00f0ff, 1);
      this.worldContainer.add(this.saberL.pivot);
      this.worldContainer.add(this.saberR.pivot);

      // 3. 音块与切割特效容器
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

    getTravelTime: function () {
      return this.difficulty === 'casual' ? 1.72 : 1.40;
    },

    _buildMoonRiderHighway: function () {
      var railLen = HIT_Z - SPAWN_Z + 0.45;
      var centerZ = (HIT_Z + SPAWN_Z) * 0.5;
      var floorY = -0.50;

      var deckMat = new THREE.MeshBasicMaterial({
        color: 0x060814, transparent: true, opacity: 0.64, side: THREE.DoubleSide
      });
      var deck = new THREE.Mesh(new THREE.PlaneGeometry(1.50, railLen), deckMat);
      deck.rotation.x = -Math.PI / 2;
      deck.position.set(0, floorY, centerZ);
      this.runwayGroup.add(deck);

      var pinkMat = new THREE.MeshBasicMaterial({ color: 0xff1f71 });
      var cyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
      var railGeo = new THREE.BoxGeometry(0.03, 0.022, railLen);
      var railL = new THREE.Mesh(railGeo, pinkMat);
      railL.position.set(-0.75, floorY + 0.01, centerZ);
      var railR = new THREE.Mesh(railGeo, cyanMat);
      railR.position.set(0.75, floorY + 0.01, centerZ);
      this.runwayGroup.add(railL);
      this.runwayGroup.add(railR);

      var barGeo = new THREE.PlaneGeometry(1.46, 0.024);
      var barMat = new THREE.MeshBasicMaterial({
        color: 0x8be9ff, transparent: true, opacity: 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      for (var g = 0; g < 9; g++) {
        var bar = new THREE.Mesh(barGeo, barMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(0, floorY + 0.006, SPAWN_Z + (g / 9) * railLen);
        this.runwayGroup.add(bar);
        this.gridBars.push(bar);
      }

      this.arches = [];
      for (var i = 0; i < 5; i++) {
        var az = SPAWN_Z + (i / 4) * (HIT_Z - SPAWN_Z - 0.45);
        var col = i % 2 === 0 ? 0x00f0ff : 0xff1f71;
        var aMat = new THREE.MeshBasicMaterial({
          color: col, transparent: true, opacity: 0.20 + (i / 5) * 0.24,
          blending: THREE.AdditiveBlending
        });
        var arch = new THREE.Group();
        arch.position.set(0, 0.04, az);

        var legL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.30, 0.02), aMat);
        legL.position.set(-0.69, 0.05, 0);
        legL.rotation.z = -0.35;
        var legR = legL.clone();
        legR.position.x = 0.69;
        legR.rotation.z = 0.35;
        arch.add(legL);
        arch.add(legR);
        this.runwayGroup.add(arch);
        this.arches.push({ group: arch, mat: aMat, baseOp: aMat.opacity });
      }

      this.hitFrameMat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.52,
        blending: THREE.AdditiveBlending
      });
      var hf = new THREE.Group();
      hf.position.set(0, -0.02, HIT_Z);
      var hTop = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.018, 0.018), this.hitFrameMat);
      hTop.position.y = 0.54;
      var hBot = hTop.clone();
      hBot.position.y = -0.48;
      var hL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.04, 0.018), this.hitFrameMat);
      hL.position.set(-0.75, 0.03, 0);
      var hR = hL.clone();
      hR.position.x = 0.75;
      hf.add(hTop); hf.add(hBot); hf.add(hL); hf.add(hR);
      this.runwayGroup.add(hf);

      this.lasers = [];
      var laserGeo = new THREE.CylinderGeometry(0.012, 0.026, 3.2, 8);
      for (var l = 0; l < 4; l++) {
        var side = l < 2 ? -1 : 1;
        var lCol = side < 0 ? 0xff1f71 : 0x00f0ff;
        var lMat = new THREE.MeshBasicMaterial({
          color: lCol, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false
        });
        var beam = new THREE.Mesh(laserGeo, lMat);
        beam.position.set(side * (0.98 + (l % 2) * 0.32), 0.65, -1.1 - (l % 2) * 1.2);
        this.runwayGroup.add(beam);
        this.lasers.push({ mesh: beam, mat: lMat, side: side, phase: l * 1.3 });
      }
    },

    /** 构建 3D 悬浮等离子光剑（局部 +Y 轴为剑锋方向，通过三维目标点向量精确解算朝向） */
    _build3DSaber: function (hex, sideSign) {
      var pivot = new THREE.Group();
      var holder = new THREE.Group();
      pivot.add(holder);

      var hilt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.027, 0.23, 12),
        new THREE.MeshStandardMaterial({ color: 0x1c2235, roughness: 0.25, metalness: 0.86 })
      );
      holder.add(hilt);

      var ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.028, 0.024, 12),
        new THREE.MeshBasicMaterial({ color: hex })
      );
      ring.position.y = 0.11;
      holder.add(ring);

      var core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.016, 0.94, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      core.position.y = 0.58;
      holder.add(core);

      var glowMat = new THREE.MeshBasicMaterial({
        color: hex, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      var glow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.044, 0.98, 12),
        glowMat
      );
      glow.position.y = 0.58;
      holder.add(glow);

      // 待机姿态：剑柄位于左右下侧，剑尖朝向跑道内侧前方交叉守备
      var restHilt = new THREE.Vector3(sideSign * 0.54, -0.34, HIT_Z + 0.28);
      var restAim = new THREE.Vector3(sideSign * 0.25, 0.26, HIT_Z - 0.36);

      pivot.position.copy(restHilt);
      var initDir = new THREE.Vector3().subVectors(restAim, restHilt).normalize();
      holder.quaternion.setFromUnitVectors(UP_VEC, initDir);

      return {
        pivot: pivot,
        holder: holder,
        glowMat: glowMat,
        sideSign: sideSign,
        hex: hex,
        restHilt: restHilt,
        restAim: restAim,
        curHilt: restHilt.clone(),
        curAim: restAim.clone(),
        targetCenter: new THREE.Vector3(sideSign * 0.24, 0.02, HIT_Z - 0.04),
        cutVec: new THREE.Vector3(-sideSign * 0.52, -0.85, -0.10).normalize(),
        swingHilt: restHilt.clone(),
        swingStartAim: restAim.clone(),
        swingEndAim: restAim.clone(),
        swingPhase: 2.0
      };
    },

    /**
     * 触发真三维向内穿块挥斩：
     * - 若命中音块 (hitPos 存在)，剑柄前冲贴近，剑身中段精准穿过 hitPos（音块几何中心）沿划动方向一劈为二！
     * - 若为空挥，默认锁定跑道内侧黄金打击点 (±0.24, 0.02, HIT_Z - 0.04) 向内挥砍，绝不朝跑道外侧空挥！
     */
    _swing3DSaber: function (isRight, ux, uy, hitPos) {
      var sb = isRight ? this.saberR : this.saberL;

      var len = Math.hypot(ux, uy);
      if (len < 0.1) {
        // 轻点或无方向时：执行最自然的向内斜劈 (右剑左下斜劈 ↙，左剑右下斜劈 ↘)
        ux = -sb.sideSign * 0.52;
        uy = 0.85;
      } else {
        ux /= len;
        uy /= len;
      }

      if (hitPos) {
        sb.targetCenter.copy(hitPos);
      } else {
        sb.targetCenter.set(sb.sideSign * 0.24, 0.02, HIT_Z - 0.04);
      }

      // 屏幕坐标 (ux 右+, uy 下+) -> 舞台三维切割向量 (X 右+, Y 上+)
      sb.cutVec.set(ux, -uy, -0.10).normalize();

      // 剑柄前冲至距音块中心 ~0.58m 处，使 1.05m 长的等离子剑刃中段扎实贯穿整个音块！
      sb.swingHilt.set(
        sb.targetCenter.x + sb.sideSign * 0.25,
        sb.targetCenter.y - 0.24,
        sb.targetCenter.z + 0.46
      );

      sb.swingStartAim.copy(sb.targetCenter).addScaledVector(sb.cutVec, -0.60);
      sb.swingEndAim.copy(sb.targetCenter).addScaledVector(sb.cutVec, 0.64);
      sb.swingPhase = 0;

      // 在切割中心生成沿挥砍方向对齐的 3D 新月剑气残影
      var angleRad = Math.atan2(-uy, ux);
      var arcMat = new THREE.MeshBasicMaterial({
        map: isRight ? this.slashTexCyan : this.slashTexPink,
        transparent: true, opacity: 0.96,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var arcMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), arcMat);
      arcMesh.position.copy(sb.targetCenter);
      arcMesh.position.z += 0.06;
      arcMesh.rotation.z = angleRad;
      this.fxGroup.add(arcMesh);
      this.slashArcs.push({ mesh: arcMesh, mat: arcMat, life: 0, maxLife: 0.22 });
    },

    _update3DSaber: function (sb, dt) {
      if (sb.swingPhase < 1) {
        // 阶段 1：凌厉穿块挥斩 (~135ms)
        sb.swingPhase = Math.min(1, sb.swingPhase + dt * 7.4);
        var ease = 1 - Math.pow(1 - sb.swingPhase, 2.6);
        var lunge = Math.min(1, sb.swingPhase * 2.8);
        sb.curHilt.lerpVectors(sb.restHilt, sb.swingHilt, lunge);
        sb.curAim.lerpVectors(sb.swingStartAim, sb.swingEndAim, ease);
        sb.glowMat.opacity = 0.88;
      } else if (sb.swingPhase < 2) {
        // 阶段 2：顺滑收剑回防 (~240ms)
        sb.swingPhase = Math.min(2, sb.swingPhase + dt * 4.2);
        var r = sb.swingPhase - 1;
        var rEase = r * r * (3 - 2 * r);
        var idleAimX = sb.restAim.x + Math.sin(this.time * 2.6) * 0.025;
        var idleAimY = sb.restAim.y + Math.cos(this.time * 3.0) * 0.025 + this.beatPulse * 0.05;
        sb.curHilt.lerpVectors(sb.swingHilt, sb.restHilt, rEase);
        sb.curAim.set(
          sb.swingEndAim.x + (idleAimX - sb.swingEndAim.x) * rEase,
          sb.swingEndAim.y + (idleAimY - sb.swingEndAim.y) * rEase,
          sb.swingEndAim.z + (sb.restAim.z - sb.swingEndAim.z) * rEase
        );
        sb.glowMat.opacity = 0.88 - 0.33 * rEase;
      } else {
        // 阶段 3：音乐律动待机守备（若手指正按在左/右空白区，光剑实时跟随拇指微调瞄准）
        var pad = sb.sideSign < 0 ? this.padAimL : this.padAimR;
        sb.curHilt.copy(sb.restHilt);
        if (pad && pad.active) {
          sb.curHilt.x += pad.nx * 0.14;
          sb.curHilt.y += -pad.ny * 0.12;
          sb.curAim.set(
            sb.restAim.x + pad.nx * 0.42,
            sb.restAim.y - pad.ny * 0.36 + this.beatPulse * 0.05,
            sb.restAim.z
          );
          sb.glowMat.opacity = 0.74 + this.beatPulse * 0.14;
        } else {
          sb.curHilt.y += Math.sin(this.time * 3.0 + sb.sideSign) * 0.014;
          sb.curAim.set(
            sb.restAim.x + Math.sin(this.time * 2.6) * 0.025,
            sb.restAim.y + Math.cos(this.time * 3.0) * 0.025 + this.beatPulse * 0.055,
            sb.restAim.z
          );
          sb.glowMat.opacity = 0.55 + this.beatPulse * 0.14;
        }
      }

      sb.pivot.position.copy(sb.curHilt);
      this._tmpBladeDir.subVectors(sb.curAim, sb.curHilt).normalize();
      sb.holder.quaternion.setFromUnitVectors(UP_VEC, this._tmpBladeDir);
    },

    _bindAudioCallbacks: function () {
      var self = this;
      var A = window.SABER_AUDIO;

      A.onEnded = function () {
        // 曲目自然播放完毕：进入收尾态 'ending'，绝不触发重开清零！
        if (self.roundState === 'playing') {
          self.roundState = 'ending';
          self.endingTimer = 0;
          self.endBaseTime = A.getDuration();
        }
      };
    },

    _bindArLifecycle: function () {
      var self = this;
      window.SABER_AR.onActiveChange = function (active) {
        var A = window.SABER_AUDIO;
        if (active) {
          if (self.roundState === 'idle') {
            self.startNewRound();
          } else if (self.roundState === 'playing' && A.playing && A.paused) {
            A.setPaused(false);
          }
        } else {
          if (self.roundState === 'playing' && A.playing && !A.paused) {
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
          window.SABER_AUDIO.init();
          if (window.SABER_AR.isActive()) {
            self.startNewRound();
          } else {
            self.roundState = 'idle';
          }
        });
      });

      var diffTabs = document.querySelectorAll('[data-diff]');
      diffTabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          self.difficulty = tab.getAttribute('data-diff');
          diffTabs.forEach(function (b) { b.classList.toggle('active', b === tab); });
          window.SABER_AUDIO.init();
          if (window.SABER_AR.isActive()) {
            self.startNewRound();
          } else {
            self.roundState = 'idle';
          }
        });
      });

      var btnReplay = document.getElementById('btn-replay');
      if (btnReplay) {
        btnReplay.addEventListener('click', function () {
          window.SABER_AUDIO.init();
          self.startNewRound();
        });
      }

      var btnRestart = document.getElementById('btn-restart');
      if (btnRestart) {
        btnRestart.addEventListener('click', function () {
          window.SABER_AUDIO.init();
          if (window.SABER_AR.isActive()) {
            self.startNewRound();
          } else {
            self.roundState = 'idle';
          }
        });
      }
    },

    startNewRound: function () {
      var self = this;
      var A = window.SABER_AUDIO;

      for (var i = 0; i < this.blocks.length; i++) this.blockGroup.remove(this.blocks[i].mesh);
      this.blocks = [];
      for (var j = 0; j < this.halves.length; j++) {
        this.fxGroup.remove(this.halves[j].mesh);
        this.halves[j].mat.dispose();
      }
      this.halves = [];

      this._roundToken++;
      var token = this._roundToken;

      this.roundState = 'loading';
      this.chart = A.generateBeatmap(this.trackKey, this.difficulty);
      this.nextSpawnIdx = 0;
      this.lastBeatIdx = -1;
      this.isDropSection = false;
      this.endingTimer = 0;

      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.hitCount = 0;
      this.totalBlocks = 0;
      this._syncScoreHud();

      var progEl = document.getElementById('song-progress-fill');
      if (progEl) progEl.style.width = '0%';

      var modal = document.getElementById('result-modal');
      if (modal) modal.classList.remove('show');

      A.startSong(this.trackKey, function () {
        if (token !== self._roundToken) return;
        self.roundState = 'playing';
        if (!window.SABER_AR.isActive()) {
          A.setPaused(true);
        }
      });
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (
          ev.target.closest('.hud-bottom') ||
          ev.target.closest('.hud-actions') ||
          ev.target.closest('.start-overlay') ||
          ev.target.closest('#tap-gate') ||
          ev.target.closest('#result-modal') ||
          ev.target.closest('#reticle-preview')
        ));
      };

      var canSlashNow = function () {
        return window.SABER_AR.isActive() && (self.roundState === 'playing' || self.roundState === 'ending');
      };

      var setPadHighlight = function (isRight, on) {
        var el = document.getElementById(isRight ? 'pad-right' : 'pad-left');
        if (el) el.classList.toggle('active', !!on);
      };

      var spawnPadRipple = function (x, y, isRight) {
        var layer = document.getElementById('fx-layer');
        if (!layer) return;
        var el = document.createElement('div');
        el.className = 'touch-pad-pulse ' + (isRight ? 'cyan' : 'pink');
        el.style.left = Math.round(x) + 'px';
        el.style.top = Math.round(y) + 'px';
        layer.appendChild(el);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 420);
      };

      var updatePadAim = function (t, x, y) {
        var pad = t.isRight ? self.padAimR : self.padAimL;
        pad.active = true;
        pad.nx = Math.max(-1, Math.min(1, (x - t.originX) / 90));
        pad.ny = Math.max(-1, Math.min(1, (y - t.originY) / 90));
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !canSlashNow()) return;
        window.SABER_AUDIO.init();
        if (!self.hasInteracted) {
          self.hasInteracted = true;
          var ph = document.getElementById('play-hint');
          if (ph) ph.classList.add('faded');
        }

        var isRight = ev.clientX >= (window.innerWidth || 1) * 0.5;
        var t = {
          id: ev.pointerId,
          isRight: isRight,
          originX: ev.clientX,
          originY: ev.clientY,
          anchorX: ev.clientX,
          anchorY: ev.clientY,
          lastX: ev.clientX,
          lastY: ev.clientY,
          lastUx: 0,
          lastUy: 0,
          slashedCount: 0,
          whooshed: false,
          lastSwingAt: 0
        };
        self.activeTouches[ev.pointerId] = t;
        updatePadAim(t, ev.clientX, ev.clientY);
        setPadHighlight(isRight, true);
        spawnPadRipple(ev.clientX, ev.clientY, isRight);
        self._addTrailPoint(ev.clientX, ev.clientY, isRight, ev.pointerId);
      }, { passive: true });

      window.addEventListener('pointermove', function (ev) {
        var t = self.activeTouches[ev.pointerId];
        if (!t || !canSlashNow()) return;

        var dxStep = ev.clientX - t.lastX;
        var dyStep = ev.clientY - t.lastY;
        var stepDist = Math.hypot(dxStep, dyStep);
        if (stepDist < 4) return;

        var p0 = { x: t.lastX, y: t.lastY };
        var p1 = { x: ev.clientX, y: ev.clientY };
        t.lastX = ev.clientX;
        t.lastY = ev.clientY;
        updatePadAim(t, ev.clientX, ev.clientY);
        self._addTrailPoint(ev.clientX, ev.clientY, t.isRight, ev.pointerId);

        // 支持空白区不抬手连续挥砍：折返或滑完一挥后自动开启新一记挥斩！
        var nowMs = performance.now();
        var stepUx = dxStep / stepDist;
        var stepUy = dyStep / stepDist;
        var reversed = t.whooshed && (stepUx * t.lastUx + stepUy * t.lastUy < -0.25);
        var segDx = ev.clientX - t.anchorX;
        var segDy = ev.clientY - t.anchorY;
        var segDist = Math.hypot(segDx, segDy);

        if (reversed || (t.whooshed && segDist > 54 && nowMs - t.lastSwingAt > 125)) {
          t.anchorX = p0.x;
          t.anchorY = p0.y;
          t.whooshed = false;
          segDx = ev.clientX - t.anchorX;
          segDy = ev.clientY - t.anchorY;
          segDist = Math.hypot(segDx, segDy);
        }

        if (segDist >= 11) {
          var ux = segDx / segDist;
          var uy = segDy / segDist;
          t.lastUx = ux;
          t.lastUy = uy;

          // 先检测是否命中该侧音块（支持直接划方块，也支持在左/右空白区遥控劈斩！）
          var hits = self._evaluateSlash(p0, p1, ux, uy, t.isRight, false);
          t.slashedCount += hits;

          if (!t.whooshed || hits > 0) {
            if (!t.whooshed) {
              t.whooshed = true;
              t.lastSwingAt = nowMs;
              window.SABER_AUDIO.playWhoosh(t.isRight);
              if (hits === 0) {
                self._swing3DSaber(t.isRight, ux, uy, null);
              }
            }
          }
        }
      }, { passive: true });

      var end = function (ev) {
        var t = self.activeTouches[ev.pointerId];
        if (!t) return;
        delete self.activeTouches[ev.pointerId];

        // 检查同侧是否还有其他手指按着
        var sideStillDown = false;
        var keys = Object.keys(self.activeTouches);
        for (var k = 0; k < keys.length; k++) {
          if (self.activeTouches[keys[k]].isRight === t.isRight) sideStillDown = true;
        }
        if (!sideStillDown) {
          var pad = t.isRight ? self.padAimR : self.padAimL;
          pad.active = false;
          pad.nx = 0;
          pad.ny = 0;
          setPadHighlight(t.isRight, false);
        }

        if (!canSlashNow()) return;

        // 左右空白区轻点兜底：未触发滑斩时，轻触左/右半屏即刻挥动对应光剑向内劈斩！
        if (t.slashedCount === 0 && !t.whooshed) {
          var x = ev.clientX || t.originX;
          var y = ev.clientY || t.originY;
          var tapUx = t.isRight ? -0.52 : 0.52;
          var tapUy = 0.85;
          window.SABER_AUDIO.playWhoosh(t.isRight);
          var hits = self._evaluateSlash({ x: x, y: y }, { x: x + tapUx * 12, y: y + tapUy * 12 }, tapUx, tapUy, t.isRight, true);
          if (hits === 0) {
            self._swing3DSaber(t.isRight, tapUx, tapUy, null);
          }
        }
      };
      window.addEventListener('pointerup', end, { passive: true });
      window.addEventListener('pointercancel', end, { passive: true });
    },

    _addTrailPoint: function (x, y, isRight, pid) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var rightSide = (typeof isRight === 'boolean') ? isRight : (x >= (window.innerWidth * 0.5));
      var col = rightSide ? '#00f0ff' : '#ff1f71';
      this.trail.push({ x: x * dpr, y: y * dpr, life: 1.0, col: col, pid: pid });
      if (this.trail.length > 36) this.trail.shift();
    },

    _distSegPoint: function (ax, ay, bx, by, px, py) {
      var dx = bx - ax, dy = by - ay;
      var l2 = dx * dx + dy * dy;
      var t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    },

    _evaluateSlash: function (p0, p1, ux, uy, isRightSide, isTapFallback) {
      this.blockGroup.updateMatrixWorld(true);
      var wPos = new THREE.Vector3();
      var hits = 0;

      var minZ = this.difficulty === 'casual' ? (HIT_Z - 1.85) : (HIT_Z - 1.28);
      var maxZ = HIT_Z + 0.85;

      var candidates = [];
      for (var i = 0; i < this.blocks.length; i++) {
        var b = this.blocks[i];
        if (b.z < minZ || b.z > maxZ) continue;
        candidates.push({ block: b, zDist: Math.abs(b.z - HIT_Z) });
      }
      candidates.sort(function (a, b) { return a.zDist - b.zDist; });

      for (var c = 0; c < candidates.length; c++) {
        var item = candidates[c];
        var blk = item.block;
        blk.mesh.getWorldPosition(wPos);
        var sc = window.SABER_AR.worldToScreen(wPos);

        var directHit = sc.visible && this._distSegPoint(p0.x, p0.y, p1.x, p1.y, sc.x, sc.y) <= 108;
        var remoteLaneHit = isRightSide
          ? (blk.lane === 2 || (blk.lane === 1 && blk.color === 'cyan'))
          : (blk.lane === 0 || (blk.lane === 1 && blk.color === 'pink'));

        if (!directHit && !remoteLaneHit) continue;

        var req = DIR_VEC[blk.dir];
        var dot = ux * req.x + uy * req.y;
        var dirMatched = blk.dir === 'any' || dot > (this.difficulty === 'pro' ? 0.36 : 0.05);

        var dirOk = this.difficulty === 'casual' ? true : dirMatched;
        var isPerfect = !isTapFallback && dirMatched && item.zDist < 0.56;

        // 严格使用对应颜色的光剑精准穿过该音块三维中心！
        var useRightSaber = (blk.color === 'cyan');
        this._swing3DSaber(useRightSaber, ux, uy, blk.mesh.position);
        this._cleaveBlock(blk, sc.visible ? sc.x : p1.x, sc.visible ? sc.y : p1.y, dirOk, isPerfect, ux, uy);
        hits++;

        if (!directHit) break;
      }
      return hits;
    },

    _cleaveBlock: function (b, sx, sy, dirOk, isPerfect, ux, uy) {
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

        if (navigator.vibrate) {
          try { navigator.vibrate(isPerfect ? 14 : 8); } catch (e) {}
        }

        window.SABER_AUDIO.playSliceHit(this.combo, isPerfect);
        showJudge(sx, sy, isPerfect ? ('PERFECT +' + pts) : ('GOOD +' + pts), isPerfect ? 'perfect' : 'good');
        this._spawnCutHalves(b.mesh.position, hex, ux, uy);
        this._spawnSparks(b.mesh.position, hex, isPerfect ? 20 : 12);
      } else {
        this.combo = 0;
        window.SABER_AUDIO.playBadCut();
        showJudge(sx, sy, 'BAD CUT', 'bad');
        this._spawnSparks(b.mesh.position, 0xff3b6b, 8);
      }
      this._syncScoreHud();
    },

    /** 沿挥剑切面精确一分为二，切口炽白发光并垂直刀路弹飞 */
    _spawnCutHalves: function (pos, hex, ux, uy) {
      var slashAngle = Math.atan2(-uy, ux);
      var nx = -Math.sin(slashAngle);
      var ny = Math.cos(slashAngle);

      for (var s = -1; s <= 1; s += 2) {
        var mat = new THREE.MeshStandardMaterial({
          color: hex, emissive: 0xffffff, emissiveIntensity: 0.65,
          roughness: 0.18, metalness: 0.45, transparent: true, opacity: 0.96
        });
        var m = new THREE.Mesh(this.halfGeo, mat);
        m.position.set(pos.x + nx * s * 0.09, pos.y + ny * s * 0.09, pos.z);
        m.rotation.z = slashAngle;
        this.fxGroup.add(m);
        this.halves.push({
          mesh: m, mat: mat,
          vx: nx * s * 1.45 + (Math.random() - 0.5) * 0.25,
          vy: ny * s * 1.35 + 0.45,
          vz: 0.55 + Math.random() * 0.45,
          rx: (Math.random() - 0.5) * 10,
          ry: (Math.random() - 0.5) * 10,
          life: 0, maxLife: 0.58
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
        var spd = 0.85 + Math.random() * 2.0;
        this.fxGroup.add(m);
        this.sparks.push({
          mesh: m, mat: mat,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd + 0.28,
          vz: (Math.random() - 0.25) * 1.2,
          life: 0, maxLife: 0.44 + Math.random() * 0.22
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

      var ringMat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var timingRing = new THREE.Mesh(this.timingRingGeo, ringMat);
      timingRing.rotation.z = Math.PI * 0.25;
      timingRing.position.z = 0.19;
      holder.add(timingRing);

      var halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: hex, transparent: true, opacity: 0.42,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      halo.scale.setScalar(0.82);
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
        hitTime: spec.hitTime,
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
      if (this.roundState === 'finished') return;
      this.roundState = 'finished';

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

      var progEl = document.getElementById('song-progress-fill');
      if (progEl) progEl.style.width = '100%';

      var modal = document.getElementById('result-modal');
      if (modal) modal.classList.add('show');
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;

      // 1. 每帧执行 AR 二阶 1-Euro 级联防抖滤波
      window.SABER_AR.updatePoseFilter(dt);
      this._drawSaberTrail(dt);

      var A = window.SABER_AUDIO;
      var active = window.SABER_AR.isActive();

      // 仅在真正处于未开局 'idle' 状态时自动启动第一局（完赛后绝不误触发清零！）
      if (active && this.roundState === 'idle') {
        this.startNewRound();
      }

      this._update3DSaber(this.saberL, dt);
      this._update3DSaber(this.saberR, dt);

      // 持续更新场上残留刀光、碎块与火花动画
      this._updateEffects(dt);

      if (!active || this.roundState === 'idle' || this.roundState === 'loading' || this.roundState === 'finished') {
        return;
      }
      if (this.roundState === 'playing' && A.paused) {
        return;
      }

      // 2. 读取精确硬件音频时钟（收尾阶段平滑延续虚拟时钟）
      var songTime;
      if (this.roundState === 'ending') {
        this.endingTimer += dt;
        songTime = this.endBaseTime + this.endingTimer;
      } else {
        songTime = A.getSongTime();
      }

      var dur = Math.max(1, A.getDuration());
      var progEl = document.getElementById('song-progress-fill');
      if (progEl) progEl.style.width = Math.min(100, (songTime / dur) * 100).toFixed(1) + '%';

      // 3. 根据 BPM 计算精确节拍脉冲与高潮段落激光秀
      var tr = A.getTrack();
      var beatSec = 60 / tr.bpm;
      var beatIdx = Math.floor(songTime / beatSec);
      if (beatIdx > this.lastBeatIdx) {
        this.lastBeatIdx = beatIdx;
        var bar = Math.floor(beatIdx / 4);
        this.isDropSection = (bar >= tr.dropStartBar && bar < tr.dropEndBar);
        this.beatPulse = this.isDropSection ? 1.2 : 0.82;
      }

      var travelTime = this.getTravelTime();
      var spanZ = HIT_Z - SPAWN_Z;
      var speed = spanZ / travelTime;
      var railLen = spanZ + 0.45;

      for (var g = 0; g < this.gridBars.length; g++) {
        var barMesh = this.gridBars[g];
        barMesh.position.z += speed * dt;
        if (barMesh.position.z > HIT_Z + 0.25) barMesh.position.z -= railLen;
      }

      this.beatPulse *= Math.exp(-dt * 8.5);
      this.hitFrameMat.opacity += (0.48 - this.hitFrameMat.opacity) * Math.min(1, dt * 8);
      for (var a = 0; a < this.arches.length; a++) {
        this.arches[a].mat.opacity = this.arches[a].baseOp + this.beatPulse * 0.40;
      }

      var feverOn = this.combo >= 8 || this.isDropSection;
      for (var l = 0; l < this.lasers.length; l++) {
        var ls = this.lasers[l];
        var targetOp = feverOn ? (0.18 + this.beatPulse * 0.22) : 0;
        ls.mat.opacity += (targetOp - ls.mat.opacity) * Math.min(1, dt * 5);
        ls.mesh.rotation.z = ls.side * (-0.30 + Math.sin(this.time * 2.6 + ls.phase) * 0.24);
      }

      // 4. 按音频硬件时钟提前 travelTime 精确刷出谱面音块
      while (this.nextSpawnIdx < this.chart.length) {
        var note = this.chart[this.nextSpawnIdx];
        if (note.hitTime - songTime <= travelTime) {
          this._spawnBlock(note);
          this.nextSpawnIdx++;
        } else {
          break;
        }
      }

      // 5. 由 (hitTime - songTime) 直接锁定每颗音块空间 Z 位置（零累积误差）
      for (var i = this.blocks.length - 1; i >= 0; i--) {
        var b = this.blocks[i];
        b.age += dt;
        b.z = HIT_Z - ((b.hitTime - songTime) / travelTime) * spanZ;
        b.mesh.position.z = b.z;

        var flipK = Math.min(1, b.age / 0.34);
        b.cube.rotation.z = (1 - flipK * flipK) * (Math.PI * 0.5);

        var distToHit = HIT_Z - b.z;
        if (distToHit < 1.5 && distToHit > -0.35) {
          var ringScale = Math.max(0.96, 1.0 + (distToHit / 1.5) * 0.92);
          b.timingRing.scale.setScalar(ringScale);
          b.ringMat.opacity = Math.max(0, 1 - Math.abs(distToHit) / 1.35) * 0.85;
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

      // 6. 收尾态检查：场上音块全部清空后正式弹出结算卡（分数完整保留）
      if (this.roundState === 'ending') {
        if ((this.blocks.length === 0 && this.endingTimer >= 0.45) || this.endingTimer >= 2.2) {
          this._finishRound();
        }
      }
    },

    _updateEffects: function (dt) {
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
        arc.mesh.scale.setScalar(0.84 + ap * 0.46);
        arc.mat.opacity = (1 - ap) * 0.94;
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
        hf.vy -= 4.2 * dt;
        hf.mesh.position.x += hf.vx * dt;
        hf.mesh.position.y += hf.vy * dt;
        hf.mesh.position.z += hf.vz * dt;
        hf.mesh.rotation.x += hf.rx * dt;
        hf.mesh.rotation.y += hf.ry * dt;
        hf.mat.emissiveIntensity = Math.max(0.18, 0.78 - hp);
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
          if (p0.pid !== p1.pid) continue;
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
