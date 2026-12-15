/**
 * 方案 #2：大屏时空裂缝 (Dimensional Time Rift)
 * - 自定义 GLSL 次元星云流体着色器 + 锯齿晶石裂口 + 实时跳动 3D 电弧闪电
 * - 裂缝宽度随舞台音乐声浪实时扩张，源源不断吐出 5 种精雕 3D 发光迷你乐器宝物
 * - 点击或划过宝物即沿金色贝塞尔弧线飞入底部「3D 星光百宝袋」，百宝袋 Q 弹鼓起并奏响对应乐器旋律
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var ITEM_INFO = [
    { name: '黄金星竖琴', voice: 'harp', color: '#ffd86b', hex: 0xffd86b },
    { name: '皇家金小号', voice: 'brass', color: '#ffae42', hex: 0xffae42 },
    { name: '水晶小提琴', voice: 'cello', color: '#ff7eb8', hex: 0xff7eb8 },
    { name: '时光星沙漏', voice: 'celesta', color: '#72f6ff', hex: 0x72f6ff },
    { name: '紫晶八分音', voice: 'flute', color: '#c084fc', hex: 0xc084fc }
  ];

  // 锯齿状时空裂缝轮廓（左右对称错位折线）
  var RIFT_LEFT = [
    [0.0, 1.38], [-0.18, 1.05], [-0.09, 0.78], [-0.34, 0.45],
    [-0.22, 0.14], [-0.42, -0.18], [-0.19, -0.52], [-0.28, -0.82],
    [-0.08, -1.10], [0.0, -1.36]
  ];
  var RIFT_RIGHT = [
    [0.0, -1.36], [0.14, -1.04], [0.29, -0.74], [0.18, -0.44],
    [0.40, -0.10], [0.24, 0.22], [0.36, 0.54], [0.12, 0.84],
    [0.21, 1.10], [0.0, 1.38]
  ];

  AFRAME.registerComponent('ar-dimensional-rift', {
    init: function () {
      var FX = window.CONCERT_FX;
      var root = this.el.object3D;
      this.time = 0;
      this.collected = 0;
      this.bagEnergy = 0;
      this.openFactor = 0.75;
      this.riftPulse = 0;
      this.bagSquash = 0;
      this.spawnClock = 0;
      this.items = [];
      this.flying = [];
      this.sparks = [];
      this.isDown = false;

      // 1. 时空裂缝主体组（位于上半部）
      this.riftGroup = new THREE.Group();
      this.riftGroup.position.set(0, 0.34, 0.02);
      root.add(this.riftGroup);

      // 背景大范围紫青双色辉光晕
      var bgGlow1 = FX.makeGlowSprite(0x9d4edd, 3.3, false);
      bgGlow1.position.set(0, 0, -0.08);
      var bgGlow2 = FX.makeGlowSprite(0x00f5d4, 2.1, false);
      bgGlow2.position.set(0, 0.05, -0.05);
      this.riftGroup.add(bgGlow1);
      this.riftGroup.add(bgGlow2);
      this.bgGlow1 = bgGlow1;
      this.bgGlow2 = bgGlow2;

      // 裂缝内部自定义 GLSL 次元星云流体 Shader
      var shape = new THREE.Shape();
      shape.moveTo(RIFT_LEFT[0][0], RIFT_LEFT[0][1]);
      for (var i = 1; i < RIFT_LEFT.length; i++) shape.lineTo(RIFT_LEFT[i][0], RIFT_LEFT[i][1]);
      for (var j = 1; j < RIFT_RIGHT.length; j++) shape.lineTo(RIFT_RIGHT[j][0], RIFT_RIGHT[j][1]);
      shape.closePath();

      var riftGeo = new THREE.ShapeGeometry(shape);
      this.riftUniforms = {
        uTime: { value: 0 },
        uEnergy: { value: 0.3 }
      };
      var riftMat = new THREE.ShaderMaterial({
        uniforms: this.riftUniforms,
        vertexShader: [
          'varying vec2 vPos;',
          'void main() {',
          '  vPos = position.xy;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime;',
          'uniform float uEnergy;',
          'varying vec2 vPos;',
          'void main() {',
          '  vec2 p = vPos * vec2(3.2, 1.9);',
          '  float r = length(p);',
          '  float a = atan(p.y, p.x);',
          '  float swirl = sin(r * 7.0 - uTime * 3.8 + a * 3.0) * 0.5 + 0.5;',
          '  float plasma = sin(p.x * 5.0 + sin(p.y * 4.0 + uTime * 2.4)) * 0.5 + 0.5;',
          '  vec3 deep = vec3(0.06, 0.01, 0.18);',
          '  vec3 violet = vec3(0.68, 0.22, 0.98);',
          '  vec3 cyan = vec3(0.18, 0.95, 0.92);',
          '  vec3 hot = vec3(1.0, 0.78, 0.96);',
          '  vec3 col = mix(deep, violet, swirl);',
          '  col = mix(col, cyan, plasma * (0.45 + uEnergy * 0.45));',
          '  float core = smoothstep(0.55, 0.0, abs(vPos.x) * 1.6);',
          '  col = mix(col, hot, core * 0.55);',
          '  gl_FragColor = vec4(col, 0.96);',
          '}'
        ].join('\n'),
        transparent: true,
        side: THREE.DoubleSide
      });
      this.riftMesh = new THREE.Mesh(riftGeo, riftMat);
      this.riftGroup.add(this.riftMesh);

      // 裂缝边缘发光晶石折线边框
      this.rimGroup = new THREE.Group();
      this.riftGroup.add(this.rimGroup);
      var allPts = RIFT_LEFT.concat(RIFT_RIGHT.slice(1));
      var shardMat = new THREE.MeshStandardMaterial({
        color: 0xe0aaff, emissive: 0x9d4edd, emissiveIntensity: 0.85,
        roughness: 0.15, metalness: 0.5, envMap: FX.studioEnvMap()
      });
      for (var s = 0; s < allPts.length - 1; s++) {
        var p0 = allPts[s], p1 = allPts[s + 1];
        var dx = p1[0] - p0[0], dy = p1[1] - p0[1];
        var segLen = Math.hypot(dx, dy);
        var seg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, segLen * 1.06, 6), shardMat);
        seg.position.set((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, 0.02);
        seg.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
        this.rimGroup.add(seg);
      }

      // 动态电弧闪电（3 条实时跳动的折线）
      this.bolts = [];
      for (var b = 0; b < 3; b++) {
        var bPos = new Float32Array(9 * 3);
        var bGeo = new THREE.BufferGeometry();
        bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
        var bLine = new THREE.Line(
          bGeo,
          new THREE.LineBasicMaterial({ color: b === 0 ? 0xffffff : 0x72f6ff, transparent: true, opacity: 0.9 })
        );
        bLine.position.z = 0.05;
        this.riftGroup.add(bLine);
        this.bolts.push(bGeo);
      }

      // 2. 底部精雕 3D「星光百宝袋」
      this.bagGroup = new THREE.Group();
      this.bagGroup.position.set(0, -1.22, 0.25);
      root.add(this.bagGroup);
      this._buildTreasureBag();

      // 3. 掉落宝物与特效容器
      this.itemGroup = new THREE.Group();
      root.add(this.itemGroup);
      this.fxGroup = new THREE.Group();
      root.add(this.fxGroup);
      this.sparkGeo = new THREE.OctahedronGeometry(0.042, 0);

      // 初始先掉出 4 件发光乐器
      for (var k = 0; k < 4; k++) {
        this.spawnTreasure(true);
      }

      this._bindPointer();
      this._bindMic();
      this._bindButtons();
    },

    _buildTreasureBag: function () {
      var FX = window.CONCERT_FX;
      var env = FX.studioEnvMap();
      var velvetMat = new THREE.MeshStandardMaterial({
        color: 0x6c2bd9, emissive: 0x260b5c, emissiveIntensity: 0.35,
        roughness: 0.42, metalness: 0.22, envMap: env
      });
      var goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd666, emissive: 0x6e4400, emissiveIntensity: 0.3,
        roughness: 0.18, metalness: 0.88, envMap: env
      });

      // 圆润袋身
      var body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 18), velvetMat);
      body.scale.set(1.18, 0.92, 0.95);
      body.position.y = -0.06;
      this.bagGroup.add(body);

      // 金色束口环
      var collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 12, 36), goldMat);
      collar.rotation.x = Math.PI / 2 - 0.18;
      collar.position.y = 0.18;
      this.bagGroup.add(collar);

      // 敞开的荷叶袋口
      var rim = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.22, 0.14, 20, 1, true), velvetMat);
      rim.material.side = THREE.DoubleSide;
      rim.position.y = 0.24;
      this.bagGroup.add(rim);

      // 袋口内部魔法星光光晕
      var mouthGlow = FX.makeGlowSprite(0xffe484, 0.85, false);
      mouthGlow.position.set(0, 0.25, 0.04);
      this.bagGroup.add(mouthGlow);

      // 袋身正面星辰徽章
      var badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), goldMat);
      badge.scale.set(1, 1, 0.45);
      badge.position.set(0, -0.04, 0.33);
      this.bagGroup.add(badge);
    },

    _bindButtons: function () {
      var self = this;
      var btnBurst = document.getElementById('btn-rift-burst');
      if (btnBurst) {
        btnBurst.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          self.riftSurge(3);
        });
      }
      var btnBeat = document.getElementById('btn-sim-beat');
      if (btnBeat) {
        btnBeat.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          window.CONCERT_MIC.triggerSimulatedBeat();
        });
      }
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function (peak) {
        if (!window.CONCERT_AR.isActive()) return;
        self.riftPulse = Math.min(1.3, 0.65 + peak * 1.2);
        self.spawnTreasure(false);
        self.spawnSparks(0, 0.35, 0.1, 0x72f6ff, 6);
      });
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.control-bar') || ev.target.closest('.hud-btn') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate') || ev.target.closest('.scan-preview-tip')));
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !window.CONCERT_AR.isActive()) return;
        self.isDown = true;
        self.checkCollectAt(ev.clientX, ev.clientY, true);
      }, { passive: true });

      window.addEventListener('pointermove', function (ev) {
        if (!self.isDown || isUi(ev) || !window.CONCERT_AR.isActive()) return;
        self.checkCollectAt(ev.clientX, ev.clientY, false);
      }, { passive: true });

      var up = function () { self.isDown = false; };
      window.addEventListener('pointerup', up, { passive: true });
      window.addEventListener('pointercancel', up, { passive: true });
    },

    riftSurge: function (count) {
      this.riftPulse = 1.25;
      window.CONCERT_AUDIO.playDrum('timpani', 0.75);
      window.CONCERT_AUDIO.playFreq(523.25, 0.55, 'harp');
      this.spawnSparks(0, 0.35, 0.1, 0xe0aaff, 14);
      for (var i = 0; i < count; i++) this.spawnTreasure(false);
    },

    spawnTreasure: function (initialSpread) {
      if (this.items.length >= 11) return;
      var FX = window.CONCERT_FX;
      var typeIdx = Math.floor(Math.random() * ITEM_INFO.length);
      var info = ITEM_INFO[typeIdx];
      var mesh = FX.makeMiniInstrument(typeIdx, 1.25);

      var rx = (Math.random() - 0.5) * 2.1;
      var ry = -0.35 + Math.random() * 1.45;
      var rz = 0.22 + Math.random() * 0.55;

      if (initialSpread) {
        mesh.position.set(rx, ry, rz);
      } else {
        mesh.position.set((Math.random() - 0.5) * 0.25 * this.openFactor, 0.34 + (Math.random() - 0.5) * 1.1, 0.08);
        mesh.scale.setScalar(0.15);
      }

      this.itemGroup.add(mesh);
      this.items.push({
        mesh: mesh,
        typeIdx: typeIdx,
        info: info,
        targetX: rx,
        targetY: ry,
        targetZ: rz,
        age: initialSpread ? 1.2 : 0,
        phase: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() < 0.5 ? 1 : -1) * (1.1 + Math.random() * 1.1)
      });
    },

    checkCollectAt: function (clientX, clientY, allowRiftTap) {
      var FX = window.CONCERT_FX;
      this.itemGroup.updateMatrixWorld(true);
      var wPos = new THREE.Vector3();
      var hitIdx = -1;
      var bestD = 58; // 宽容触控半径，小朋友划过即收

      for (var i = 0; i < this.items.length; i++) {
        this.items[i].mesh.getWorldPosition(wPos);
        var sc = FX.worldToScreen(wPos);
        if (!sc.visible) continue;
        var d = Math.hypot(clientX - sc.x, clientY - sc.y);
        if (d < bestD) {
          bestD = d;
          hitIdx = i;
        }
      }

      if (hitIdx >= 0) {
        this.collectItem(hitIdx, clientX, clientY);
      } else if (allowRiftTap) {
        // 点到裂缝或空白处：直接震开裂缝掉出新宝物！
        this.riftSurge(2);
      }
    },

    collectItem: function (idx, sx, sy) {
      var it = this.items[idx];
      if (!it) return;
      this.items.splice(idx, 1);

      window.CONCERT_AUDIO.playMelodyStep(it.info.voice, 0.92);
      window.CONCERT_FX.popupText(sx, sy, '+1 ' + it.info.name + ' ♪', it.info.color);
      this.spawnSparks(it.mesh.position.x, it.mesh.position.y, it.mesh.position.z, it.info.hex, 9);

      // 转入贝塞尔弧线飞向底部百宝袋
      var start = it.mesh.position.clone();
      var end = new THREE.Vector3(0, -1.0, 0.28);
      var ctrl = new THREE.Vector3(
        start.x * 1.35 + (start.x >= 0 ? 0.45 : -0.45),
        Math.max(start.y, 0.2) + 0.55,
        0.65
      );
      this.flying.push({
        mesh: it.mesh,
        info: it.info,
        p0: start,
        p1: ctrl,
        p2: end,
        t: 0,
        dur: 0.46
      });
    },

    onItemArrivedBag: function (fl) {
      this.itemGroup.remove(fl.mesh);
      this.bagSquash = 1.0;
      this.collected++;
      this.bagEnergy = Math.min(100, this.bagEnergy + 10);
      this.spawnSparks(0, -0.98, 0.3, 0xffe484, 8);

      var scoreEl = document.getElementById('hud-score');
      if (scoreEl) scoreEl.textContent = '🎒 ' + this.collected;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = this.bagEnergy + '%';

      // 自动补充新宝物保持场上丰富
      if (this.items.length < 5) this.spawnTreasure(false);

      if (this.bagEnergy >= 100) {
        this.grandExplosion();
      }
    },

    grandExplosion: function () {
      this.bagEnergy = 0;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = '0%';
      this.riftPulse = 1.6;
      this.bagSquash = 1.4;
      window.CONCERT_AUDIO.playSupernovaChord();
      window.CONCERT_AR.showToast('🌌 时空百宝袋满载共鸣！群星交响大爆发');
      this.spawnSparks(0, 0.2, 0.25, 0xffd86b, 28);
      this.spawnSparks(0, -0.9, 0.3, 0x72f6ff, 18);
      for (var i = 0; i < 5; i++) this.spawnTreasure(false);
    },

    spawnSparks: function (x, y, z, hex, count) {
      for (var i = 0; i < count; i++) {
        if (this.sparks.length > 95) break;
        var mat = new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xffffff : hex,
          transparent: true,
          opacity: 0.95
        });
        var m = new THREE.Mesh(this.sparkGeo, mat);
        m.position.set(x, y, z);
        var a = Math.random() * Math.PI * 2;
        var spd = 0.4 + Math.random() * 1.1;
        this.fxGroup.add(m);
        this.sparks.push({
          mesh: m, mat: mat,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd + 0.25,
          vz: (Math.random() - 0.3) * 0.7,
          life: 0, maxLife: 0.65 + Math.random() * 0.4
        });
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      var micE = window.CONCERT_MIC.smoothEnergy || 0;
      this.riftPulse *= Math.exp(-dt * 3.8);
      this.bagSquash *= Math.exp(-dt * 7.5);

      // 1. 裂缝宽度随舞台声音实时撕裂扩张
      var targetOpen = 0.72 + micE * 1.15 + this.riftPulse * 0.65 + Math.sin(this.time * 2.2) * 0.06;
      this.openFactor += (targetOpen - this.openFactor) * Math.min(1, dt * 8);
      this.riftMesh.scale.set(this.openFactor, 1 + this.riftPulse * 0.08, 1);
      this.rimGroup.scale.copy(this.riftMesh.scale);
      this.riftUniforms.uTime.value = this.time;
      this.riftUniforms.uEnergy.value = micE + this.riftPulse * 0.5;
      this.bgGlow1.scale.set(2.8 * this.openFactor, 3.4, 1);
      this.bgGlow2.scale.set(1.8 * this.openFactor, 2.3, 1);

      // 更新跳动电弧闪电
      for (var b = 0; b < this.bolts.length; b++) {
        var attr = this.bolts[b].attributes.position;
        for (var p = 0; p < 9; p++) {
          var u = p / 8;
          var by = 1.25 - u * 2.5;
          var side = b === 0 ? (Math.random() - 0.5) : (b === 1 ? -1 : 1);
          var bx = side * 0.28 * this.openFactor + (Math.random() - 0.5) * 0.16 * (1 + micE);
          if (p === 0 || p === 8) bx = 0;
          attr.setXYZ(p, bx, by, 0.03 + Math.random() * 0.06);
        }
        attr.needsUpdate = true;
      }

      // 定时自动从裂缝吐出宝物
      this.spawnClock += dt * (1 + micE * 1.8);
      if (this.spawnClock > 1.85) {
        this.spawnClock = 0;
        if (this.items.length < 7) this.spawnTreasure(false);
      }

      // 2. 更新漂浮乐器宝物
      for (var i = 0; i < this.items.length; i++) {
        var it = this.items[i];
        it.age += dt;
        var k = Math.min(1, it.age / 0.72);
        var ease = 1 - Math.pow(1 - k, 3);
        var curX = it.mesh.position.x + (it.targetX - it.mesh.position.x) * Math.min(1, dt * 3.8);
        var curY = it.mesh.position.y + ((it.targetY + Math.sin(this.time * 2.1 + it.phase) * 0.09) - it.mesh.position.y) * Math.min(1, dt * 3.8);
        var curZ = it.mesh.position.z + (it.targetZ - it.mesh.position.z) * Math.min(1, dt * 3.8);
        it.mesh.position.set(curX, curY, curZ);
        it.mesh.scale.setScalar(0.2 + 0.85 * ease);
        it.mesh.rotation.y += dt * it.rotSpeed;
        it.mesh.rotation.z = Math.sin(this.time * 1.8 + it.phase) * 0.18;
      }

      // 3. 更新飞入百宝袋的贝塞尔轨迹
      for (var f = this.flying.length - 1; f >= 0; f--) {
        var fl = this.flying[f];
        fl.t += dt / fl.dur;
        if (fl.t >= 1) {
          this.flying.splice(f, 1);
          this.onItemArrivedBag(fl);
          continue;
        }
        var u1 = 1 - fl.t;
        fl.mesh.position.set(
          u1 * u1 * fl.p0.x + 2 * u1 * fl.t * fl.p1.x + fl.t * fl.t * fl.p2.x,
          u1 * u1 * fl.p0.y + 2 * u1 * fl.t * fl.p1.y + fl.t * fl.t * fl.p2.y,
          u1 * u1 * fl.p0.z + 2 * u1 * fl.t * fl.p1.z + fl.t * fl.t * fl.p2.z
        );
        fl.mesh.rotation.y += dt * 12;
        fl.mesh.scale.setScalar(1.05 * (1 - fl.t * 0.55));
      }

      // 4. 百宝袋 Q 弹挤压动画
      var sq = Math.sin(this.bagSquash * Math.PI) * 0.26 * this.bagSquash;
      this.bagGroup.scale.set(1 + sq, 1 - sq * 0.65, 1 + sq);
      this.bagGroup.rotation.z = Math.sin(this.time * 1.8) * 0.04;

      // 5. 粒子更新
      for (var s = this.sparks.length - 1; s >= 0; s--) {
        var sp = this.sparks[s];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          this.fxGroup.remove(sp.mesh);
          sp.mat.dispose();
          this.sparks.splice(s, 1);
          continue;
        }
        var pr = sp.life / sp.maxLife;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.mesh.rotation.x += dt * 5;
        sp.mesh.scale.setScalar(1 - pr * 0.75);
        sp.mat.opacity = 1 - pr;
      }
    }
  });
})();
