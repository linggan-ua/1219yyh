/**
 * 方案 #11：AR 熊和鱼的奇幻乐队（直接呼应第二章 2.1《一只熊一只鱼》）
 * - 盲盒级精雕 3D 角色：焦糖蜂蜜小熊鼓手（含大鼓/军鼓/铜钹/双鼓槌关节） + 皇冠珊瑚小鱼琴手（含悬浮 7 键彩虹水晶琴）
 * - 点小熊触发狂欢架子鼓 Solo，点小鱼或任意彩虹琴键触发空翻华彩琶音，舞台鼓点一响两只萌宠同步摇头卡点蹦迪！
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var KEY_COLORS = [0xff6b9d, 0xffa94d, 0xffe066, 0x69db7c, 0x4dabf7, 0x9775fa, 0xf783ac];

  AFRAME.registerComponent('ar-bear-fish-band', {
    init: function () {
      var FX = window.CONCERT_FX;
      var root = this.el.object3D;
      this.time = 0;
      this.cheers = 0;
      this.duetEnergy = 0;
      this.bearSolo = 0;
      this.fishSolo = 0;
      this.fishFlip = 0;
      this.beatNod = 0;
      this.drumHitL = 0;
      this.drumHitR = 0;
      this.cymbalShake = 0;
      this.bassPulse = 0;
      this.blinkTimer = 0;
      this.fxNotes = [];

      // 1. 精致星光音乐会小舞台
      this.stageGroup = new THREE.Group();
      this.stageGroup.position.set(0, -0.58, 0.15);
      root.add(this.stageGroup);
      this._buildStage(FX);

      // 2. 左侧：焦糖小熊鼓手 + 皇家架子鼓组
      this.bearRoot = new THREE.Group();
      this.bearRoot.position.set(-0.66, -0.44, 0.22);
      this.bearRoot.rotation.y = 0.22;
      root.add(this.bearRoot);
      this._buildBearAndDrums(FX);

      // 3. 右侧：皇冠小鱼琴手 + 7 键彩虹悬浮水晶琴
      this.fishRoot = new THREE.Group();
      this.fishRoot.position.set(0.66, -0.20, 0.24);
      this.fishRoot.rotation.y = -0.22;
      root.add(this.fishRoot);
      this._buildFishAndPiano(FX);

      // 4. 飘飞音符层
      this.fxGroup = new THREE.Group();
      root.add(this.fxGroup);

      this._bindPointer();
      this._bindMic();
      this._bindButtons();
    },

    _buildStage: function (FX) {
      var env = FX.studioEnvMap();
      var deckMat = new THREE.MeshStandardMaterial({
        color: 0x361e70, emissive: 0x150838, emissiveIntensity: 0.35,
        roughness: 0.35, metalness: 0.3, envMap: env
      });
      var goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd56b, emissive: 0x6e4400, emissiveIntensity: 0.28,
        roughness: 0.18, metalness: 0.88, envMap: env
      });

      var deck = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.52, 0.16, 40), deckMat);
      deck.scale.set(1.12, 1, 0.68);
      this.stageGroup.add(deck);

      var rim = new THREE.Mesh(new THREE.TorusGeometry(1.44, 0.032, 10, 48), goldMat);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1.12, 0.68, 1);
      rim.position.y = 0.07;
      this.stageGroup.add(rim);

      // 7 盏暖金舞台脚灯
      var bulbGeo = new THREE.SphereGeometry(0.038, 10, 10);
      var bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff0b3 });
      for (var i = 0; i < 7; i++) {
        var a = -0.85 + (i / 6) * 1.7;
        var bx = Math.sin(a) * 1.48;
        var bz = Math.cos(a) * 0.92;
        var bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(bx, 0.10, bz);
        this.stageGroup.add(bulb);
      }

      // 左右两束柔和舞台聚光灯锥
      var coneGeo = new THREE.ConeGeometry(0.68, 2.1, 24, 1, true);
      this.spotMatBear = new THREE.MeshBasicMaterial({
        color: 0xffcf66, transparent: true, opacity: 0.12,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      this.spotBear = new THREE.Mesh(coneGeo, this.spotMatBear);
      this.spotBear.position.set(-0.66, 1.05, 0.06);
      this.stageGroup.add(this.spotBear);

      this.spotMatFish = new THREE.MeshBasicMaterial({
        color: 0x72f6ff, transparent: true, opacity: 0.12,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      this.spotFish = new THREE.Mesh(coneGeo, this.spotMatFish);
      this.spotFish.position.set(0.66, 1.05, 0.08);
      this.stageGroup.add(this.spotFish);
    },

    _buildBearAndDrums: function (FX) {
      var env = FX.studioEnvMap();
      var furMat = new THREE.MeshStandardMaterial({
        color: 0xd98a4e, roughness: 0.48, metalness: 0.08, envMap: env
      });
      var creamMat = new THREE.MeshStandardMaterial({
        color: 0xfff1d6, roughness: 0.42, metalness: 0.05, envMap: env
      });
      var redMat = new THREE.MeshStandardMaterial({
        color: 0xe63956, roughness: 0.22, metalness: 0.35, envMap: env
      });
      var goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd56b, roughness: 0.16, metalness: 0.88, envMap: env
      });

      this.bearBodyGroup = new THREE.Group();
      this.bearBodyGroup.position.set(0, 0.28, -0.14);
      this.bearRoot.add(this.bearBodyGroup);

      // 圆滚滚熊身 + 奶油肚皮
      var torso = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 20), furMat);
      torso.scale.set(1.02, 1.08, 0.92);
      this.bearBodyGroup.add(torso);

      var belly = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 16), creamMat);
      belly.scale.set(0.95, 1.02, 0.55);
      belly.position.set(0, -0.02, 0.17);
      this.bearBodyGroup.add(belly);

      // 红色领结
      var bowL = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.09, 10), redMat);
      bowL.rotation.z = -Math.PI / 2; bowL.position.set(-0.04, 0.19, 0.21);
      var bowR = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.09, 10), redMat);
      bowR.rotation.z = Math.PI / 2; bowR.position.set(0.04, 0.19, 0.21);
      var bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), goldMat);
      bowKnot.position.set(0, 0.19, 0.22);
      this.bearBodyGroup.add(bowL); this.bearBodyGroup.add(bowR); this.bearBodyGroup.add(bowKnot);

      // 熊头（可独立点头）
      this.bearHead = new THREE.Group();
      this.bearHead.position.set(0, 0.42, 0.02);
      this.bearBodyGroup.add(this.bearHead);

      var headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 20), furMat);
      headMesh.scale.set(1.08, 0.98, 0.96);
      this.bearHead.add(headMesh);

      // 圆耳朵
      for (var s = -1; s <= 1; s += 2) {
        var ear = new THREE.Mesh(new THREE.SphereGeometry(0.088, 16, 14), furMat);
        ear.scale.set(1, 1, 0.6);
        ear.position.set(s * 0.19, 0.19, -0.02);
        var innerEar = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), creamMat);
        innerEar.scale.set(1, 1, 0.45);
        innerEar.position.set(s * 0.19, 0.19, 0.015);
        this.bearHead.add(ear);
        this.bearHead.add(innerEar);
      }

      // 奶油吻部 + 巧克力鼻头
      var muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 14), creamMat);
      muzzle.scale.set(1.18, 0.86, 0.72);
      muzzle.position.set(0, -0.045, 0.20);
      this.bearHead.add(muzzle);

      var nose = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0x2b1810, roughness: 0.18 })
      );
      nose.scale.set(1.25, 0.88, 0.8);
      nose.position.set(0, -0.015, 0.265);
      this.bearHead.add(nose);

      // 灵动大眼 + 腮红
      this.bearEyeL = FX.makeCuteEye(0.034); this.bearEyeL.position.set(-0.09, 0.04, 0.215);
      this.bearEyeR = FX.makeCuteEye(0.034); this.bearEyeR.position.set(0.09, 0.04, 0.215);
      this.bearHead.add(this.bearEyeL); this.bearHead.add(this.bearEyeR);

      var blushMat = new THREE.MeshBasicMaterial({ color: 0xff85a2 });
      var blL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), blushMat);
      blL.scale.set(1.3, 0.7, 0.4); blL.position.set(-0.15, -0.03, 0.20);
      var blR = blL.clone(); blR.position.x = 0.15;
      this.bearHead.add(blL); this.bearHead.add(blR);

      // 左右挥槌手臂 + 鼓槌
      this.bearArmL = this._makeBearArm(furMat, creamMat, goldMat, -1);
      this.bearArmR = this._makeBearArm(furMat, creamMat, goldMat, 1);
      this.bearBodyGroup.add(this.bearArmL);
      this.bearBodyGroup.add(this.bearArmR);

      // 架子鼓组（大鼓 + 军鼓 + 金铜钹）
      this.drumGroup = new THREE.Group();
      this.drumGroup.position.set(0, 0.08, 0.24);
      this.bearRoot.add(this.drumGroup);

      this.bassDrum = new THREE.Group();
      var bdShell = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.24, 24), redMat);
      bdShell.rotation.x = Math.PI / 2;
      var bdSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.25, 24), creamMat);
      bdSkin.rotation.x = Math.PI / 2;
      var bdRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 10, 32), goldMat);
      bdRim.position.z = 0.12;
      var bdStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), goldMat);
      bdStar.scale.set(1, 1, 0.25); bdStar.position.z = 0.13;
      this.bassDrum.add(bdShell); this.bassDrum.add(bdSkin); this.bassDrum.add(bdRim); this.bassDrum.add(bdStar);
      this.drumGroup.add(this.bassDrum);

      // 军鼓
      var snare = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.10, 20), redMat);
      snare.position.set(-0.24, 0.16, -0.06);
      var snareTop = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.132, 0.106, 20), creamMat);
      snareTop.position.copy(snare.position);
      this.drumGroup.add(snare); this.drumGroup.add(snareTop);

      // 铜钹与支架
      var stand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.42, 8), goldMat);
      stand.position.set(0.26, 0.18, -0.06);
      this.drumGroup.add(stand);
      this.cymbal = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.012, 24), goldMat);
      this.cymbal.position.set(0.26, 0.39, -0.06);
      this.cymbal.rotation.z = -0.18;
      this.drumGroup.add(this.cymbal);
    },

    _makeBearArm: function (furMat, creamMat, goldMat, side) {
      var pivot = new THREE.Group();
      pivot.position.set(side * 0.23, 0.12, 0.06);
      var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.055, 0.24, 12), furMat);
      arm.position.set(0, -0.08, 0.10);
      arm.rotation.x = 1.05;
      pivot.add(arm);

      var stick = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.28, 8), creamMat);
      stick.position.set(0, -0.13, 0.27);
      stick.rotation.x = 1.35;
      pivot.add(stick);

      var tip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), goldMat);
      tip.position.set(0, -0.16, 0.40);
      pivot.add(tip);
      return pivot;
    },

    _buildFishAndPiano: function (FX) {
      var env = FX.studioEnvMap();
      var coralMat = new THREE.MeshStandardMaterial({
        color: 0xff6b6b, emissive: 0x5c1124, emissiveIntensity: 0.24,
        roughness: 0.18, metalness: 0.22, envMap: env
      });
      var pearlMat = new THREE.MeshStandardMaterial({
        color: 0xfff3e6, roughness: 0.22, metalness: 0.15, envMap: env
      });
      var finMat = new THREE.MeshStandardMaterial({
        color: 0xffb3c6, emissive: 0x731940, emissiveIntensity: 0.3,
        roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.86, side: THREE.DoubleSide
      });
      var goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd56b, roughness: 0.16, metalness: 0.88, envMap: env
      });

      this.fishActor = new THREE.Group();
      this.fishActor.position.set(0, 0.24, -0.05);
      this.fishRoot.add(this.fishActor);

      // 圆润盲盒小金鱼身体 + 珍珠肚皮
      var body = new THREE.Mesh(new THREE.SphereGeometry(0.23, 24, 20), coralMat);
      body.scale.set(0.96, 1.04, 1.18);
      this.fishActor.add(body);

      var belly = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 16), pearlMat);
      belly.scale.set(0.88, 0.88, 0.92);
      belly.position.set(0, -0.055, 0.08);
      this.fishActor.add(belly);

      // 迷你黄金小皇冠
      var crown = new THREE.Group();
      crown.position.set(0, 0.24, 0.02);
      crown.rotation.z = -0.12;
      var cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.06, 12), goldMat);
      crown.add(cBase);
      for (var c = 0; c < 5; c++) {
        var ca = (c / 5) * Math.PI * 2;
        var spike = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.065, 6), goldMat);
        spike.position.set(Math.cos(ca) * 0.068, 0.055, Math.sin(ca) * 0.068);
        crown.add(spike);
      }
      this.fishActor.add(crown);

      // 水汪汪大眼睛 + 嘟嘟小嘴
      this.fishEyeL = FX.makeCuteEye(0.04); this.fishEyeL.position.set(-0.11, 0.04, 0.21);
      this.fishEyeR = FX.makeCuteEye(0.04); this.fishEyeR.position.set(0.11, 0.04, 0.21);
      this.fishActor.add(this.fishEyeL); this.fishActor.add(this.fishEyeR);

      var mouth = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.01, 8, 16), pearlMat);
      mouth.position.set(0, -0.04, 0.265);
      this.fishActor.add(mouth);

      // 左右灵动弹琴胸鳍 + 飘逸双尾鳍
      this.finL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), finMat);
      this.finL.scale.set(1.4, 0.28, 0.8);
      this.finL.position.set(-0.22, -0.04, 0.08);
      this.finR = this.finL.clone();
      this.finR.position.x = 0.22;
      this.fishActor.add(this.finL);
      this.fishActor.add(this.finR);

      this.tailPivot = new THREE.Group();
      this.tailPivot.position.set(0, 0.02, -0.24);
      var tail1 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), finMat);
      tail1.scale.set(0.45, 1.25, 1.35); tail1.position.set(-0.07, 0.04, -0.14); tail1.rotation.y = -0.35;
      var tail2 = tail1.clone(); tail2.position.x = 0.07; tail2.rotation.y = 0.35;
      this.tailPivot.add(tail1); this.tailPivot.add(tail2);
      this.fishActor.add(this.tailPivot);

      this.fishActor.add(FX.makeGlowSprite(0x72f6ff, 0.85, false));

      // 悬浮 7 键弧形彩虹水晶钢琴
      this.pianoGroup = new THREE.Group();
      this.pianoGroup.position.set(0, -0.14, 0.26);
      this.fishRoot.add(this.pianoGroup);
      this.pianoKeys = [];

      for (var k = 0; k < 7; k++) {
        var norm = (k / 6) * 2 - 1;
        var ka = norm * 0.62;
        var kx = Math.sin(ka) * 0.44;
        var kz = Math.cos(ka) * 0.16;
        var keyMat = new THREE.MeshStandardMaterial({
          color: KEY_COLORS[k],
          emissive: KEY_COLORS[k],
          emissiveIntensity: 0.35,
          roughness: 0.15,
          metalness: 0.3,
          envMap: env
        });
        var keyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.038, 0.20), keyMat);
        keyMesh.position.set(kx, 0, kz);
        keyMesh.rotation.y = ka;
        this.pianoGroup.add(keyMesh);
        this.pianoKeys.push({ mesh: keyMesh, mat: keyMat, press: 0, baseHex: KEY_COLORS[k] });
      }
    },

    _bindButtons: function () {
      var self = this;
      var bBear = document.getElementById('btn-bear-solo');
      if (bBear) bBear.addEventListener('click', function () {
        window.CONCERT_AUDIO.ensureContext();
        self.triggerBearSolo(window.innerWidth * 0.32, window.innerHeight * 0.48);
      });
      var bFish = document.getElementById('btn-fish-solo');
      if (bFish) bFish.addEventListener('click', function () {
        window.CONCERT_AUDIO.ensureContext();
        self.triggerFishSolo(window.innerWidth * 0.68, window.innerHeight * 0.48);
      });
      var bDuet = document.getElementById('btn-duet-finale');
      if (bDuet) bDuet.addEventListener('click', function () {
        window.CONCERT_AUDIO.ensureContext();
        self.triggerDuetFinale();
      });
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function (peak) {
        if (!window.CONCERT_AR.isActive()) return;
        self.beatNod = 1.0;
        self.bassPulse = 0.8 + peak;
        self.drumHitL = 0.9;
        var kIdx = Math.floor(Math.random() * 7);
        self.pianoKeys[kIdx].press = 1.0;
      });
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.control-bar') || ev.target.closest('.hud-btn') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate') || ev.target.closest('.scan-preview-tip')));
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !window.CONCERT_AR.isActive()) return;
        self.handleTap(ev.clientX, ev.clientY);
      }, { passive: true });
    },

    handleTap: function (clientX, clientY) {
      var FX = window.CONCERT_FX;
      this.pianoGroup.updateMatrixWorld(true);
      this.bearRoot.updateMatrixWorld(true);
      this.fishRoot.updateMatrixWorld(true);
      var wPos = new THREE.Vector3();

      // 1. 先检查是否点到了具体的彩虹水晶琴键
      var bestKey = -1;
      var bestKD = 38;
      for (var k = 0; k < this.pianoKeys.length; k++) {
        this.pianoKeys[k].mesh.getWorldPosition(wPos);
        var ks = FX.worldToScreen(wPos);
        if (!ks.visible) continue;
        var kd = Math.hypot(clientX - ks.x, clientY - ks.y);
        if (kd < bestKD) { bestKD = kd; bestKey = k; }
      }
      if (bestKey >= 0) {
        this.playPianoKey(bestKey, clientX, clientY);
        return;
      }

      // 2. 判断点的是左侧小熊鼓手还是右侧小鱼琴手
      this.bearBodyGroup.getWorldPosition(wPos);
      var bearSc = FX.worldToScreen(wPos);
      this.fishActor.getWorldPosition(wPos);
      var fishSc = FX.worldToScreen(wPos);

      var dBear = Math.hypot(clientX - bearSc.x, clientY - bearSc.y);
      var dFish = Math.hypot(clientX - fishSc.x, clientY - fishSc.y);

      if (dBear <= dFish) {
        this.triggerBearSolo(clientX, clientY);
      } else {
        this.triggerFishSolo(clientX, clientY);
      }
    },

    playPianoKey: function (kIdx, sx, sy) {
      var key = this.pianoKeys[kIdx];
      if (!key) return;
      key.press = 1.0;
      this.fishSolo = Math.max(this.fishSolo, 0.55);
      window.CONCERT_AUDIO.playNote(kIdx, 0.92, 'celesta');
      window.CONCERT_FX.popupText(sx, sy, '🐟 ♪', '#72f6ff');
      this._spawnNote(0.66 + (kIdx - 3) * 0.08, -0.05, 0.45, key.baseHex);
      this._addCheer(8);
    },

    triggerBearSolo: function (sx, sy) {
      var self = this;
      this.bearSolo = 1.2;
      this.bassPulse = 1.2;
      this.drumHitL = 1.0;
      window.CONCERT_AUDIO.playDrum('kick', 0.95);
      setTimeout(function () {
        self.drumHitR = 1.0;
        window.CONCERT_AUDIO.playDrum('snare', 0.88);
      }, 110);
      setTimeout(function () {
        self.drumHitL = 1.0;
        window.CONCERT_AUDIO.playDrum('tom', 0.85);
      }, 220);
      setTimeout(function () {
        self.drumHitR = 1.0;
        self.cymbalShake = 1.2;
        window.CONCERT_AUDIO.playDrum('cymbal', 0.82);
        window.CONCERT_AUDIO.playMelodyStep('marimba', 0.8);
      }, 330);

      window.CONCERT_FX.popupText(sx, sy, '🐻 暴风鼓点 SOLO! 🥁', '#ffd56b');
      this._spawnNote(-0.66, 0.25, 0.4, 0xffd56b);
      this._spawnNote(-0.46, 0.35, 0.4, 0xff6b9d);
      this._addCheer(14);
    },

    triggerFishSolo: function (sx, sy) {
      var self = this;
      this.fishSolo = 1.3;
      this.fishFlip = Math.PI * 2;
      [0, 2, 3, 5, 6].forEach(function (kIdx, step) {
        setTimeout(function () {
          self.pianoKeys[kIdx].press = 1.0;
          window.CONCERT_AUDIO.playNote(kIdx, 0.86, step % 2 === 0 ? 'celesta' : 'harp');
          self._spawnNote(0.66 + (kIdx - 3) * 0.08, 0.05, 0.45, KEY_COLORS[kIdx]);
        }, step * 68);
      });
      window.CONCERT_FX.popupText(sx, sy, '🐟 彩虹滑音 SOLO! 🎹', '#72f6ff');
      this._addCheer(14);
    },

    triggerDuetFinale: function () {
      var self = this;
      this.bearSolo = 1.6;
      this.fishSolo = 1.6;
      this.fishFlip = Math.PI * 2;
      this.cymbalShake = 1.5;
      this.bassPulse = 1.4;
      window.CONCERT_AUDIO.playSupernovaChord();
      window.CONCERT_AR.showToast('🐻❤️🐟 《一只熊一只鱼》全场奇幻大合奏！');
      for (var i = 0; i < 7; i++) {
        (function (k) {
          setTimeout(function () {
            self.pianoKeys[k].press = 1.0;
            self.drumHitL = k % 2 === 0 ? 1 : 0.3;
            self.drumHitR = k % 2 === 1 ? 1 : 0.3;
            self._spawnNote((Math.random() - 0.5) * 1.5, 0.1 + Math.random() * 0.4, 0.45, KEY_COLORS[k]);
          }, k * 70);
        })(i);
      }
    },

    _addCheer: function (delta) {
      this.cheers++;
      this.duetEnergy = Math.min(100, this.duetEnergy + delta);
      var sc = document.getElementById('hud-score');
      if (sc) sc.textContent = '🎵 ' + this.cheers;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = this.duetEnergy + '%';
      if (this.duetEnergy >= 100) {
        this.duetEnergy = 0;
        if (fill) fill.style.width = '0%';
        this.triggerDuetFinale();
      }
    },

    _spawnNote: function (x, y, z, hex) {
      if (this.fxNotes.length > 40) return;
      var n = window.CONCERT_FX.make3DNote(hex, 0.72);
      n.position.set(x, y, z);
      this.fxGroup.add(n);
      this.fxNotes.push({
        mesh: n,
        vx: (Math.random() - 0.5) * 0.55,
        vy: 0.65 + Math.random() * 0.55,
        vz: 0.15 + Math.random() * 0.3,
        life: 0, maxLife: 1.0
      });
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      var micE = window.CONCERT_MIC.smoothEnergy || 0;

      this.bearSolo = Math.max(0, this.bearSolo - dt * 1.4);
      this.fishSolo = Math.max(0, this.fishSolo - dt * 1.4);
      this.beatNod *= Math.exp(-dt * 6);
      this.drumHitL *= Math.exp(-dt * 10);
      this.drumHitR *= Math.exp(-dt * 10);
      this.cymbalShake *= Math.exp(-dt * 4.5);
      this.bassPulse *= Math.exp(-dt * 7);

      // 自然眨眼动画
      this.blinkTimer += dt;
      var eyeScaleY = (this.blinkTimer % 3.6) > 3.46 ? 0.12 : 1.0;
      this.bearEyeL.scale.y = eyeScaleY;
      this.bearEyeR.scale.y = eyeScaleY;
      this.fishEyeL.scale.y = eyeScaleY;
      this.fishEyeR.scale.y = eyeScaleY;

      // 聚光灯亮度联动
      this.spotMatBear.opacity = 0.10 + Math.min(0.28, this.bearSolo * 0.2 + micE * 0.15);
      this.spotMatFish.opacity = 0.10 + Math.min(0.28, this.fishSolo * 0.2 + micE * 0.15);

      // 1. 小熊鼓手律动 + 敲鼓动作
      var groove = Math.sin(this.time * 5.2) * (0.04 + micE * 0.08);
      var bearJump = Math.abs(Math.sin(this.time * 9)) * Math.min(0.18, this.bearSolo * 0.16);
      this.bearBodyGroup.position.y = 0.28 + bearJump + this.beatNod * 0.06;
      this.bearBodyGroup.rotation.z = groove;
      this.bearHead.rotation.x = Math.sin(this.time * 5.2) * 0.08 + this.beatNod * 0.22;
      this.bearHead.rotation.z = -groove * 1.4;

      var idleL = Math.max(0, Math.sin(this.time * 5.2)) * 0.28 * (0.4 + micE);
      var idleR = Math.max(0, -Math.sin(this.time * 5.2)) * 0.28 * (0.4 + micE);
      this.bearArmL.rotation.x = this.drumHitL * 0.75 + idleL;
      this.bearArmR.rotation.x = this.drumHitR * 0.75 + idleR;

      this.bassDrum.scale.setScalar(1 + this.bassPulse * 0.14);
      this.cymbal.rotation.z = -0.18 + Math.sin(this.time * 28) * this.cymbalShake * 0.22;

      // 2. 小鱼琴手悬浮游动 + 空翻 + 琴键回弹
      if (this.fishFlip > 0.01) {
        var fStep = Math.min(this.fishFlip, dt * 11.5);
        this.fishFlip -= fStep;
        this.fishActor.rotation.x = -this.fishFlip;
      } else {
        this.fishActor.rotation.x = Math.sin(this.time * 2.6) * 0.06;
      }
      this.fishActor.position.y = 0.24 + Math.sin(this.time * 3.2) * 0.06 + Math.min(0.18, this.fishSolo * 0.14);
      this.fishActor.rotation.z = Math.cos(this.time * 2.8) * 0.08;
      this.tailPivot.rotation.y = Math.sin(this.time * (6.5 + this.fishSolo * 6 + micE * 5)) * 0.36;
      this.finL.rotation.z = 0.3 + Math.sin(this.time * 7.5) * (0.25 + this.fishSolo * 0.3);
      this.finR.rotation.z = -0.3 - Math.cos(this.time * 7.5) * (0.25 + this.fishSolo * 0.3);

      for (var k = 0; k < this.pianoKeys.length; k++) {
        var pk = this.pianoKeys[k];
        pk.press *= Math.exp(-dt * 8.5);
        pk.mesh.position.y = -pk.press * 0.028;
        pk.mat.emissiveIntensity = 0.35 + pk.press * 0.95;
      }

      // 3. 飘飞音符更新
      for (var i = this.fxNotes.length - 1; i >= 0; i--) {
        var fn = this.fxNotes[i];
        fn.life += dt;
        if (fn.life >= fn.maxLife) {
          this.fxGroup.remove(fn.mesh);
          this.fxNotes.splice(i, 1);
          continue;
        }
        var p = fn.life / fn.maxLife;
        fn.mesh.position.x += fn.vx * dt;
        fn.mesh.position.y += fn.vy * dt;
        fn.mesh.position.z += fn.vz * dt;
        fn.mesh.rotation.y += dt * 4.2;
        fn.mesh.scale.setScalar((1 - p * 0.72) * 0.85);
      }
    }
  });
})();
