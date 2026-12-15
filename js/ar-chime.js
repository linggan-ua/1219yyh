/**
 * 方案 3：AR 星光风铃 · 时光星环
 * - 顶部星光冠环 + 6 根长短渐变的发光水晶风铃管 + 底部旋转星芒挂坠 + 环绕小行星
 * - 点击/划过风铃、轻晃手机，或现场舞台音乐声浪都会化作“音乐之风”吹动风铃摆动并奏出清脆和弦
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var CHIME_COLORS = [0xff8ec7, 0xffbe76, 0xffe985, 0x88f7d4, 0x7cd8ff, 0xb89cff];
  var NUM_CHIMES = 6;

  AFRAME.registerComponent('ar-starlight-chime', {
    init: function () {
      window.CONCERT_AUDIO.setTimbre('chime');
      var root = this.el.object3D;
      this.time = 0;
      this.ringCount = 0;
      this.energy = 0;
      this.chimes = [];
      this.dust = [];
      this.lastShakeAt = 0;
      this.lastChimeAt = new Array(NUM_CHIMES).fill(0);
      this.isPointerDown = false;
      this.activeChime = -1;

      var topY = 0.92;

      // 1. 顶部星光冠环与环绕小星辰
      this.crownGroup = new THREE.Group();
      this.crownGroup.position.set(0, topY, 0.08);
      root.add(this.crownGroup);

      var crownRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.92, 0.032, 12, 64),
        new THREE.MeshBasicMaterial({ color: 0xffe49e, transparent: true, opacity: 0.9 })
      );
      crownRing.rotation.x = Math.PI / 2 - 0.16;
      this.crownGroup.add(crownRing);

      var crownInner = new THREE.Mesh(
        new THREE.TorusGeometry(0.68, 0.015, 10, 48),
        new THREE.MeshBasicMaterial({ color: 0xd5b8ff, transparent: true, opacity: 0.65 })
      );
      crownInner.rotation.x = Math.PI / 2 - 0.16;
      this.crownGroup.add(crownInner);

      // 中央悬浮星核
      this.centerStar = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18, 0),
        new THREE.MeshBasicMaterial({ color: 0xffe98a })
      );
      this.centerStar.position.set(0, 0.22, 0);
      this.crownGroup.add(this.centerStar);

      // 2 颗环绕小行星（衔接第三章探索宇宙）
      this.orbitGroup = new THREE.Group();
      this.orbitGroup.position.set(0, 0.1, 0.08);
      root.add(this.orbitGroup);

      var planet1 = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 14, 12),
        new THREE.MeshBasicMaterial({ color: 0x8ef6ff })
      );
      planet1.position.set(1.22, 0.18, 0.1);
      var p1Ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.012, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0xffe49e })
      );
      p1Ring.rotation.set(1.2, 0.4, 0);
      planet1.add(p1Ring);
      this.orbitGroup.add(planet1);

      var planet2 = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xff9ad5 })
      );
      planet2.position.set(-1.18, -0.22, 0.25);
      this.orbitGroup.add(planet2);

      // 2. 6 根悬垂发光风铃管（带物理单摆枢轴）
      var starGeo = new THREE.OctahedronGeometry(0.085, 0);
      var threadMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.55 });

      for (var i = 0; i < NUM_CHIMES; i++) {
        var norm = (i / (NUM_CHIMES - 1)) * 2 - 1; // -1 .. +1
        var x = norm * 0.86;
        var z = 0.08 + Math.cos(norm * Math.PI * 0.5) * 0.24;
        var len = 0.95 - i * 0.085; // 渐变音管长度
        var color = CHIME_COLORS[i];

        var pivot = new THREE.Group();
        pivot.position.set(x, topY - 0.02, z);
        root.add(pivot);

        // 吊绳
        var threadLen = 0.22;
        var thread = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, threadLen, 6), threadMat);
        thread.position.set(0, -threadLen * 0.5, 0);
        pivot.add(thread);

        // 发光风铃管
        var tubeMat = new THREE.MeshBasicMaterial({
          color: color,
          transparent: true,
          opacity: 0.84
        });
        var tube = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, len, 16), tubeMat);
        tube.position.set(0, -threadLen - len * 0.5, 0);
        pivot.add(tube);

        // 内部白光芯
        var core = new THREE.Mesh(
          new THREE.CylinderGeometry(0.018, 0.018, len * 0.94, 10),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 })
        );
        core.position.copy(tube.position);
        pivot.add(core);

        // 底部星芒挂坠
        var pendantMat = new THREE.MeshBasicMaterial({ color: 0xffe98a });
        var pendant = new THREE.Mesh(starGeo, pendantMat);
        pendant.position.set(0, -threadLen - len - 0.16, 0);
        pivot.add(pendant);

        this.chimes.push({
          index: i,
          pivot: pivot,
          tube: tube,
          tubeMat: tubeMat,
          pendant: pendant,
          color: color,
          length: len,
          angle: 0,
          angVel: 0,
          glow: 0,
          phaseOffset: i * 0.85
        });
      }

      // 3. 飘落星沙粒子容器
      this.dustGroup = new THREE.Group();
      root.add(this.dustGroup);
      this.dustGeo = new THREE.OctahedronGeometry(0.036, 0);

      this._bindPointer();
      this._bindShake();
      this._bindMic();
      this._bindControls();
    },

    _bindControls: function () {
      var self = this;
      var breezeBtn = document.getElementById('btn-breeze');
      if (breezeBtn) {
        breezeBtn.addEventListener('click', function () {
          self.triggerBreeze(true);
        });
      }
      var btns = document.querySelectorAll('[data-timbre]');
      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var t = btn.getAttribute('data-timbre');
          window.CONCERT_AUDIO.setTimbre(t);
          window.CONCERT_AUDIO.playNote(2, 0.65);
          btns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        });
      });
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function (peak) {
        if (!window.CONCERT_AR.markerVisible) return;
        // 舞台声浪吹动风铃摆动并洒落星沙
        var dir = Math.random() < 0.5 ? 1 : -1;
        for (var i = 0; i < self.chimes.length; i++) {
          var ch = self.chimes[i];
          ch.angVel += dir * (1.2 + Math.min(2.0, peak * 3.5)) * (0.7 + Math.random() * 0.5);
          ch.glow = Math.max(ch.glow, 0.65);
        }
        self.spawnDust(0, 0.35, 0.2, 0xffe98a, 8);
      });
    },

    _bindShake: function () {
      var self = this;
      window.addEventListener('devicemotion', function (ev) {
        if (!window.CONCERT_AR.markerVisible) return;
        var acc = ev.accelerationIncludingGravity || ev.acceleration;
        if (!acc) return;
        var mag = Math.sqrt((acc.x || 0) * (acc.x || 0) + (acc.y || 0) * (acc.y || 0) + (acc.z || 0) * (acc.z || 0));
        var now = performance.now();
        if (mag > 17.5 && now - self.lastShakeAt > 700) {
          self.lastShakeAt = now;
          self.triggerBreeze(true);
          window.CONCERT_AR.showToast('🌬️ 摇动手机，吹响星光风铃！');
        }
      });
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.control-bar') || ev.target.closest('.hud-link') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate')));
      };

      var chimeFromX = function (clientX) {
        var w = window.innerWidth || 1;
        var norm = (clientX / w - 0.1) / 0.8;
        return Math.floor(Math.max(0, Math.min(0.999, norm)) * NUM_CHIMES);
      };

      var hit = function (clientX, isSwipe) {
        if (!window.CONCERT_AR.markerVisible) return;
        var idx = chimeFromX(clientX);
        if (isSwipe && idx === self.activeChime) return;
        self.activeChime = idx;
        self.strikeChime(idx, 1);
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev)) return;
        self.isPointerDown = true;
        self.activeChime = -1;
        hit(ev.clientX, false);
      }, { passive: true });

      window.addEventListener('pointermove', function (ev) {
        if (!self.isPointerDown || isUi(ev)) return;
        hit(ev.clientX, true);
      }, { passive: true });

      var end = function () {
        self.isPointerDown = false;
        self.activeChime = -1;
      };
      window.addEventListener('pointerup', end, { passive: true });
      window.addEventListener('pointercancel', end, { passive: true });
    },

    strikeChime: function (idx, dir) {
      var ch = this.chimes[idx];
      if (!ch) return;
      var now = performance.now();
      if (now - this.lastChimeAt[idx] < 110) return;
      this.lastChimeAt[idx] = now;

      window.CONCERT_AUDIO.playNote(idx, 0.88);
      ch.angVel += (dir || 1) * (3.2 + Math.random() * 1.1);
      ch.glow = 1.0;

      this.spawnDust(ch.pivot.position.x, ch.pivot.position.y - ch.length * 0.7, ch.pivot.position.z + 0.08, ch.color, 7);

      this.ringCount++;
      this.energy = Math.min(100, this.energy + 9);
      var scoreEl = document.getElementById('hud-score');
      if (scoreEl) scoreEl.textContent = '🎐 ' + this.ringCount;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = this.energy + '%';

      if (this.energy >= 100) {
        this.celebrate();
      }
    },

    triggerBreeze: function (withAudio) {
      var self = this;
      for (var i = 0; i < NUM_CHIMES; i++) {
        (function (idx) {
          setTimeout(function () {
            var ch = self.chimes[idx];
            if (!ch) return;
            ch.angVel += 2.6 + Math.random() * 0.8;
            ch.glow = 0.95;
            if (withAudio) window.CONCERT_AUDIO.playNote(idx, 0.62);
            self.spawnDust(ch.pivot.position.x, ch.pivot.position.y - ch.length * 0.6, ch.pivot.position.z + 0.08, ch.color, 4);
          }, idx * 75);
        })(i);
      }
    },

    celebrate: function () {
      this.energy = 0;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = '0%';
      window.CONCERT_AUDIO.playCelebration();
      window.CONCERT_AR.showToast('🌠 星光流星雨！风铃为你奏响星河');
      this.triggerBreeze(false);
      this.spawnDust(0, 0.8, 0.25, 0xffe98a, 24);
    },

    spawnDust: function (x, y, z, color, count) {
      for (var i = 0; i < count; i++) {
        if (this.dust.length > 90) break;
        var mat = new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xffffff : color,
          transparent: true,
          opacity: 0.95
        });
        var mesh = new THREE.Mesh(this.dustGeo, mat);
        mesh.position.set(x + (Math.random() - 0.5) * 0.45, y + (Math.random() - 0.5) * 0.25, z);
        this.dustGroup.add(mesh);
        this.dust.push({
          mesh: mesh,
          mat: mat,
          vx: (Math.random() - 0.5) * 0.35,
          vy: -(0.28 + Math.random() * 0.55),
          vz: (Math.random() - 0.5) * 0.25,
          life: 0,
          maxLife: 1.05 + Math.random() * 0.65
        });
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      var micEnergy = window.CONCERT_MIC.smoothEnergy || 0;

      // 顶部星核与环绕行星旋转
      this.centerStar.rotation.y += dt * (1.1 + micEnergy * 2.5);
      this.orbitGroup.rotation.y += dt * (0.45 + micEnergy * 1.4);

      // 物理单摆 + 舞台音乐微风驱动
      var breeze = Math.sin(this.time * 1.7) * (0.45 + micEnergy * 4.5);
      for (var i = 0; i < this.chimes.length; i++) {
        var ch = this.chimes[i];
        var stiffness = 14.0 + i * 1.2;
        var damping = 2.1;
        var accel = -stiffness * ch.angle - damping * ch.angVel + breeze * Math.sin(this.time * 2.1 + ch.phaseOffset);
        ch.angVel += accel * dt;
        ch.angle += ch.angVel * dt;
        ch.angle = Math.max(-0.62, Math.min(0.62, ch.angle));
        ch.glow *= Math.exp(-dt * 2.4);

        ch.pivot.rotation.z = ch.angle;
        ch.pivot.rotation.x = Math.sin(this.time * 1.3 + ch.phaseOffset) * (0.04 + micEnergy * 0.14);
        ch.pendant.rotation.y += dt * (1.8 + ch.glow * 6);
        ch.tubeMat.opacity = 0.62 + ch.glow * 0.38 + micEnergy * 0.18;
        var s = 1 + ch.glow * 0.22;
        ch.tube.scale.set(s, 1, s);
      }

      // 飘落星沙更新
      for (var d = this.dust.length - 1; d >= 0; d--) {
        var pt = this.dust[d];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          this.dustGroup.remove(pt.mesh);
          pt.mat.dispose();
          this.dust.splice(d, 1);
          continue;
        }
        var p = pt.life / pt.maxLife;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.mesh.rotation.z += dt * 3.5;
        pt.mesh.scale.setScalar(1 - p * 0.65);
        pt.mat.opacity = 1 - p;
      }
    }
  });
})();
