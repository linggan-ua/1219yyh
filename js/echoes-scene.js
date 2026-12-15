/**
 * 时光织音 · ECHOES — 3D 空间光弦与回声星图乐器
 * - 极克制冷白与暗金细线构筑的 3D 天文光环与时光扫频指针
 * - 在空间中轻点落子，留下晶莹的 3D 菱晶回声节点，并以极细光弦连成旋转的 3D 几何星图
 * - 所有节点按 16 步（4.8 秒）精密周期自动循环回响，光脉冲沿光弦传导并扩散出柔和光学涟漪
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var TOTAL_STEPS = 16;
  var LOOP_SECONDS = 4.8; // 100 BPM 柔和室内乐循环
  var MAX_NODES = 12;

  var THEMES = {
    dawn: { primary: 0xf4dec0, accent: 0x9ec5ff, line: 0xead6b8 },
    nocturne: { primary: 0xc9d6ff, accent: 0xa78bfa, line: 0xb8c7ff },
    cosmos: { primary: 0xa8f0ff, accent: 0xf0d8a8, line: 0x9ce2f2 }
  };

  // 内置一段坂本龙一/极简室内乐风格的 6 节点星图示范
  var DEMO_PATTERN = [
    { x: -0.78, y: -0.52, z: 0.14, step: 0, pitch: 0 },
    { x: -0.32, y: 0.18, z: 0.28, step: 3, pitch: 4 },
    { x: 0.28, y: 0.62, z: 0.12, step: 6, pitch: 7 },
    { x: 0.78, y: 0.10, z: -0.10, step: 8, pitch: 5 },
    { x: 0.24, y: -0.44, z: -0.22, step: 11, pitch: 2 },
    { x: -0.26, y: 0.56, z: -0.08, step: 14, pitch: 8 }
  ];

  function makeGlowTex() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(245,235,218,0.68)');
    g.addColorStop(0.6, 'rgba(210,220,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  AFRAME.registerComponent('echoes-constellation', {
    init: function () {
      var root = this.el.object3D;
      this.time = 0;
      this.loopPhase = 0; // 0 .. TOTAL_STEPS
      this.lastStep = -1;
      this.mode = 'dawn';
      this.theme = THEMES.dawn;
      this.hasInteracted = false;

      this.nodes = [];
      this.strings = [];
      this.ripples = [];
      this.pulses = [];
      this.glowTex = makeGlowTex();

      // 1. 极克制建筑感 3D 外框（暗金与冷白双细环 + 16 刻度时间指针）
      this.frameGroup = new THREE.Group();
      root.add(this.frameGroup);

      this.outerRingMat = new THREE.MeshBasicMaterial({
        color: this.theme.primary, transparent: true, opacity: 0.34
      });
      this.outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.0055, 8, 128), this.outerRingMat);
      this.frameGroup.add(this.outerRing);

      this.innerRingMat = new THREE.MeshBasicMaterial({
        color: this.theme.accent, transparent: true, opacity: 0.22
      });
      this.innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.004, 8, 96), this.innerRingMat);
      this.innerRing.rotation.x = 0.28;
      this.frameGroup.add(this.innerRing);

      // 16 个极细时间刻度点
      var tickGeo = new THREE.CircleGeometry(0.014, 12);
      var tickMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
      for (var t = 0; t < TOTAL_STEPS; t++) {
        var ang = (t / TOTAL_STEPS) * Math.PI * 2;
        var tk = new THREE.Mesh(tickGeo, tickMat);
        tk.position.set(Math.sin(ang) * 1.36, Math.cos(ang) * 1.36, 0.01);
        this.frameGroup.add(tk);
      }

      // 沿外环匀速扫过的时光光点
      this.clockCursor = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0.92,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      this.clockCursor.scale.setScalar(0.24);
      this.frameGroup.add(this.clockCursor);

      // 2. 旋转的 3D 星座节点与光弦容器
      this.constellationGroup = new THREE.Group();
      root.add(this.constellationGroup);

      this.nodeGeo = new THREE.OctahedronGeometry(0.052, 0);
      this.ringGeo = new THREE.RingGeometry(0.07, 0.082, 48);

      // 3. 极微细背景星尘（营造 3D 空间景深）
      this._buildDust(root);

      this._bindPointer();
      this._bindControls();
    },

    _buildDust: function (root) {
      var n = 90;
      var pos = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        var r = 0.6 + Math.random() * 1.45;
        var a = Math.random() * Math.PI * 2;
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = Math.sin(a) * r;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
        size: 0.045, map: this.glowTex, color: 0xf4eee4,
        transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      root.add(this.dust);
    },

    _bindControls: function () {
      var self = this;
      var tabs = document.querySelectorAll('[data-mode]');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          var m = tab.getAttribute('data-mode');
          if (!THEMES[m]) return;
          self.mode = m;
          self.theme = THEMES[m];
          window.ECHOES_AUDIO.setMode(m);
          self.outerRingMat.color.setHex(self.theme.primary);
          self.innerRingMat.color.setHex(self.theme.accent);
          self.strings.forEach(function (st) { st.mat.color.setHex(self.theme.line); });
          tabs.forEach(function (b) { b.classList.toggle('active', b === tab); });
        });
      });

      var btnDemo = document.getElementById('btn-demo');
      if (btnDemo) {
        btnDemo.addEventListener('click', function () {
          window.ECHOES_AUDIO.init();
          self.loadDemoConstellation();
        });
      }
      var btnClear = document.getElementById('btn-clear');
      if (btnClear) {
        btnClear.addEventListener('click', function () {
          self.clearAll();
        });
      }
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.dock-row') || ev.target.closest('.hud-actions') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate') || ev.target.closest('#reticle-preview')));
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !window.ECHOES_AR.isActive()) return;
        self._fadeHint();
        var nx = ev.clientX / (window.innerWidth || 1);
        var ny = ev.clientY / (window.innerHeight || 1);

        // 映射到 3D 星座圆形空间内
        var lx = (nx - 0.5) * 2.25;
        var ly = -(ny - 0.5) * 2.25;
        var rad = Math.hypot(lx, ly);
        if (rad > 1.18) {
          lx *= 1.18 / rad;
          ly *= 1.18 / rad;
        }
        var lz = Math.sin(nx * Math.PI * 2 + self.time) * 0.28;

        // 纵向高度直接映射为 0..9 优美音阶（上方清澈高音、下方温暖低音）
        var pitch = Math.max(0, Math.min(9, Math.floor((1 - ny) * 10)));
        // 锁定到最近的 16 步节奏格，确保任何时候点击都严丝合缝、充满律动感
        var step = Math.round(self.loopPhase) % TOTAL_STEPS;

        self.addNode(lx, ly, lz, step, pitch, true);
      }, { passive: true });
    },

    _fadeHint: function () {
      if (this.hasInteracted) return;
      this.hasInteracted = true;
      var wh = document.getElementById('whisper-hint');
      if (wh) wh.classList.add('faded');
    },

    loadDemoConstellation: function () {
      this._fadeHint();
      this.clearAll();
      for (var i = 0; i < DEMO_PATTERN.length; i++) {
        var d = DEMO_PATTERN[i];
        this.addNode(d.x, d.y, d.z, d.step, d.pitch, false);
      }
      // 立刻轻播第一个音作为反馈
      if (this.nodes[0]) this._triggerNode(this.nodes[0], 0);
    },

    clearAll: function () {
      for (var i = 0; i < this.nodes.length; i++) {
        this.constellationGroup.remove(this.nodes[i].group);
        this.nodes[i].coreMat.dispose();
        this.nodes[i].haloMat.dispose();
      }
      this.nodes = [];
      this._rebuildStrings();
    },

    addNode: function (x, y, z, step, pitch, playNow) {
      if (this.nodes.length >= MAX_NODES) {
        var oldest = this.nodes.shift();
        this.constellationGroup.remove(oldest.group);
        oldest.coreMat.dispose();
        oldest.haloMat.dispose();
      }

      // 将点击坐标转换到旋转中的星座局部系，落点即所见
      var localPos = new THREE.Vector3(x, y, z).applyQuaternion(this.constellationGroup.quaternion.clone().invert());

      var group = new THREE.Group();
      group.position.copy(localPos);

      var col = pitch >= 7 ? this.theme.accent : this.theme.primary;
      var coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
      var core = new THREE.Mesh(this.nodeGeo, coreMat);
      group.add(core);

      var haloMat = new THREE.SpriteMaterial({
        map: this.glowTex, color: col, transparent: true, opacity: 0.72,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      var halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(0.32);
      group.add(halo);

      this.constellationGroup.add(group);
      var node = {
        group: group,
        core: core,
        coreMat: coreMat,
        halo: halo,
        haloMat: haloMat,
        pos: localPos,
        step: step,
        pitch: pitch,
        col: col,
        pulse: 0
      };
      this.nodes.push(node);
      this._rebuildStrings();

      if (playNow) {
        this._triggerNode(node, this.nodes.length - 1);
      }
    },

    /** 用极细发光 3D 空间光弦把所有节点连成几何星座 */
    _rebuildStrings: function () {
      for (var i = 0; i < this.strings.length; i++) {
        this.constellationGroup.remove(this.strings[i].line);
        this.strings[i].geo.dispose();
        this.strings[i].mat.dispose();
      }
      this.strings = [];
      if (this.nodes.length < 2) return;

      var count = this.nodes.length;
      for (var j = 0; j < count; j++) {
        if (count === 2 && j === 1) break;
        var a = this.nodes[j];
        var b = this.nodes[(j + 1) % count];
        var geo = new THREE.BufferGeometry().setFromPoints([a.pos, b.pos]);
        var mat = new THREE.LineBasicMaterial({
          color: this.theme.line,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending
        });
        var line = new THREE.Line(geo, mat);
        this.constellationGroup.add(line);
        this.strings.push({ line: line, geo: geo, mat: mat, from: a, to: b, glow: 0 });
      }
    },

    _triggerNode: function (node, idx) {
      node.pulse = 1.0;
      window.ECHOES_AUDIO.playEcho(node.pitch, 0.82);

      // 扩散一圈极细光学涟漪
      var rMat = new THREE.MeshBasicMaterial({
        color: node.col, transparent: true, opacity: 0.72,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var ring = new THREE.Mesh(this.ringGeo, rMat);
      ring.position.copy(node.pos);
      this.constellationGroup.add(ring);
      this.ripples.push({ mesh: ring, mat: rMat, life: 0, maxLife: 1.15 });

      // 沿相邻光弦发射一颗传导光脉冲到下一个节点
      var str = this.strings[idx];
      if (str) {
        str.glow = 1.0;
        var pMat = new THREE.SpriteMaterial({
          map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0.95,
          blending: THREE.AdditiveBlending, depthWrite: false
        });
        var sp = new THREE.Sprite(pMat);
        sp.scale.setScalar(0.16);
        sp.position.copy(str.from.pos);
        this.constellationGroup.add(sp);
        this.pulses.push({
          sprite: sp, mat: pMat, from: str.from.pos, to: str.to.pos, t: 0, dur: 0.55
        });
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;

      // 1. 精密 16 步时钟推进
      this.loopPhase = (this.loopPhase + (dt / LOOP_SECONDS) * TOTAL_STEPS) % TOTAL_STEPS;
      var curStep = Math.floor(this.loopPhase);
      if (curStep !== this.lastStep) {
        this.lastStep = curStep;
        if (window.ECHOES_AR.isActive()) {
          for (var i = 0; i < this.nodes.length; i++) {
            if (this.nodes[i].step === curStep) {
              this._triggerNode(this.nodes[i], i);
            }
          }
        }
      }

      // 外环时光指针旋转
      var cursorAng = (this.loopPhase / TOTAL_STEPS) * Math.PI * 2;
      this.clockCursor.position.set(Math.sin(cursorAng) * 1.36, Math.cos(cursorAng) * 1.36, 0.02);
      this.innerRing.rotation.z -= dt * 0.08;
      this.constellationGroup.rotation.y += dt * 0.12;
      this.dust.rotation.z += dt * 0.02;

      // 2. 节点呼吸与脉冲缩放
      for (var n = 0; n < this.nodes.length; n++) {
        var nd = this.nodes[n];
        nd.pulse *= Math.exp(-dt * 3.8);
        nd.core.rotation.y += dt * 1.2;
        nd.core.rotation.x += dt * 0.8;
        nd.core.scale.setScalar(1 + nd.pulse * 0.85);
        nd.halo.scale.setScalar(0.28 + nd.pulse * 0.42);
        nd.haloMat.opacity = 0.48 + nd.pulse * 0.52;
      }

      // 3. 光弦亮度衰减
      for (var s = 0; s < this.strings.length; s++) {
        var st = this.strings[s];
        st.glow *= Math.exp(-dt * 3.2);
        st.mat.opacity = 0.28 + st.glow * 0.65;
      }

      // 4. 光学涟漪扩散
      for (var r = this.ripples.length - 1; r >= 0; r--) {
        var rp = this.ripples[r];
        rp.life += dt;
        if (rp.life >= rp.maxLife) {
          this.constellationGroup.remove(rp.mesh);
          rp.mat.dispose();
          this.ripples.splice(r, 1);
          continue;
        }
        var u = rp.life / rp.maxLife;
        var ease = 1 - Math.pow(1 - u, 3);
        rp.mesh.scale.setScalar(1 + ease * 5.2);
        rp.mat.opacity = (1 - u) * 0.65;
      }

      // 5. 沿光弦传导的微光脉冲
      for (var p = this.pulses.length - 1; p >= 0; p--) {
        var pl = this.pulses[p];
        pl.t += dt / pl.dur;
        if (pl.t >= 1) {
          this.constellationGroup.remove(pl.sprite);
          pl.mat.dispose();
          this.pulses.splice(p, 1);
          continue;
        }
        pl.sprite.position.lerpVectors(pl.from, pl.to, pl.t);
        pl.mat.opacity = Math.sin(pl.t * Math.PI) * 0.95;
      }
    }
  });
})();
