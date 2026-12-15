/**
 * 方案 1：AR 空中时光竖琴（拨动时光的琴弦）
 * - 7 根悬浮发光 3D 琴弦 + 旋转时光星环 + 拨弦实时驻波震动 + 星光音符粒子
 * - 支持划屏连拨（滑音琶音）与单点拨弦，3 岁+ 小朋友随手划都能弹奏
 * - 现场舞台麦克风检测到强音/鼓点时，琴弦自动泛起金色声波共振
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var COLORS = [0xff85c0, 0xffb86c, 0xffe57f, 0x7ef9d0, 0x76d6ff, 0xa78bfa, 0xf472b6];
  var NUM_STRINGS = 7;
  var SEGMENTS = 24;
  var FRAME_RADIUS = 1.42;

  AFRAME.registerComponent('ar-time-harp', {
    init: function () {
      var root = this.el.object3D;
      this.time = 0;
      this.pluckCount = 0;
      this.energy = 0;
      this.strings = [];
      this.particles = [];
      this.rings = [];
      this.lastStringAt = new Array(NUM_STRINGS).fill(0);
      this.activePointerString = -1;
      this.isPointerDown = false;

      // 1. 外圈时光星环（缓慢旋转）
      this.haloGroup = new THREE.Group();
      root.add(this.haloGroup);

      var outerRing = new THREE.Mesh(
        new THREE.TorusGeometry(FRAME_RADIUS, 0.032, 12, 72),
        new THREE.MeshBasicMaterial({ color: 0xffe49e, transparent: true, opacity: 0.82 })
      );
      this.haloGroup.add(outerRing);

      var innerRing = new THREE.Mesh(
        new THREE.TorusGeometry(FRAME_RADIUS * 0.92, 0.014, 10, 64),
        new THREE.MeshBasicMaterial({ color: 0xd7b6ff, transparent: true, opacity: 0.55 })
      );
      this.haloGroup.add(innerRing);

      // 12 个时光刻度星点
      var tickGeo = new THREE.OctahedronGeometry(0.055, 0);
      for (var t = 0; t < 12; t++) {
        var ang = (t / 12) * Math.PI * 2;
        var tick = new THREE.Mesh(
          tickGeo,
          new THREE.MeshBasicMaterial({
            color: t % 3 === 0 ? 0xffe57f : 0xffb3e6,
            transparent: true,
            opacity: 0.9
          })
        );
        tick.position.set(Math.cos(ang) * FRAME_RADIUS, Math.sin(ang) * FRAME_RADIUS, 0.02);
        this.haloGroup.add(tick);
      }

      // 2. 7 根发光 3D 琴弦（竖直张紧在圆环内）
      var spanX = FRAME_RADIUS * 1.24;
      var anchorGeo = new THREE.SphereGeometry(0.048, 12, 12);

      for (var i = 0; i < NUM_STRINGS; i++) {
        var norm = (i / (NUM_STRINGS - 1)) * 2 - 1; // -1 .. +1
        var x = norm * (spanX * 0.5);
        var halfH = Math.sqrt(Math.max(0.25, FRAME_RADIUS * FRAME_RADIUS * 0.86 - x * x));
        var color = COLORS[i];

        // 琴弦几何体（细长可形变圆柱/条带）
        var positions = new Float32Array((SEGMENTS + 1) * 3);
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

        // 主弦（发光线）+ 宽光晕带（用 Mesh 保证手机上够粗够亮）
        var ribbonGeo = new THREE.PlaneGeometry(0.045, halfH * 2, 1, SEGMENTS);
        var ribbonMat = new THREE.MeshBasicMaterial({
          color: color,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide
        });
        var ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
        ribbon.position.set(x, 0, 0.04);
        root.add(ribbon);

        // 白色高光细芯
        var coreGeo = new THREE.PlaneGeometry(0.015, halfH * 2, 1, SEGMENTS);
        var coreMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide
        });
        var core = new THREE.Mesh(coreGeo, coreMat);
        core.position.set(x, 0, 0.05);
        root.add(core);

        // 上下发光弦钮
        var anchorMat = new THREE.MeshBasicMaterial({ color: color });
        var topKnob = new THREE.Mesh(anchorGeo, anchorMat);
        topKnob.position.set(x, halfH, 0.04);
        var botKnob = new THREE.Mesh(anchorGeo, anchorMat);
        botKnob.position.set(x, -halfH, 0.04);
        root.add(topKnob);
        root.add(botKnob);

        this.strings.push({
          index: i,
          x: x,
          halfH: halfH,
          color: color,
          ribbon: ribbon,
          ribbonMat: ribbonMat,
          core: core,
          topKnob: topKnob,
          botKnob: botKnob,
          amp: 0,
          phase: 0,
          glow: 0,
          freq: 26 + i * 3.5
        });
      }

      // 3. 粒子池（拨弦喷出的星光与音符球）
      this.particleGroup = new THREE.Group();
      root.add(this.particleGroup);
      this.starGeo = new THREE.OctahedronGeometry(0.048, 0);
      this.orbGeo = new THREE.SphereGeometry(0.04, 10, 10);

      // 4. 声波扩散光环池
      this.ringGroup = new THREE.Group();
      root.add(this.ringGroup);
      this.ringGeo = new THREE.RingGeometry(0.28, 0.34, 48);

      this._bindPointer();
      this._bindMic();
      this._bindControls();
    },

    _bindControls: function () {
      var btns = document.querySelectorAll('[data-timbre]');
      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var t = btn.getAttribute('data-timbre');
          window.CONCERT_AUDIO.setTimbre(t);
          window.CONCERT_AUDIO.playNote(3, 0.65);
          btns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        });
      });
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function (peak) {
        if (!window.CONCERT_AR.markerVisible) return;
        // 舞台强音/鼓点共振：随机轻拨 2 根琴弦视觉 + 金色扩散光环
        var s1 = Math.floor(Math.random() * NUM_STRINGS);
        var s2 = (s1 + 2) % NUM_STRINGS;
        self.vibrateString(s1, 0.14 + Math.min(0.14, peak * 0.3));
        self.vibrateString(s2, 0.11 + Math.min(0.12, peak * 0.25));
        self.spawnRing(0xffe57f, 1.0);
      });
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.control-bar') || ev.target.closest('.hud-link') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate')));
      };

      var stringFromClientX = function (clientX) {
        var w = window.innerWidth || 1;
        // 中间 84% 映射到 7 根琴弦，边缘也归到首尾弦，3 岁小朋友随便划都能拨响
        var norm = (clientX / w - 0.08) / 0.84;
        var idx = Math.floor(Math.max(0, Math.min(0.999, norm)) * NUM_STRINGS);
        return idx;
      };

      var triggerAt = function (clientX, isSwipe) {
        if (!window.CONCERT_AR.markerVisible) return;
        var idx = stringFromClientX(clientX);
        if (isSwipe && idx === self.activePointerString) return;
        self.activePointerString = idx;
        self.pluck(idx);
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev)) return;
        self.isPointerDown = true;
        self.activePointerString = -1;
        triggerAt(ev.clientX, false);
      }, { passive: true });

      window.addEventListener('pointermove', function (ev) {
        if (!self.isPointerDown || isUi(ev)) return;
        triggerAt(ev.clientX, true);
      }, { passive: true });

      var end = function () {
        self.isPointerDown = false;
        self.activePointerString = -1;
      };
      window.addEventListener('pointerup', end, { passive: true });
      window.addEventListener('pointercancel', end, { passive: true });
    },

    vibrateString: function (idx, amp) {
      var s = this.strings[idx];
      if (!s) return;
      s.amp = Math.max(s.amp, amp);
      s.glow = 1.0;
      this.spawnBurst(s.x, (Math.random() - 0.5) * s.halfH * 0.8, 0.08, s.color, 5);
    },

    pluck: function (idx) {
      var now = performance.now();
      if (now - this.lastStringAt[idx] < 95) return;
      this.lastStringAt[idx] = now;

      window.CONCERT_AUDIO.playNote(idx, 0.88);
      this.vibrateString(idx, 0.24);
      this.pluckCount++;
      this.energy = Math.min(100, this.energy + 8);

      var scoreEl = document.getElementById('hud-score');
      if (scoreEl) scoreEl.textContent = '✨ ' + this.pluckCount;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = this.energy + '%';

      if (this.energy >= 100) {
        this.celebrate();
      }
    },

    celebrate: function () {
      this.energy = 0;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = '0%';
      window.CONCERT_AUDIO.playCelebration();
      window.CONCERT_AR.showToast('✨ 时光绽放！你点亮了整片星河');
      for (var i = 0; i < NUM_STRINGS; i++) {
        this.vibrateString(i, 0.26);
      }
      this.spawnRing(0xff85c0, 1.35);
      this.spawnRing(0x7ef9ff, 1.0);
      this.spawnBurst(0, 0, 0.15, 0xffe57f, 24);
    },

    spawnBurst: function (x, y, z, color, count) {
      for (var i = 0; i < count; i++) {
        if (this.particles.length > 90) break;
        var mat = new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xffffff : color,
          transparent: true,
          opacity: 0.95
        });
        var mesh = new THREE.Mesh(i % 2 === 0 ? this.starGeo : this.orbGeo, mat);
        mesh.position.set(x, y, z);
        var ang = Math.random() * Math.PI * 2;
        var spd = 0.35 + Math.random() * 0.95;
        this.particleGroup.add(mesh);
        this.particles.push({
          mesh: mesh,
          mat: mat,
          vx: Math.cos(ang) * spd * 0.65,
          vy: Math.sin(ang) * spd * 0.7 + 0.45,
          vz: 0.15 + Math.random() * 0.55,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.55
        });
      }
    },

    spawnRing: function (color, maxScale) {
      var mat = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide
      });
      var mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.position.set(0, 0, 0.02);
      this.ringGroup.add(mesh);
      this.rings.push({
        mesh: mesh,
        mat: mat,
        life: 0,
        maxLife: 0.95,
        maxScale: maxScale || 1.2
      });
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;

      var micEnergy = window.CONCERT_MIC.smoothEnergy || 0;
      // 外圈星环随舞台音乐微加速旋转
      this.haloGroup.rotation.z += dt * (0.14 + micEnergy * 0.9);
      var haloPulse = 1 + micEnergy * 0.07 + Math.sin(this.time * 1.6) * 0.015;
      this.haloGroup.scale.setScalar(haloPulse);

      // 更新 7 根琴弦的实时波形形变
      for (var i = 0; i < this.strings.length; i++) {
        var s = this.strings[i];
        s.phase += dt * s.freq;
        s.amp *= Math.exp(-dt * 3.4);
        s.glow *= Math.exp(-dt * 2.8);
        var ambientWave = micEnergy * 0.032;
        var totalAmp = s.amp + ambientWave;

        this._deformRibbon(s.ribbon.geometry, 0.045 * (1 + s.glow * 0.9), totalAmp, s.phase);
        this._deformRibbon(s.core.geometry, 0.015 * (1 + s.glow * 0.6), totalAmp, s.phase);
        s.ribbonMat.opacity = 0.65 + s.glow * 0.35 + micEnergy * 0.15;
        var knobScale = 1 + s.glow * 0.55 + micEnergy * 0.25;
        s.topKnob.scale.setScalar(knobScale);
        s.botKnob.scale.setScalar(knobScale);
      }

      // 更新粒子
      for (var p = this.particles.length - 1; p >= 0; p--) {
        var pt = this.particles[p];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          this.particleGroup.remove(pt.mesh);
          pt.mat.dispose();
          this.particles.splice(p, 1);
          continue;
        }
        var prog = pt.life / pt.maxLife;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.mesh.rotation.z += dt * 3.2;
        pt.mesh.scale.setScalar(1 - prog * 0.7);
        pt.mat.opacity = 1 - prog;
      }

      // 更新扩散声波环
      for (var r = this.rings.length - 1; r >= 0; r--) {
        var rg = this.rings[r];
        rg.life += dt;
        if (rg.life >= rg.maxLife) {
          this.ringGroup.remove(rg.mesh);
          rg.mat.dispose();
          this.rings.splice(r, 1);
          continue;
        }
        var rp = rg.life / rg.maxLife;
        rg.mesh.scale.setScalar(0.5 + rp * FRAME_RADIUS * 2.8 * rg.maxScale);
        rg.mat.opacity = (1 - rp) * 0.72;
      }
    },

    _deformRibbon: function (geo, width, amp, phase) {
      var pos = geo.attributes.position;
      var halfW = width * 0.5;
      for (var row = 0; row <= SEGMENTS; row++) {
        var u = row / SEGMENTS; // 0 (top) .. 1 (bottom)
        var offset = Math.sin(u * Math.PI) * Math.sin(phase) * amp;
        var i0 = row * 2;
        var i1 = i0 + 1;
        pos.setX(i0, -halfW + offset);
        pos.setX(i1, halfW + offset);
      }
      pos.needsUpdate = true;
    }
  });
})();
