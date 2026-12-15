/**
 * 方案 2：AR 魔法水晶球 · 音符精灵
 * - 呼应海报水晶球意象：舞台前方浮现发光 3D 水晶球底座与星河内核
 * - 立体发光音符精灵不断从水晶球里飞出，小朋友点击戳破即响起水晶八音盒乐音
 * - 舞台强音/欢呼时水晶球自动喷出彩虹音符精灵，集满触发彩虹星光爆发
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var SPRITE_COLORS = [0xff85c0, 0xffc86b, 0xffe97d, 0x7ef9d0, 0x76d6ff, 0xc39bff, 0xff9ad5];
  var MAX_SPRITES = 14;
  var HIT_PAD_PX = 48;

  AFRAME.registerComponent('ar-crystal-ball', {
    init: function () {
      window.CONCERT_AUDIO.setTimbre('musicbox');
      var root = this.el.object3D;
      this.time = 0;
      this.popCount = 0;
      this.energy = 0;
      this.sprites = [];
      this.particles = [];
      this.waves = [];
      this.pulse = 0;

      // 1. 魔法水晶球主体
      this.globeGroup = new THREE.Group();
      this.globeGroup.position.set(0, -0.15, 0.05);
      root.add(this.globeGroup);

      // 底座（紫金台阶）
      var baseMat = new THREE.MeshStandardMaterial({
        color: 0x6f4bc4, roughness: 0.35, metalness: 0.45, emissive: 0x261254
      });
      var base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.24, 28), baseMat);
      base.position.set(0, -0.62, 0);
      this.globeGroup.add(base);

      var goldTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.44, 0.032, 12, 48),
        new THREE.MeshBasicMaterial({ color: 0xffe28a })
      );
      goldTrim.rotation.x = Math.PI / 2;
      goldTrim.position.set(0, -0.50, 0);
      this.globeGroup.add(goldTrim);

      // 内部发光星核
      this.coreMesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.24, 1),
        new THREE.MeshBasicMaterial({ color: 0xffc9ef, wireframe: true, transparent: true, opacity: 0.85 })
      );
      this.globeGroup.add(this.coreMesh);

      this.innerStar = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.15, 0),
        new THREE.MeshBasicMaterial({ color: 0xffe88c })
      );
      this.globeGroup.add(this.innerStar);

      // 透明玻璃球壳
      this.shellMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.58, 28, 20),
        new THREE.MeshPhongMaterial({
          color: 0xdcc6ff,
          emissive: 0x3b1f78,
          specular: 0xffffff,
          shininess: 90,
          transparent: true,
          opacity: 0.30,
          depthWrite: false
        })
      );
      this.globeGroup.add(this.shellMesh);

      // 两条倾斜光环
      this.orbit1 = new THREE.Mesh(
        new THREE.TorusGeometry(0.76, 0.018, 10, 56),
        new THREE.MeshBasicMaterial({ color: 0xffe49e, transparent: true, opacity: 0.78 })
      );
      this.orbit1.rotation.set(0.65, 0.3, 0);
      this.globeGroup.add(this.orbit1);

      this.orbit2 = new THREE.Mesh(
        new THREE.TorusGeometry(0.88, 0.014, 10, 56),
        new THREE.MeshBasicMaterial({ color: 0x8ef6ff, transparent: true, opacity: 0.62 })
      );
      this.orbit2.rotation.set(-0.55, 0.4, 0.4);
      this.globeGroup.add(this.orbit2);

      // 2. 精灵、粒子与光波容器
      this.spriteGroup = new THREE.Group();
      root.add(this.spriteGroup);
      this.particleGroup = new THREE.Group();
      root.add(this.particleGroup);
      this.waveGroup = new THREE.Group();
      root.add(this.waveGroup);

      // 共享几何体
      this.noteHeadGeo = new THREE.SphereGeometry(0.095, 14, 12);
      this.noteStemGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8);
      this.noteFlagGeo = new THREE.BoxGeometry(0.12, 0.055, 0.025);
      this.bubbleGeo = new THREE.SphereGeometry(0.20, 14, 12);
      this.starGeo = new THREE.OctahedronGeometry(0.05, 0);
      this.waveGeo = new THREE.RingGeometry(0.45, 0.52, 40);

      // 初始释放 8 个音符精灵
      for (var i = 0; i < 8; i++) {
        this.spawnSprite(true);
      }

      this._bindPointer();
      this._bindMic();
      this._bindControls();
    },

    _bindControls: function () {
      var self = this;
      var spawnBtn = document.getElementById('btn-spawn-wave');
      if (spawnBtn) {
        spawnBtn.addEventListener('click', function () {
          self.triggerFountain(3, true);
        });
      }
      var btns = document.querySelectorAll('[data-timbre]');
      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var t = btn.getAttribute('data-timbre');
          window.CONCERT_AUDIO.setTimbre(t);
          window.CONCERT_AUDIO.playNote(4, 0.65);
          btns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        });
      });
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function () {
        if (!window.CONCERT_AR.markerVisible) return;
        self.triggerFountain(2, false);
      });
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.control-bar') || ev.target.closest('.hud-link') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate')));
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !window.CONCERT_AR.markerVisible) return;
        self.handleTap(ev.clientX, ev.clientY);
      }, { passive: true });
    },

    spawnSprite: function (spreadImmediate) {
      if (this.sprites.length >= MAX_SPRITES) return;
      var noteIdx = Math.floor(Math.random() * 7);
      var color = SPRITE_COLORS[noteIdx];

      var group = new THREE.Group();
      var noteMat = new THREE.MeshBasicMaterial({ color: color });
      var head = new THREE.Mesh(this.noteHeadGeo, noteMat);
      head.scale.set(1.15, 0.85, 0.85);
      head.rotation.z = 0.35;
      group.add(head);

      var stem = new THREE.Mesh(this.noteStemGeo, noteMat);
      stem.position.set(0.08, 0.14, 0);
      group.add(stem);

      var flag = new THREE.Mesh(this.noteFlagGeo, noteMat);
      flag.position.set(0.14, 0.25, 0);
      flag.rotation.z = -0.35;
      group.add(flag);

      // 外围透明魔法泡泡
      var bubbleMat = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      });
      var bubble = new THREE.Mesh(this.bubbleGeo, bubbleMat);
      bubble.position.set(0.04, 0.08, 0);
      group.add(bubble);

      var ang = Math.random() * Math.PI * 2;
      var rad = 0.72 + Math.random() * 0.78;
      var targetY = -0.35 + Math.random() * 1.35;
      var targetZ = 0.10 + Math.random() * 0.65;

      if (spreadImmediate) {
        group.position.set(Math.cos(ang) * rad, targetY, targetZ);
      } else {
        group.position.set(0, -0.1, 0.1);
        group.scale.setScalar(0.15);
      }

      this.spriteGroup.add(group);
      this.sprites.push({
        group: group,
        noteMat: noteMat,
        bubbleMat: bubbleMat,
        noteIdx: noteIdx,
        color: color,
        angle: ang,
        radius: rad,
        angularSpeed: (Math.random() < 0.5 ? 1 : -1) * (0.32 + Math.random() * 0.38),
        baseY: targetY,
        baseZ: targetZ,
        bobPhase: Math.random() * Math.PI * 2,
        age: spreadImmediate ? 1.5 : 0,
        spinBoost: 0
      });
    },

    triggerFountain: function (count, withSound) {
      this.pulse = 1.0;
      if (withSound) window.CONCERT_AUDIO.playNote(Math.floor(Math.random() * 7), 0.55);
      this.spawnWave(0xffe57f);
      for (var i = 0; i < count; i++) this.spawnSprite(false);
      // 现有精灵一起欢呼旋转
      for (var j = 0; j < this.sprites.length; j++) {
        this.sprites[j].spinBoost = 6.5;
      }
    },

    handleTap: function (clientX, clientY) {
      var sceneEl = window.CONCERT_AR.sceneEl;
      var camera = sceneEl && sceneEl.camera;
      var canvas = sceneEl && sceneEl.renderer && sceneEl.renderer.domElement;
      if (!camera || !canvas) return;

      window.CONCERT_AR.syncProjectionInverse(camera);
      camera.updateMatrixWorld(true);
      this.spriteGroup.updateMatrixWorld(true);
      var rect = canvas.getBoundingClientRect();
      var v = new THREE.Vector3();

      var bestIdx = -1;
      var bestDist = HIT_PAD_PX;

      for (var i = 0; i < this.sprites.length; i++) {
        var sp = this.sprites[i];
        sp.group.getWorldPosition(v);
        v.project(camera);
        if (!isFinite(v.x) || !isFinite(v.y)) continue;
        var sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
        var sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
        var d = Math.hypot(clientX - sx, clientY - sy);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        this.popSprite(bestIdx);
      } else {
        // 没点中精灵时，水晶球发出魔法波纹 + 补精灵，保证小朋友怎么点都有快乐反馈
        this.triggerFountain(2, true);
      }
    },

    popSprite: function (idx) {
      var sp = this.sprites[idx];
      if (!sp) return;
      window.CONCERT_AUDIO.playNote(sp.noteIdx, 0.92);
      this.spawnBurst(sp.group.position.x, sp.group.position.y, sp.group.position.z, sp.color, 12);

      this.spriteGroup.remove(sp.group);
      sp.noteMat.dispose();
      sp.bubbleMat.dispose();
      this.sprites.splice(idx, 1);

      this.popCount++;
      this.energy = Math.min(100, this.energy + 9);
      this.pulse = 0.7;

      var scoreEl = document.getElementById('hud-score');
      if (scoreEl) scoreEl.textContent = '🎵 ' + this.popCount;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = this.energy + '%';

      // 立刻从水晶球里长出一颗新的音符精灵
      this.spawnSprite(false);

      if (this.energy >= 100) {
        this.celebrate();
      }
    },

    celebrate: function () {
      this.energy = 0;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = '0%';
      window.CONCERT_AUDIO.playCelebration();
      window.CONCERT_AR.showToast('🌈 水晶球彩虹绽放！小小音乐家太棒啦');
      this.spawnWave(0xff85c0);
      this.spawnWave(0x7ef9ff);
      this.spawnBurst(0, 0.1, 0.2, 0xffe57f, 26);
      for (var i = 0; i < 4; i++) this.spawnSprite(false);
    },

    spawnBurst: function (x, y, z, color, count) {
      for (var i = 0; i < count; i++) {
        if (this.particles.length > 90) break;
        var mat = new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xffffff : color,
          transparent: true,
          opacity: 0.95
        });
        var mesh = new THREE.Mesh(this.starGeo, mat);
        mesh.position.set(x, y, z);
        var a = Math.random() * Math.PI * 2;
        var b = (Math.random() - 0.5) * Math.PI;
        var spd = 0.45 + Math.random() * 0.9;
        this.particleGroup.add(mesh);
        this.particles.push({
          mesh: mesh,
          mat: mat,
          vx: Math.cos(a) * Math.cos(b) * spd,
          vy: Math.sin(b) * spd + 0.3,
          vz: Math.sin(a) * Math.cos(b) * spd,
          life: 0,
          maxLife: 0.7 + Math.random() * 0.45
        });
      }
    },

    spawnWave: function (color) {
      var mat = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide
      });
      var mesh = new THREE.Mesh(this.waveGeo, mat);
      mesh.position.set(0, -0.1, 0.1);
      this.waveGroup.add(mesh);
      this.waves.push({ mesh: mesh, mat: mat, life: 0, maxLife: 0.85 });
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      var micEnergy = window.CONCERT_MIC.smoothEnergy || 0;
      this.pulse *= Math.exp(-dt * 4.2);

      // 水晶球星核与光环旋转
      var spin = 0.65 + micEnergy * 2.4 + this.pulse * 2.0;
      this.coreMesh.rotation.y += dt * spin;
      this.coreMesh.rotation.x += dt * spin * 0.5;
      this.innerStar.rotation.y -= dt * spin * 1.4;
      this.orbit1.rotation.z += dt * (0.55 + micEnergy * 1.8);
      this.orbit2.rotation.z -= dt * (0.42 + micEnergy * 1.5);
      var globeScale = 1 + this.pulse * 0.14 + micEnergy * 0.08;
      this.globeGroup.scale.setScalar(globeScale);

      // 音符精灵绕球飘舞
      for (var i = 0; i < this.sprites.length; i++) {
        var sp = this.sprites[i];
        sp.age += dt;
        sp.angle += dt * sp.angularSpeed * (1 + micEnergy * 1.2);
        sp.bobPhase += dt * (1.8 + micEnergy * 1.5);
        sp.spinBoost *= Math.exp(-dt * 3.5);

        var k = Math.min(1, sp.age / 0.65);
        var ease = 1 - Math.pow(1 - k, 3);
        var tx = Math.cos(sp.angle) * sp.radius * ease;
        var ty = sp.baseY * ease + Math.sin(sp.bobPhase) * 0.12;
        var tz = sp.baseZ * ease + Math.sin(sp.angle) * 0.25 * ease;

        sp.group.position.set(tx, ty, tz);
        sp.group.scale.setScalar(0.2 + 0.85 * ease);
        sp.group.rotation.y += dt * (1.2 + sp.spinBoost);
      }

      // 粒子更新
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
        pt.mesh.rotation.z += dt * 4;
        pt.mesh.scale.setScalar(1 - prog * 0.7);
        pt.mat.opacity = 1 - prog;
      }

      // 光波更新
      for (var w = this.waves.length - 1; w >= 0; w--) {
        var wv = this.waves[w];
        wv.life += dt;
        if (wv.life >= wv.maxLife) {
          this.waveGroup.remove(wv.mesh);
          wv.mat.dispose();
          this.waves.splice(w, 1);
          continue;
        }
        var wp = wv.life / wv.maxLife;
        wv.mesh.scale.setScalar(0.6 + wp * 3.2);
        wv.mat.opacity = (1 - wp) * 0.72;
      }
    }
  });
})();
