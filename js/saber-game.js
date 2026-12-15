/**
 * AR 光剑切音块 · BEAT SABER AR 核心玩法引擎
 * - 3D 霓虹纵深跑道与节奏光门（随 118/132 BPM 鼓点律动脉冲）
 * - 方向箭头霓虹音块（▲ ▼ ◄ ► ●）精准踩拍迎面飞来
 * - 手指划出双核发光光剑刀轨，劈中音块瞬间物理裂成两半飞溅 + 霓虹火花 + 完美连击评分结算
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;

  var LANE_X = [-0.48, 0.0, 0.48];
  var ROW_Y = [-0.24, 0.24];
  var SPAWN_Z = -5.0;
  var HIT_Z = 0.55;
  var MISS_Z = 1.25;
  var SONG_DURATION = 45.0; // 45 秒一局完整燃曲体验

  // 箭头方向对应的屏幕滑动向量（屏幕 Y 向下为正）
  var DIR_VEC = {
    up: { x: 0, y: -1, rot: 0 },
    down: { x: 0, y: 1, rot: Math.PI },
    left: { x: -1, y: 0, rot: -Math.PI / 2 },
    right: { x: 1, y: 0, rot: Math.PI / 2 },
    any: { x: 0, y: 0, rot: 0 }
  };

  // 编排好的动感谱面乐段（每次按节拍轮流组合，节奏清晰好上手又带感）
  var PATTERNS = [
    [
      { lane: 0, row: 0, color: 'pink', dir: 'down' },
      { lane: 2, row: 0, color: 'cyan', dir: 'down' },
      { lane: 0, row: 1, color: 'pink', dir: 'up' },
      { lane: 2, row: 1, color: 'cyan', dir: 'up' }
    ],
    [
      { lane: 1, row: 1, color: 'cyan', dir: 'right' },
      { lane: 2, row: 0, color: 'pink', dir: 'down' },
      { lane: 1, row: 1, color: 'pink', dir: 'left' },
      { lane: 0, row: 0, color: 'cyan', dir: 'down' }
    ],
    [
      { lane: 0, row: 0, color: 'pink', dir: 'right' },
      { lane: 1, row: 0, color: 'cyan', dir: 'up' },
      { lane: 2, row: 1, color: 'cyan', dir: 'left' },
      { lane: 1, row: 1, color: 'pink', dir: 'any' }
    ],
    [
      { lane: 2, row: 1, color: 'cyan', dir: 'down' },
      { lane: 0, row: 1, color: 'pink', dir: 'down' },
      { lane: 1, row: 0, color: 'cyan', dir: 'up' },
      { lane: 1, row: 1, color: 'pink', dir: 'any' }
    ]
  ];

  /** 生成高清霓虹箭头音块正面贴图 */
  function makeBlockFaceTexture(colorHex, dir) {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');

    // 深色金属底 + 霓虹内发光边框
    var bg = ctx.createLinearGradient(0, 0, 256, 256);
    bg.addColorStop(0, colorHex === '#00f0ff' ? '#073b4c' : '#4a0726');
    bg.addColorStop(1, '#080a16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 18;
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 24;
    ctx.strokeRect(16, 16, 224, 224);

    // 绘制极清晰的方向箭头或任意切圆点
    ctx.save();
    ctx.translate(128, 128);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 18;

    if (dir === 'any') {
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.rotate(DIR_VEC[dir].rot);
      ctx.beginPath();
      ctx.moveTo(0, -68);
      ctx.lineTo(62, 18);
      ctx.lineTo(28, 18);
      ctx.lineTo(28, 56);
      ctx.lineTo(-28, 56);
      ctx.lineTo(-28, 18);
      ctx.lineTo(-62, 18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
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
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 620);
  }

  AFRAME.registerComponent('ar-beat-saber', {
    init: function () {
      var root = this.el.object3D;
      this.bpm = 118;
      this.travelTime = 1.45; // 音块从深处飞到打击面的时间（秒）
      this.songTime = 0;
      this.stepAccum = 0;
      this.stepIndex = 0;
      this.patternIdx = 0;
      this.patternStep = 0;
      this.finished = false;

      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.hitCount = 0;
      this.totalBlocks = 0;
      this.beatPulse = 0;
      this.hasSwiped = false;

      this.blocks = [];
      this.halves = [];
      this.sparks = [];
      this.trail = [];
      this.isSwiping = false;
      this.lastPt = null;
      this.lastWhooshAt = 0;

      // 预缓存 10 种音块贴图（青/红 × 5 方向）
      this.faceCache = {};
      var self = this;
      ['cyan', 'pink'].forEach(function (col) {
        var hex = col === 'cyan' ? '#00f0ff' : '#ff1f71';
        ['up', 'down', 'left', 'right', 'any'].forEach(function (d) {
          self.faceCache[col + '_' + d] = makeBlockFaceTexture(hex, d);
        });
      });

      this.blockGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
      this.halfGeoH = new THREE.BoxGeometry(0.32, 0.15, 0.32);
      this.halfGeoV = new THREE.BoxGeometry(0.15, 0.32, 0.32);
      this.sparkGeo = new THREE.OctahedronGeometry(0.036, 0);

      // 1. 构建 3D 霓虹纵深跑道与打击判定框
      this.runwayGroup = new THREE.Group();
      root.add(this.runwayGroup);
      this._buildRunway();

      // 2. 音块与切割特效容器
      this.blockGroup = new THREE.Group();
      root.add(this.blockGroup);
      this.fxGroup = new THREE.Group();
      root.add(this.fxGroup);

      // 3. 初始化 2D 发光光剑刀轨画布
      this._initSaberCanvas();
      this._bindPointer();
      this._bindControls();
    },

    _buildRunway: function () {
      var railLen = HIT_Z - SPAWN_Z + 0.4;
      var railCenterZ = (HIT_Z + SPAWN_Z) * 0.5;
      var railY = -0.54;

      var cyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.85 });
      var pinkMat = new THREE.MeshBasicMaterial({ color: 0xff1f71, transparent: true, opacity: 0.85 });
      var gridMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14 });

      // 左右霓虹主轨道
      var railGeo = new THREE.BoxGeometry(0.025, 0.018, railLen);
      var railL = new THREE.Mesh(railGeo, pinkMat);
      railL.position.set(-0.78, railY, railCenterZ);
      var railR = new THREE.Mesh(railGeo, cyanMat);
      railR.position.set(0.78, railY, railCenterZ);
      this.runwayGroup.add(railL);
      this.runwayGroup.add(railR);

      // 中央 2 条车道分隔细线
      var subGeo = new THREE.BoxGeometry(0.008, 0.006, railLen);
      for (var s = -1; s <= 1; s += 2) {
        var sub = new THREE.Mesh(subGeo, gridMat);
        sub.position.set(s * 0.24, railY, railCenterZ);
        this.runwayGroup.add(sub);
      }

      // 5 道随鼓点脉动的深邃霓虹光门
      this.arches = [];
      for (var i = 0; i < 5; i++) {
        var az = SPAWN_Z + (i / 4) * (HIT_Z - SPAWN_Z - 0.6);
        var aMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x00f0ff : 0xff1f71,
          transparent: true,
          opacity: 0.22 + (i / 5) * 0.2
        });
        var arch = new THREE.Group();
        arch.position.set(0, 0, az);
        var topBar = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.016, 0.016), aMat);
        topBar.position.y = 0.62;
        var postL = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1.16, 0.016), aMat);
        postL.position.set(-0.82, 0.04, 0);
        var postR = postL.clone();
        postR.position.x = 0.82;
        arch.add(topBar); arch.add(postL); arch.add(postR);
        this.runwayGroup.add(arch);
        this.arches.push({ group: arch, mat: aMat, baseOpacity: aMat.opacity });
      }

      // 打击判定面发光线框 (z = HIT_Z)
      this.hitFrameMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.52 });
      var hitFrame = new THREE.Group();
      hitFrame.position.set(0, 0, HIT_Z);
      var hbTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.016, 0.016), this.hitFrameMat);
      hbTop.position.y = 0.56;
      var hbBot = hbTop.clone(); hbBot.position.y = -0.54;
      var hbL = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1.12, 0.016), this.hitFrameMat);
      hbL.position.set(-0.78, 0.01, 0);
      var hbR = hbL.clone(); hbR.position.x = 0.78;
      hitFrame.add(hbTop); hitFrame.add(hbBot); hitFrame.add(hbL); hitFrame.add(hbR);
      this.runwayGroup.add(hitFrame);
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
      var tabs = document.querySelectorAll('[data-speed]');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          var spd = tab.getAttribute('data-speed');
          self.bpm = spd === 'fast' ? 132 : 118;
          self.travelTime = spd === 'fast' ? 1.25 : 1.45;
          tabs.forEach(function (b) { b.classList.toggle('active', b === tab); });
          self.resetRound();
        });
      });

      var btnReplay = document.getElementById('btn-replay');
      if (btnReplay) {
        btnReplay.addEventListener('click', function () {
          self.resetRound();
        });
      }
      var btnRestart = document.getElementById('btn-restart');
      if (btnRestart) {
        btnRestart.addEventListener('click', function () {
          window.SABER_AUDIO.init();
          self.resetRound();
        });
      }
    },

    resetRound: function () {
      // 清空场上残留音块与碎片
      for (var i = 0; i < this.blocks.length; i++) this.blockGroup.remove(this.blocks[i].mesh);
      this.blocks = [];
      for (var j = 0; j < this.halves.length; j++) this.fxGroup.remove(this.halves[j].mesh);
      this.halves = [];
      this.songTime = 0;
      this.stepAccum = 0;
      this.stepIndex = 0;
      this.patternIdx = 0;
      this.patternStep = 0;
      this.finished = false;
      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.hitCount = 0;
      this.totalBlocks = 0;
      this._syncScoreHud();
      var modal = document.getElementById('result-modal');
      if (modal) modal.classList.remove('show');
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.mode-bar') || ev.target.closest('.hud-actions') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate') || ev.target.closest('#result-modal') || ev.target.closest('#reticle-preview')));
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !window.SABER_AR.isActive() || self.finished) return;
        window.SABER_AUDIO.init();
        if (!self.hasSwiped) {
          self.hasSwiped = true;
          var ph = document.getElementById('play-hint');
          if (ph) ph.classList.add('faded');
        }
        self.isSwiping = true;
        self.lastPt = { x: ev.clientX, y: ev.clientY };
        self._addTrailPoint(ev.clientX, ev.clientY);
      }, { passive: true });

      window.addEventListener('pointermove', function (ev) {
        if (!self.isSwiping || isUi(ev) || !window.SABER_AR.isActive() || self.finished) return;
        var p0 = self.lastPt;
        var p1 = { x: ev.clientX, y: ev.clientY };
        var dx = p1.x - p0.x;
        var dy = p1.y - p0.y;
        var dist = Math.hypot(dx, dy);
        if (dist < 6) return;

        self.lastPt = p1;
        self._addTrailPoint(p1.x, p1.y);

        var now = performance.now();
        if (dist > 28 && now - self.lastWhooshAt > 180) {
          self.lastWhooshAt = now;
          window.SABER_AUDIO.playWhoosh();
        }
        self._checkSliceSegment(p0, p1, dx / dist, dy / dist);
      }, { passive: true });

      var end = function () {
        self.isSwiping = false;
        self.lastPt = null;
      };
      window.addEventListener('pointerup', end, { passive: true });
      window.addEventListener('pointercancel', end, { passive: true });
    },

    _addTrailPoint: function (x, y) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var col = x < (window.innerWidth * 0.5) ? '#ff1f71' : '#00f0ff';
      this.trail.push({ x: x * dpr, y: y * dpr, life: 1.0, col: col });
      if (this.trail.length > 22) this.trail.shift();
    },

    /** 线段到点的最短距离（判断光剑刀轨是否切过音块投影中心） */
    _distSegPoint: function (ax, ay, bx, by, px, py) {
      var dx = bx - ax, dy = by - ay;
      var l2 = dx * dx + dy * dy;
      var t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    },

    _checkSliceSegment: function (p0, p1, ux, uy) {
      this.blockGroup.updateMatrixWorld(true);
      var wPos = new THREE.Vector3();

      for (var i = this.blocks.length - 1; i >= 0; i--) {
        var b = this.blocks[i];
        // 宽容纵深判定窗口：接近判定框前后均可切中，手感跟手不卡顿
        if (b.z < HIT_Z - 1.15 || b.z > HIT_Z + 0.62) continue;

        b.mesh.getWorldPosition(wPos);
        var sc = window.SABER_AR.worldToScreen(wPos);
        if (!sc.visible) continue;

        var d = this._distSegPoint(p0.x, p0.y, p1.x, p1.y, sc.x, sc.y);
        if (d > 78) continue;

        // 校验挥剑方向是否匹配方块箭头
        var req = DIR_VEC[b.dir];
        var dirOk = b.dir === 'any' || (ux * req.x + uy * req.y > 0.34);

        this._cleaveBlock(i, sc.x, sc.y, dirOk, Math.abs(ux) > Math.abs(uy));
      }
    },

    _cleaveBlock: function (idx, sx, sy, dirOk, isHorizontalCut) {
      var b = this.blocks[idx];
      this.blocks.splice(idx, 1);
      this.blockGroup.remove(b.mesh);

      var hex = b.color === 'cyan' ? 0x00f0ff : 0xff1f71;
      var zErr = Math.abs(b.z - HIT_Z);

      if (dirOk) {
        this.combo++;
        this.hitCount++;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        var mul = this.combo >= 16 ? 8 : (this.combo >= 8 ? 4 : (this.combo >= 4 ? 2 : 1));
        var isPerfect = zErr < 0.42;
        this.score += (isPerfect ? 120 : 80) * mul;
        this.hitFrameMat.opacity = 0.95;

        window.SABER_AUDIO.playSliceHit(this.combo, isPerfect);
        showJudge(sx, sy, isPerfect ? 'PERFECT' : 'GOOD', isPerfect ? 'perfect' : 'good');
        this._spawnCutHalves(b.mesh.position, hex, isHorizontalCut);
        this._spawnSparks(b.mesh.position, hex, 16);
      } else {
        this.combo = 0;
        window.SABER_AUDIO.playBadCut();
        showJudge(sx, sy, 'WRONG DIR', 'bad');
        this._spawnSparks(b.mesh.position, 0xff3b6b, 8);
      }
      this._syncScoreHud();
    },

    /** 真实 3D 一刀两断：生成两半发光切块向两侧翻滚飞散 */
    _spawnCutHalves: function (pos, hex, isHorizontalCut) {
      var geo = isHorizontalCut ? this.halfGeoH : this.halfGeoV;
      for (var s = -1; s <= 1; s += 2) {
        var mat = new THREE.MeshStandardMaterial({
          color: hex, emissive: hex, emissiveIntensity: 0.72,
          roughness: 0.2, metalness: 0.4, transparent: true, opacity: 0.95
        });
        var m = new THREE.Mesh(geo, mat);
        m.position.copy(pos);
        if (isHorizontalCut) m.position.y += s * 0.09;
        else m.position.x += s * 0.09;
        this.fxGroup.add(m);
        this.halves.push({
          mesh: m, mat: mat,
          vx: (isHorizontalCut ? (Math.random() - 0.5) * 0.7 : s * 1.35),
          vy: (isHorizontalCut ? s * 1.15 : 0.45) + 0.3,
          vz: 0.6 + Math.random() * 0.5,
          rx: (Math.random() - 0.5) * 10,
          ry: (Math.random() - 0.5) * 10,
          life: 0, maxLife: 0.65
        });
      }
    },

    _spawnSparks: function (pos, hex, count) {
      for (var i = 0; i < count; i++) {
        if (this.sparks.length > 90) break;
        var mat = new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xffffff : hex,
          transparent: true, opacity: 0.95
        });
        var m = new THREE.Mesh(this.sparkGeo, mat);
        m.position.copy(pos);
        var a = Math.random() * Math.PI * 2;
        var spd = 0.8 + Math.random() * 1.8;
        this.fxGroup.add(m);
        this.sparks.push({
          mesh: m, mat: mat,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd + 0.25,
          vz: (Math.random() - 0.3) * 1.2,
          life: 0, maxLife: 0.48 + Math.random() * 0.25
        });
      }
    },

    _spawnBlock: function (spec) {
      var hex = spec.color === 'cyan' ? 0x00f0ff : 0xff1f71;
      var sideMat = new THREE.MeshStandardMaterial({
        color: hex, emissive: hex, emissiveIntensity: 0.38, roughness: 0.22, metalness: 0.45
      });
      var frontMat = new THREE.MeshBasicMaterial({
        map: this.faceCache[spec.color + '_' + spec.dir]
      });
      // BoxGeometry 6 个面中索引 4 是 +Z（面向观众的正面）
      var mats = [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat];
      var mesh = new THREE.Mesh(this.blockGeo, mats);
      var x = LANE_X[spec.lane];
      var y = ROW_Y[spec.row];
      mesh.position.set(x, y, SPAWN_Z);
      mesh.rotation.z = Math.PI * 0.5;
      this.blockGroup.add(mesh);

      this.totalBlocks++;
      this.blocks.push({
        mesh: mesh,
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
      if (cEl) cEl.textContent = this.combo > 0 ? ('x' + this.combo) : '0';
    },

    _finishRound: function () {
      this.finished = true;
      var acc = this.totalBlocks > 0 ? Math.round((this.hitCount / this.totalBlocks) * 100) : 100;
      var grade = acc >= 88 ? 'S' : (acc >= 70 ? 'A' : (acc >= 50 ? 'B' : 'C'));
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

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this._drawSaberTrail(dt);

      if (!window.SABER_AR.isActive() || this.finished) return;

      // 1. 曲目计时与 16 分音符步进伴奏 + 谱面生成
      this.songTime += dt;
      var progEl = document.getElementById('song-progress-fill');
      if (progEl) progEl.style.width = Math.min(100, (this.songTime / SONG_DURATION) * 100).toFixed(1) + '%';

      var stepDur = 60 / this.bpm / 4; // 16th note
      this.stepAccum += dt;
      while (this.stepAccum >= stepDur) {
        this.stepAccum -= stepDur;
        window.SABER_AUDIO.playBeatStep(this.stepIndex);

        if (this.stepIndex % 4 === 0) {
          this.beatPulse = 1.0;
          // 曲目最后 2 秒停止生成新块，等待收尾结算
          if (this.songTime < SONG_DURATION - 2.2) {
            // 每 2 拍（每 8 步）或高潮段每拍生成音块
            var dense = this.songTime > 16 && this.songTime < 34;
            if (dense || this.stepIndex % 8 === 0) {
              var pat = PATTERNS[this.patternIdx % PATTERNS.length];
              this._spawnBlock(pat[this.patternStep % pat.length]);
              this.patternStep++;
              if (this.patternStep >= pat.length) {
                this.patternStep = 0;
                this.patternIdx++;
              }
            }
          }
        }
        this.stepIndex++;
      }

      if (this.songTime >= SONG_DURATION && this.blocks.length === 0) {
        this._finishRound();
        return;
      }

      // 2. 跑道光门随鼓点呼吸脉冲
      this.beatPulse *= Math.exp(-dt * 9);
      this.hitFrameMat.opacity += (0.45 - this.hitFrameMat.opacity) * Math.min(1, dt * 8);
      for (var a = 0; a < this.arches.length; a++) {
        this.arches[a].mat.opacity = this.arches[a].baseOpacity + this.beatPulse * 0.45;
      }

      // 3. 推进迎面飞来的音块
      var speed = (HIT_Z - SPAWN_Z) / this.travelTime;
      for (var i = this.blocks.length - 1; i >= 0; i--) {
        var b = this.blocks[i];
        b.age += dt;
        b.z += speed * dt;
        b.mesh.position.z = b.z;
        // 经典 Beat Saber 远端翻转入位动画
        var flipK = Math.min(1, b.age / 0.35);
        b.mesh.rotation.z = (1 - Math.pow(flipK, 2)) * (Math.PI * 0.5);

        if (b.z > MISS_Z) {
          this.blockGroup.remove(b.mesh);
          this.blocks.splice(i, 1);
          this.combo = 0;
          this._syncScoreHud();
        }
      }

      // 4. 更新劈开的 3D 半块与霓虹火花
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
          // 霓虹外辉光
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = p1.col;
          ctx.globalAlpha = p1.life * 0.72;
          ctx.lineWidth = p1.life * 22;
          ctx.shadowColor = p1.col;
          ctx.shadowBlur = 22;
          ctx.stroke();

          // 炽白光剑内芯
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
        this.trail[k].life -= dt * 5.2;
        if (this.trail[k].life <= 0) this.trail.splice(k, 1);
      }
    }
  });
})();
