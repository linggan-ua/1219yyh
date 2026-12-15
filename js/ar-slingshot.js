/**
 * 方案 #1：AR 音符弹弓大炮 (AR Musical Slingshot Fireworks Cannon)
 * - 底部鎏金星光 Y 型弹弓 + 实时拉伸发光能量皮筋 + 3D 抛物线瞄准虚线轨迹
 * - 下拉蓄力松手（或 3 岁+ 小朋友直接点按屏幕）将发光 3D 音符炮弹“咻”地射向舞台大屏靶心，
 *   砸中靶心或环绕水晶星铃炸出满屏 3D 五彩礼花烟花与立体声和弦！
 * - 支持切换「星光音符弹 / 彩虹三连弹 / 交响礼花炮」，舞台重鼓同步引爆烟花齐射
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var AMMO_COLORS = [0xff6b9d, 0xffd43b, 0x72f6ff, 0xc084fc, 0x69db7c, 0xff922b];

  AFRAME.registerComponent('ar-note-slingshot', {
    init: function () {
      var FX = window.CONCERT_FX;
      var root = this.el.object3D;
      this.time = 0;
      this.hits = 0;
      this.combo = 0;
      this.lastHitAt = 0;
      this.energy = 0;
      this.ammoMode = 'single'; // 'single' | 'triple' | 'super'

      // 弹弓拉拽状态
      this.dragging = false;
      this.dragStart = { x: 0, y: 0 };
      this.pullX = 0; // -1 .. +1
      this.pullY = 0; // 0 .. 1 (下拉蓄力强度)
      this.recoilZ = 0;
      this.targetRecoil = 0;
      this.bandSnap = 0;

      this.projectiles = [];
      this.fireworks = [];
      this.shockwaves = [];
      this.bells = [];

      // 1. 舞台大屏端的 3D 靶心与环绕水晶星铃 (z = 0.04)
      this.targetGroup = new THREE.Group();
      this.targetGroup.position.set(0, 0.24, 0.04);
      root.add(this.targetGroup);
      this._buildStageTarget(FX);

      // 2. 前景底部鎏金星光 3D 弹弓 (y = -0.96, z = 0.96)
      this.slingOrigin = new THREE.Vector3(0, -0.96, 0.96);
      this.slingGroup = new THREE.Group();
      this.slingGroup.position.copy(this.slingOrigin);
      root.add(this.slingGroup);
      this._buildSlingshot(FX);

      // 3. 3D 抛物线瞄准预览点列
      this.aimDots = [];
      this.aimGroup = new THREE.Group();
      root.add(this.aimGroup);
      var dotGeo = new THREE.SphereGeometry(0.028, 8, 8);
      for (var d = 0; d < 12; d++) {
        var dMat = new THREE.MeshBasicMaterial({
          color: 0xffe484,
          transparent: true,
          opacity: 0.92 - d * 0.06
        });
        var dot = new THREE.Mesh(dotGeo, dMat);
        dot.visible = false;
        this.aimGroup.add(dot);
        this.aimDots.push(dot);
      }

      // 4. 飞行炮弹与烟花粒子容器
      this.projGroup = new THREE.Group();
      root.add(this.projGroup);
      this.fxGroup = new THREE.Group();
      root.add(this.fxGroup);
      this.sparkGeo = new THREE.OctahedronGeometry(0.048, 0);

      this._bindPointer();
      this._bindMic();
      this._bindButtons();
    },

    _buildStageTarget: function (FX) {
      var env = FX.studioEnvMap();
      var goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd56b, emissive: 0x6e4400, emissiveIntensity: 0.35,
        roughness: 0.16, metalness: 0.88, envMap: env
      });
      var pinkMat = new THREE.MeshStandardMaterial({
        color: 0xff7eb8, emissive: 0x66123a, emissiveIntensity: 0.4,
        roughness: 0.2, metalness: 0.45, envMap: env
      });

      this.targetGlow = FX.makeGlowSprite(0xff85c0, 2.4, false);
      this.targetGlow.position.z = -0.05;
      this.targetGroup.add(this.targetGlow);

      // 靶心秘术星阵底纹
      var runeMat = new THREE.MeshBasicMaterial({
        map: FX.arcaneRingTexture('#ffe082', '#ff6b9d'),
        transparent: true, opacity: 0.62,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      this.targetRune = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 1.88), runeMat);
      this.targetGroup.add(this.targetRune);

      // 同心立体金环 + 红心发光八面星核
      var outer = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.026, 12, 56), goldMat);
      var mid = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.022, 10, 44), pinkMat);
      this.bullseye = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.20, 0),
        new THREE.MeshStandardMaterial({
          color: 0xffe484, emissive: 0xff922b, emissiveIntensity: 0.65,
          roughness: 0.15, metalness: 0.75, envMap: env
        })
      );
      this.targetGroup.add(outer);
      this.targetGroup.add(mid);
      this.targetGroup.add(this.bullseye);

      // 6 颗环绕靶心公转的水晶星铃靶子
      this.bellOrbit = new THREE.Group();
      this.targetGroup.add(this.bellOrbit);
      for (var i = 0; i < 6; i++) {
        var a = (i / 6) * Math.PI * 2;
        var col = AMMO_COLORS[i];
        var bMat = new THREE.MeshStandardMaterial({
          color: col, emissive: col, emissiveIntensity: 0.42,
          roughness: 0.16, metalness: 0.45, envMap: env
        });
        var bell = new THREE.Group();
        bell.position.set(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.06);
        var gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.125, 0), bMat);
        var ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 8, 20), goldMat);
        bell.add(gem);
        bell.add(ring);
        bell.add(FX.makeGlowSprite(col, 0.46, false));
        this.bellOrbit.add(bell);
        this.bells.push({ group: bell, mat: bMat, hex: col, hitFlash: 0 });
      }
    },

    _buildSlingshot: function (FX) {
      var env = FX.studioEnvMap();
      var goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd56b, emissive: 0x5c3600, emissiveIntensity: 0.25,
        roughness: 0.18, metalness: 0.88, envMap: env
      });
      var roseMat = new THREE.MeshStandardMaterial({
        color: 0xff6b9d, emissive: 0x521030, emissiveIntensity: 0.3,
        roughness: 0.22, metalness: 0.38, envMap: env
      });

      // 底部握柄 + 左右优雅弯曲 Y 型叉臂
      var grip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.26, 16), roseMat);
      grip.position.set(0, -0.14, 0);
      this.slingGroup.add(grip);

      var collar = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.018, 10, 24), goldMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, -0.02, 0);
      this.slingGroup.add(collar);

      this.leftTip = new THREE.Vector3(-0.27, 0.24, 0);
      this.rightTip = new THREE.Vector3(0.27, 0.24, 0);

      for (var s = -1; s <= 1; s += 2) {
        var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.36, 12), goldMat);
        arm.position.set(s * 0.14, 0.11, 0);
        arm.rotation.z = -s * 0.68;
        this.slingGroup.add(arm);

        var tipOrb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), roseMat);
        tipOrb.position.set(s * 0.27, 0.24, 0);
        this.slingGroup.add(tipOrb);
      }

      // 左右两条实时拉伸的发光能量皮筋
      this.bandMat = new THREE.MeshBasicMaterial({ color: 0xffe484, transparent: true, opacity: 0.92 });
      var bandGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 8);
      this.bandL = new THREE.Mesh(bandGeo, this.bandMat);
      this.bandR = new THREE.Mesh(bandGeo, this.bandMat);
      this.slingGroup.add(this.bandL);
      this.slingGroup.add(this.bandR);

      // 弹兜里待发射的发光 3D 音符炮弹
      this.loadedOrb = FX.make3DNote(0xffd43b, 0.92);
      this.loadedOrb.position.set(0, 0.22, 0.02);
      this.slingGroup.add(this.loadedOrb);

      this._updateBands(0, 0.22, 0.02);
    },

    _updateBands: function (px, py, pz) {
      var pouch = new THREE.Vector3(px, py, pz);
      this._placeSegment(this.bandL, this.leftTip, pouch);
      this._placeSegment(this.bandR, this.rightTip, pouch);
    },

    _placeSegment: function (mesh, a, b) {
      var dir = new THREE.Vector3().subVectors(b, a);
      var len = Math.max(0.01, dir.length());
      mesh.position.copy(a).addScaledVector(dir, 0.5);
      mesh.scale.set(1, len, 1);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    },

    _bindButtons: function () {
      var self = this;
      var btns = document.querySelectorAll('[data-ammo]');
      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          self.ammoMode = btn.getAttribute('data-ammo');
          btns.forEach(function (b) { b.classList.toggle('active', b === btn); });
          window.CONCERT_AUDIO.playNote(self.ammoMode === 'super' ? 6 : (self.ammoMode === 'triple' ? 4 : 2), 0.7, 'harp');
        });
      });
      var btnSalvo = document.getElementById('btn-auto-salvo');
      if (btnSalvo) {
        btnSalvo.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          self.fireSalvo();
        });
      }
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function () {
        if (!window.CONCERT_AR.isActive()) return;
        // 舞台鼓点共振：自动向大屏靶心发射一发金色音符礼花弹！
        self.launchShell((Math.random() - 0.5) * 0.45, 0.72, 0xffd43b, false);
      });
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.control-bar') || ev.target.closest('.hud-btn') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate') || ev.target.closest('.scan-preview-tip')));
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !window.CONCERT_AR.isActive()) return;
        window.CONCERT_AUDIO.ensureContext();
        self.dragging = true;
        self.dragStart = { x: ev.clientX, y: ev.clientY };
        self.pullX = 0;
        self.pullY = 0;
      }, { passive: true });

      window.addEventListener('pointermove', function (ev) {
        if (!self.dragging || isUi(ev)) return;
        var dx = ev.clientX - self.dragStart.x;
        var dy = ev.clientY - self.dragStart.y;
        // 像愤怒的小鸟一样：向下拉蓄力，向左拉瞄右边，向右拉瞄左边
        self.pullX = Math.max(-1, Math.min(1, dx / 130));
        self.pullY = Math.max(0, Math.min(1, dy / 150));
      }, { passive: true });

      var release = function (ev) {
        if (!self.dragging) return;
        self.dragging = false;
        self._hideAimDots();

        if (self.pullY > 0.14) {
          // 经典弹弓拉拽松手发射！
          var aimX = -self.pullX * 1.15;
          var power = Math.max(0.45, self.pullY);
          self.fireByMode(aimX, power);
        } else {
          // 3 岁+ 友好：直接点击屏幕任意位置也能自动瞄准开炮！
          var w = window.innerWidth || 1;
          var h = window.innerHeight || 1;
          var tapX = ((ev.clientX || self.dragStart.x) / w - 0.5) * 2.1;
          var tapPower = Math.max(0.55, Math.min(1.0, 1.15 - (ev.clientY || self.dragStart.y) / h));
          self.fireByMode(tapX, tapPower);
        }

        self.pullX = 0;
        self.pullY = 0;
        self.bandSnap = 1.0;
      };

      window.addEventListener('pointerup', release, { passive: true });
      window.addEventListener('pointercancel', release, { passive: true });
    },

    _hideAimDots: function () {
      for (var i = 0; i < this.aimDots.length; i++) this.aimDots[i].visible = false;
    },

    fireByMode: function (aimX, power) {
      if (this.ammoMode === 'triple') {
        this.launchShell(aimX - 0.42, power, AMMO_COLORS[0], false);
        this.launchShell(aimX, power, AMMO_COLORS[2], false);
        this.launchShell(aimX + 0.42, power, AMMO_COLORS[1], false);
        window.CONCERT_AUDIO.playDrum('tom', 0.65);
      } else if (this.ammoMode === 'super') {
        this.launchShell(aimX, power, 0xffd43b, true);
        window.CONCERT_AUDIO.playDrum('kick', 0.9);
      } else {
        var col = AMMO_COLORS[this.hits % AMMO_COLORS.length];
        this.launchShell(aimX, power, col, false);
        window.CONCERT_AUDIO.playDrum('tom', 0.55);
      }
      window.CONCERT_AUDIO.playMelodyStep('harp', 0.72);
    },

    fireSalvo: function () {
      var self = this;
      window.CONCERT_AR.showToast('🎆 音符大炮五连发齐射！');
      [-0.75, -0.38, 0, 0.38, 0.75].forEach(function (ax, idx) {
        setTimeout(function () {
          self.launchShell(ax, 0.85, AMMO_COLORS[idx % AMMO_COLORS.length], idx === 2);
          window.CONCERT_AUDIO.playDrum('tom', 0.5);
        }, idx * 85);
      });
    },

    /** 从弹弓口发射一颗 3D 音符礼花炮弹，沿抛物线砸向舞台靶面 (z = 0.08) */
    launchShell: function (aimX, power, hex, isSuper) {
      var FX = window.CONCERT_FX;
      var p0 = new THREE.Vector3(this.slingOrigin.x, this.slingOrigin.y + 0.22, this.slingOrigin.z);
      var targetY = -0.35 + power * 1.15; // 落点高度映射到靶心附近
      var p2 = new THREE.Vector3(
        Math.max(-1.25, Math.min(1.25, aimX)),
        Math.max(-0.55, Math.min(1.15, targetY)),
        0.08
      );
      var p1 = new THREE.Vector3(
        (p0.x + p2.x) * 0.5,
        Math.max(p0.y, p2.y) + 0.65 + power * 0.35,
        (p0.z + p2.z) * 0.5 + 0.25
      );

      var mesh = FX.make3DNote(hex, isSuper ? 1.35 : 0.95);
      mesh.position.copy(p0);
      this.projGroup.add(mesh);

      this.projectiles.push({
        mesh: mesh,
        hex: hex,
        isSuper: !!isSuper,
        p0: p0,
        p1: p1,
        p2: p2,
        t: 0,
        dur: isSuper ? 0.56 : 0.44
      });
    },

    onShellImpact: function (pr) {
      var FX = window.CONCERT_FX;
      var hitPos = pr.p2;
      this.projGroup.remove(pr.mesh);
      this.targetRecoil = pr.isSuper ? 1.4 : 0.85;

      // 计算落点屏幕坐标用于 2D 飘字
      this.targetGroup.updateMatrixWorld(true);
      var worldHit = hitPos.clone();
      this.el.object3D.localToWorld(worldHit);
      var sc = FX.worldToScreen(worldHit);

      // 判断是否正中红心或击中环绕水晶星铃
      var distCenter = Math.hypot(hitPos.x - 0, hitPos.y - 0.24);
      var hitBell = null;
      var bWorld = new THREE.Vector3();
      for (var i = 0; i < this.bells.length; i++) {
        this.bells[i].group.getWorldPosition(bWorld);
        this.el.object3D.worldToLocal(bWorld);
        if (Math.hypot(hitPos.x - bWorld.x, hitPos.y - bWorld.y) < 0.38) {
          hitBell = this.bells[i];
          break;
        }
      }

      var now = performance.now();
      this.combo = (now - this.lastHitAt < 2400) ? (this.combo + 1) : 1;
      this.lastHitAt = now;
      this.hits++;

      var energyGain = 10;
      if (pr.isSuper) {
        window.CONCERT_AUDIO.playSupernovaChord();
        FX.popupText(sc.x, sc.y, '💥 交响礼花大爆破! +50', '#ffe066');
        this._spawnFirework(hitPos.x, hitPos.y, hitPos.z, pr.hex, 34, true);
        energyGain = 22;
      } else if (distCenter < 0.36) {
        window.CONCERT_AUDIO.playCelebration('celesta');
        window.CONCERT_AUDIO.playDrum('cymbal', 0.6);
        FX.popupText(sc.x, sc.y, '🎯 正中红心! COMBO x' + this.combo, '#ffe066');
        this._spawnFirework(hitPos.x, hitPos.y, hitPos.z, 0xffe066, 26, true);
        energyGain = 18;
      } else if (hitBell) {
        hitBell.hitFlash = 1.0;
        window.CONCERT_AUDIO.playMelodyStep('celesta', 0.96);
        window.CONCERT_AUDIO.playMelodyStep('harp', 0.8);
        FX.popupText(sc.x, sc.y, '🔔 击中星铃! COMBO x' + this.combo, '#72f6ff');
        this._spawnFirework(hitPos.x, hitPos.y, hitPos.z, hitBell.hex, 22, false);
        energyGain = 15;
      } else {
        window.CONCERT_AUDIO.playMelodyStep('celesta', 0.88);
        FX.popupText(sc.x, sc.y, '🎆 +10 ♪', '#ff85c0');
        this._spawnFirework(hitPos.x, hitPos.y, hitPos.z, pr.hex, 16, false);
      }

      var scEl = document.getElementById('hud-score');
      if (scEl) scEl.textContent = '🎆 ' + this.hits;

      this.energy = Math.min(100, this.energy + energyGain);
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = this.energy + '%';
      if (this.energy >= 100) {
        this.energy = 0;
        if (fill) fill.style.width = '0%';
        window.CONCERT_AUDIO.playSupernovaChord();
        window.CONCERT_AR.showToast('🎇 漫天烟花交响盛典！全场绽放');
        this._spawnFirework(0, 0.24, 0.12, 0xff6b9d, 28, true);
        this._spawnFirework(-0.65, 0.45, 0.12, 0x72f6ff, 22, false);
        this._spawnFirework(0.65, 0.45, 0.12, 0xffe066, 22, false);
      }
    },

    _spawnFirework: function (x, y, z, hex, count, withShockwave) {
      if (withShockwave) {
        var rMat = new THREE.MeshBasicMaterial({
          color: hex, transparent: true, opacity: 0.82,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        });
        var ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.26, 36), rMat);
        ring.position.set(x, y, z + 0.02);
        this.fxGroup.add(ring);
        this.shockwaves.push({ mesh: ring, mat: rMat, life: 0, maxLife: 0.72 });
      }

      for (var i = 0; i < count; i++) {
        if (this.fireworks.length > 130) break;
        var col = i % 3 === 0 ? AMMO_COLORS[i % AMMO_COLORS.length] : (i % 4 === 0 ? 0xffffff : hex);
        var mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.96 });
        var m = new THREE.Mesh(this.sparkGeo, mat);
        m.position.set(x, y, z);
        var theta = Math.random() * Math.PI * 2;
        var phi = Math.acos(2 * Math.random() - 1);
        var spd = 0.75 + Math.random() * 1.95;
        this.fxGroup.add(m);
        this.fireworks.push({
          mesh: m, mat: mat,
          vx: Math.sin(phi) * Math.cos(theta) * spd,
          vy: Math.sin(phi) * Math.sin(theta) * spd + 0.35,
          vz: Math.cos(phi) * spd * 0.55 + 0.2,
          life: 0, maxLife: 0.75 + Math.random() * 0.45
        });
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      var micE = window.CONCERT_MIC.smoothEnergy || 0;

      // 1. 舞台靶心旋转 + 被炮弹砸中的后坐力弹簧回弹
      this.targetRecoil *= Math.exp(-dt * 8.5);
      this.targetGroup.position.z = 0.04 - this.targetRecoil * 0.16;
      this.targetGroup.scale.setScalar(1 + this.targetRecoil * 0.12 + micE * 0.08);
      this.targetRune.rotation.z += dt * (0.32 + micE * 1.1);
      this.bellOrbit.rotation.z -= dt * (0.48 + micE * 0.9);
      this.bullseye.rotation.y += dt * 1.8;
      this.bullseye.rotation.x += dt * 1.1;

      for (var b = 0; b < this.bells.length; b++) {
        var bl = this.bells[b];
        bl.hitFlash *= Math.exp(-dt * 6);
        bl.group.scale.setScalar(1 + bl.hitFlash * 0.48);
        bl.mat.emissiveIntensity = 0.42 + bl.hitFlash * 1.1;
      }

      // 2. 弹弓皮筋拉伸 + 抛物线瞄准预览
      this.bandSnap *= Math.exp(-dt * 10);
      if (this.dragging && this.pullY > 0.05) {
        var px = this.pullX * 0.38;
        var py = 0.22 - this.pullY * 0.34;
        var pz = this.pullY * 0.24;
        this._updateBands(px, py, pz);
        this.loadedOrb.position.set(px, py, pz);
        this.loadedOrb.scale.setScalar(0.95 + this.pullY * 0.32);
        this.bandMat.color.setHex(this.pullY > 0.7 ? 0x72f6ff : (this.pullY > 0.35 ? 0xff7eb8 : 0xffe484));

        // 实时更新 3D 抛物线虚线落点预测
        var p0 = new THREE.Vector3(this.slingOrigin.x + px, this.slingOrigin.y + py, this.slingOrigin.z + pz);
        var targetY = -0.35 + Math.max(0.45, this.pullY) * 1.15;
        var p2 = new THREE.Vector3(
          Math.max(-1.25, Math.min(1.25, -this.pullX * 1.15)),
          Math.max(-0.55, Math.min(1.15, targetY)),
          0.08
        );
        var p1 = new THREE.Vector3(
          (p0.x + p2.x) * 0.5,
          Math.max(p0.y, p2.y) + 0.65 + this.pullY * 0.35,
          (p0.z + p2.z) * 0.5 + 0.25
        );
        for (var d = 0; d < this.aimDots.length; d++) {
          var u = (d + 1) / (this.aimDots.length + 1);
          var inv = 1 - u;
          this.aimDots[d].visible = true;
          this.aimDots[d].position.set(
            inv * inv * p0.x + 2 * inv * u * p1.x + u * u * p2.x,
            inv * inv * p0.y + 2 * inv * u * p1.y + u * u * p2.y,
            inv * inv * p0.z + 2 * inv * u * p1.z + u * u * p2.z
          );
        }
      } else {
        var snapOsc = Math.sin(this.time * 42) * this.bandSnap * 0.12;
        this._updateBands(0, 0.22 + snapOsc, 0.02 - snapOsc);
        this.loadedOrb.position.set(0, 0.22 + Math.sin(this.time * 3.5) * 0.025, 0.02);
        this.loadedOrb.rotation.y += dt * 2.2;
        this.loadedOrb.scale.setScalar(0.92);
        this.bandMat.color.setHex(0xffe484);
      }

      // 3. 飞行炮弹推进 + 拖尾星尘
      for (var p = this.projectiles.length - 1; p >= 0; p--) {
        var pr = this.projectiles[p];
        pr.t += dt / pr.dur;
        if (pr.t >= 1) {
          this.projectiles.splice(p, 1);
          this.onShellImpact(pr);
          continue;
        }
        var u1 = 1 - pr.t;
        pr.mesh.position.set(
          u1 * u1 * pr.p0.x + 2 * u1 * pr.t * pr.p1.x + pr.t * pr.t * pr.p2.x,
          u1 * u1 * pr.p0.y + 2 * u1 * pr.t * pr.p1.y + pr.t * pr.t * pr.p2.y,
          u1 * u1 * pr.p0.z + 2 * u1 * pr.t * pr.p1.z + pr.t * pr.t * pr.p2.z
        );
        pr.mesh.rotation.x += dt * 10;
        pr.mesh.rotation.y += dt * 8;
        if (Math.random() < 0.55) {
          this._spawnFirework(pr.mesh.position.x, pr.mesh.position.y, pr.mesh.position.z, pr.hex, 1, false);
        }
      }

      // 4. 烟花粒子与冲击波更新
      for (var w = this.shockwaves.length - 1; w >= 0; w--) {
        var sw = this.shockwaves[w];
        sw.life += dt;
        if (sw.life >= sw.maxLife) {
          this.fxGroup.remove(sw.mesh);
          sw.mat.dispose();
          this.shockwaves.splice(w, 1);
          continue;
        }
        var wp = sw.life / sw.maxLife;
        sw.mesh.scale.setScalar(0.5 + (1 - Math.pow(1 - wp, 3)) * 4.2);
        sw.mat.opacity = (1 - wp) * 0.78;
      }

      for (var f = this.fireworks.length - 1; f >= 0; f--) {
        var fw = this.fireworks[f];
        fw.life += dt;
        if (fw.life >= fw.maxLife) {
          this.fxGroup.remove(fw.mesh);
          fw.mat.dispose();
          this.fireworks.splice(f, 1);
          continue;
        }
        var fp = fw.life / fw.maxLife;
        fw.vx *= 0.96; fw.vy -= 1.85 * dt; fw.vz *= 0.96;
        fw.mesh.position.x += fw.vx * dt;
        fw.mesh.position.y += fw.vy * dt;
        fw.mesh.position.z += fw.vz * dt;
        fw.mesh.rotation.z += dt * 6;
        fw.mesh.scale.setScalar(1 - fp * 0.76);
        fw.mat.opacity = 1 - fp;
      }
    }
  });
})();
