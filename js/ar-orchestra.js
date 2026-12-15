/**
 * 方案 #13：AR 迷你交响乐团指挥家 (Mini Robot Symphony Conductor)
 * - 弧形鎏金剧场舞台 + 5 台 Astro-Bot 风格瓷白鎏金迷你机器人乐手（定音鼓 / 大提琴 / 星竖琴 / 银长笛 / 星钟琴）
 * - 内置 16 步和弦进行实时同步多轨交响编曲引擎（C - G - Am - F），点谁谁亮起聚光灯无缝卡拍加入合奏
 * - 划动屏幕金色指挥棒光带或挥舞手机（陀螺仪），可实时指挥全团演奏速度 (BPM 92~152) 与强弱高潮！
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;

  var BOTS = [
    { name: '定音鼓 Bot', role: '节奏声部', color: '#ff922b', hex: 0xff922b, pos: [-1.14, 0, 0.34], rotY: 0.48 },
    { name: '大提琴 Bot', role: '温暖低音', color: '#ff6b9d', hex: 0xff6b9d, pos: [-0.60, 0.08, 0.02], rotY: 0.24 },
    { name: '星竖琴 Bot', role: '流光琶音', color: '#ffd43b', hex: 0xffd43b, pos: [0.0, 0.12, -0.10], rotY: 0.0 },
    { name: '银长笛 Bot', role: '主旋律', color: '#4dabf7', hex: 0x4dabf7, pos: [0.60, 0.08, 0.02], rotY: -0.24 },
    { name: '星钟琴 Bot', role: '晶莹高音', color: '#72f6ff', hex: 0x72f6ff, pos: [1.14, 0, 0.34], rotY: -0.48 }
  ];

  // 16 步四小节经典治愈和弦进行 (0..3: C, 4..7: G, 8..11: Am, 12..15: F)
  var SCORE = {
    drum: ['kick', null, 'tom', null, 'kick', null, 'snare', null, 'kick', null, 'tom', null, 'kick', 'tom', 'snare', null],
    cello: ['C3', null, null, null, 'G3', null, null, null, 'A3', null, null, null, 'F3', null, null, null],
    harp: ['C4', 'E4', 'G4', 'C5', 'G4', 'B4', 'D5', 'G5', 'A4', 'C5', 'E5', 'A5', 'F4', 'A4', 'C5', 'G5'],
    flute: ['E5', null, 'G5', 'A5', 'G5', null, 'D5', null, 'E5', null, 'A5', 'C6', 'A5', 'G5', 'F5', 'G5'],
    celesta: [null, 'C6', null, 'E6', null, 'D6', null, 'G6', null, 'E6', null, 'C6', null, 'A5', 'C6', 'D6']
  };

  AFRAME.registerComponent('ar-symphony-conductor', {
    init: function () {
      var FX = window.CONCERT_FX;
      var root = this.el.object3D;
      this.time = 0;
      this.bpm = 108;
      this.conductBoost = 0; // 0..1 指挥挥动加成
      this.stepAccum = 0;
      this.stepIndex = 0;
      this.bots = [];
      this.fxNotes = [];
      this.batonTrail = [];
      this.isConducting = false;
      this.lastPointer = null;

      // 1. 半圆形星光交响舞台
      this.stageGroup = new THREE.Group();
      this.stageGroup.position.set(0, -0.52, 0.12);
      root.add(this.stageGroup);
      this._buildAmphitheater(FX);

      // 2. 5 位瓷白鎏金机器人乐手
      this.botGroup = new THREE.Group();
      this.botGroup.position.set(0, -0.42, 0.12);
      root.add(this.botGroup);
      for (var i = 0; i < BOTS.length; i++) {
        this.bots.push(this._createBot(i, BOTS[i], FX));
      }

      // 默认先点亮「星竖琴」与「银长笛」两位乐手，一进来就有优美二重奏，引导用户点亮全团
      this.bots[2].active = true;
      this.bots[3].active = true;
      this._syncActiveCount();

      // 3. 3D 飘飞音符与金色指挥棒星轨层
      this.fxGroup = new THREE.Group();
      root.add(this.fxGroup);
      this._initBatonCanvas();

      this._bindPointer();
      this._bindGyro();
      this._bindMic();
      this._bindButtons();
    },

    _buildAmphitheater: function (FX) {
      var env = FX.studioEnvMap();
      var floorMat = new THREE.MeshStandardMaterial({
        color: 0x261452, emissive: 0x11062b, emissiveIntensity: 0.35,
        roughness: 0.32, metalness: 0.35, envMap: env
      });
      var goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd56b, roughness: 0.18, metalness: 0.88, envMap: env
      });

      var podium = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.66, 0.14, 48), floorMat);
      podium.scale.set(1.06, 1, 0.65);
      this.stageGroup.add(podium);

      var trim = new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.028, 10, 56), goldMat);
      trim.rotation.x = Math.PI / 2;
      trim.scale.set(1.06, 0.65, 1);
      trim.position.y = 0.065;
      this.stageGroup.add(trim);

      // 中央金色秘术音律指挥图腾
      var sealMat = new THREE.MeshBasicMaterial({
        map: FX.arcaneRingTexture('#ffd97d', '#9b5de5'),
        transparent: true, opacity: 0.52,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.stageSeal = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.85), sealMat);
      this.stageSeal.rotation.x = -Math.PI / 2;
      this.stageSeal.scale.set(1, 0.65, 1);
      this.stageSeal.position.y = 0.08;
      this.stageGroup.add(this.stageSeal);
    },

    _createBot: function (idx, spec, FX) {
      var env = FX.studioEnvMap();
      var porcelainMat = new THREE.MeshStandardMaterial({
        color: 0xf7f5ff, roughness: 0.14, metalness: 0.18, envMap: env
      });
      var visorMat = new THREE.MeshStandardMaterial({
        color: 0x120c26, roughness: 0.08, metalness: 0.4, envMap: env
      });
      var goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd56b, roughness: 0.18, metalness: 0.88, envMap: env
      });
      var ledMat = new THREE.MeshBasicMaterial({ color: spec.hex });

      var holder = new THREE.Group();
      holder.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      holder.rotation.y = spec.rotY;
      this.botGroup.add(holder);

      // 脚下发光席位环 + 顶部体积聚光灯锥
      var ringMat = new THREE.MeshBasicMaterial({ color: spec.hex, transparent: true, opacity: 0.25 });
      var baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 10, 32), ringMat);
      baseRing.rotation.x = Math.PI / 2;
      baseRing.position.y = 0.02;
      holder.add(baseRing);

      var spotMat = new THREE.MeshBasicMaterial({
        color: spec.hex, transparent: true, opacity: 0.0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var spot = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.45, 20, 1, true), spotMat);
      spot.position.y = 0.72;
      holder.add(spot);

      // 机器人身体组（带悬浮与弹奏动作）
      var actor = new THREE.Group();
      actor.position.y = 0.24;
      holder.add(actor);

      // 圆润瓷白躯干 + 胸口发光能量核
      var torso = new THREE.Mesh(new THREE.SphereGeometry(0.145, 20, 16), porcelainMat);
      torso.scale.set(0.95, 1.12, 0.88);
      actor.add(torso);

      var goldCollar = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 8, 24), goldMat);
      goldCollar.rotation.x = Math.PI / 2;
      goldCollar.position.y = 0.13;
      actor.add(goldCollar);

      var core = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), ledMat);
      core.position.set(0, 0.02, 0.12);
      actor.add(core);

      // Astro-Bot 风格圆润大头 + 黑色面罩 + 发光弧形笑眼
      var head = new THREE.Group();
      head.position.y = 0.29;
      actor.add(head);

      var skull = new THREE.Mesh(new THREE.SphereGeometry(0.165, 22, 18), porcelainMat);
      skull.scale.set(1.12, 0.96, 0.98);
      head.add(skull);

      var visor = new THREE.Mesh(new THREE.SphereGeometry(0.138, 18, 14), visorMat);
      visor.scale.set(1.06, 0.76, 0.55);
      visor.position.set(0, -0.005, 0.105);
      head.add(visor);

      // 机器人双耳金色天线环
      for (var s = -1; s <= 1; s += 2) {
        var ear = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.032, 14), goldMat);
        ear.rotation.z = Math.PI / 2;
        ear.position.set(s * 0.185, 0, 0);
        head.add(ear);

        var eye = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.008, 8, 14, Math.PI), ledMat);
        eye.position.set(s * 0.056, -0.005, 0.176);
        head.add(eye);
      }

      // 专属精雕 3D 乐器与手臂
      var armL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), porcelainMat);
      armL.scale.set(0.7, 1.5, 0.7); armL.position.set(-0.16, 0.02, 0.10);
      var armR = armL.clone(); armR.position.x = 0.16;
      actor.add(armL); actor.add(armR);

      var instGroup = new THREE.Group();
      instGroup.position.set(0, 0.0, 0.21);
      actor.add(instGroup);

      if (idx === 0) {
        // 双铜金定音鼓
        for (var d = -1; d <= 1; d += 2) {
          var kettle = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12, 0, Math.PI * 2, Math.PI * 0.4, Math.PI * 0.6), goldMat);
          kettle.position.set(d * 0.105, -0.06, 0);
          var top = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.016, 16), porcelainMat);
          top.position.set(d * 0.105, -0.04, 0);
          instGroup.add(kettle); instGroup.add(top);
        }
      } else if (idx === 1) {
        // 大提琴
        var cello = FX.makeMiniInstrument(2, 1.05);
        cello.rotation.z = -0.18;
        instGroup.add(cello);
      } else if (idx === 2) {
        // 黄金竖琴
        var harp = FX.makeMiniInstrument(0, 1.05);
        instGroup.add(harp);
      } else if (idx === 3) {
        // 银长笛
        var flute = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.30, 10), goldMat);
        flute.rotation.z = Math.PI / 2;
        flute.position.set(0.04, 0.18, 0.02);
        instGroup.add(flute);
      } else {
        // 星钟琴
        for (var b = 0; b < 4; b++) {
          var bar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.15 - b * 0.02), ledMat);
          bar.position.set(-0.075 + b * 0.05, -0.04, 0);
          instGroup.add(bar);
        }
      }

      return {
        index: idx,
        spec: spec,
        holder: holder,
        actor: actor,
        head: head,
        armL: armL,
        armR: armR,
        ledMat: ledMat,
        ringMat: ringMat,
        spotMat: spotMat,
        active: false,
        pulse: 0
      };
    },

    /** 2D 屏幕金色指挥棒流光轨迹画布 */
    _initBatonCanvas: function () {
      var c = document.createElement('canvas');
      c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:8;pointer-events:none;';
      document.body.appendChild(c);
      this.batonCanvas = c;
      this.batonCtx = c.getContext('2d');
      var resize = function () {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        c.width = Math.floor(window.innerWidth * dpr);
        c.height = Math.floor(window.innerHeight * dpr);
      };
      resize();
      window.addEventListener('resize', resize);
    },

    _bindButtons: function () {
      var self = this;
      var btnAll = document.getElementById('btn-all-bots');
      if (btnAll) {
        btnAll.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          var allOn = self.bots.every(function (b) { return b.active; });
          self.bots.forEach(function (b) {
            b.active = !allOn;
            if (b.active) b.pulse = 1.0;
          });
          self._syncActiveCount();
          if (!allOn) window.CONCERT_AR.showToast('🎻 全员 5 声部交响乐团齐奏开启！');
        });
      }
      var btnClimax = document.getElementById('btn-symphony-climax');
      if (btnClimax) {
        btnClimax.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          self.bots.forEach(function (b) { b.active = true; b.pulse = 1.3; });
          self._syncActiveCount();
          self.conductBoost = 1.0;
          window.CONCERT_AUDIO.playSupernovaChord();
          window.CONCERT_AR.showToast('✨ 华彩强音 Tutti！全团加速沸腾');
        });
      }
    },

    _bindGyro: function () {
      var self = this;
      window.addEventListener('devicemotion', function (ev) {
        if (!window.CONCERT_AR.isActive()) return;
        var acc = ev.acceleration;
        if (!acc) return;
        var m = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
        if (m > 4.5) {
          self.conductBoost = Math.min(1.0, self.conductBoost + m * 0.035);
        }
      });
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function (peak) {
        if (!window.CONCERT_AR.isActive()) return;
        self.conductBoost = Math.min(1.0, self.conductBoost + 0.18 + peak * 0.25);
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
        self.isConducting = true;
        self.downPt = { x: ev.clientX, y: ev.clientY, moved: 0 };
        self.lastPointer = { x: ev.clientX, y: ev.clientY };
        self._pushBatonPoint(ev.clientX, ev.clientY);
      }, { passive: true });

      window.addEventListener('pointermove', function (ev) {
        if (!self.isConducting || isUi(ev)) return;
        var dx = ev.clientX - self.lastPointer.x;
        var dy = ev.clientY - self.lastPointer.y;
        var dist = Math.hypot(dx, dy);
        if (self.downPt) self.downPt.moved += dist;
        self.lastPointer = { x: ev.clientX, y: ev.clientY };
        self._pushBatonPoint(ev.clientX, ev.clientY);

        // 划动指挥棒实时提升乐团速度与情绪动态！
        self.conductBoost = Math.min(1.0, self.conductBoost + dist * 0.0026);
      }, { passive: true });

      var end = function (ev) {
        if (!self.isConducting) return;
        self.isConducting = false;
        if (self.downPt && self.downPt.moved < 24) {
          self.handleTapBot(ev.clientX || self.downPt.x, ev.clientY || self.downPt.y);
        }
        self.downPt = null;
      };
      window.addEventListener('pointerup', end, { passive: true });
      window.addEventListener('pointercancel', end, { passive: true });
    },

    _pushBatonPoint: function (x, y) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.batonTrail.push({ x: x * dpr, y: y * dpr, life: 1.0 });
      if (this.batonTrail.length > 36) this.batonTrail.shift();
    },

    handleTapBot: function (clientX, clientY) {
      var FX = window.CONCERT_FX;
      this.botGroup.updateMatrixWorld(true);
      var wPos = new THREE.Vector3();
      var bestIdx = -1;
      var bestD = 68;

      for (var i = 0; i < this.bots.length; i++) {
        this.bots[i].actor.getWorldPosition(wPos);
        var sc = FX.worldToScreen(wPos);
        if (!sc.visible) continue;
        var d = Math.hypot(clientX - sc.x, clientY - sc.y);
        if (d < bestD) { bestD = d; bestIdx = i; }
      }

      if (bestIdx >= 0) {
        var b = this.bots[bestIdx];
        b.active = !b.active;
        b.pulse = 1.2;
        if (b.active) {
          this._playBotPreview(bestIdx);
          FX.popupText(clientX, clientY, '✨ ' + b.spec.name + ' 加入合奏', b.spec.color);
        } else {
          FX.popupText(clientX, clientY, b.spec.name + ' 休止', '#cbd5e1');
        }
        this._syncActiveCount();
      }
    },

    _playBotPreview: function (idx) {
      var A = window.CONCERT_AUDIO;
      if (idx === 0) A.playDrum('timpani', 0.9);
      else if (idx === 1) A.playName('C3', 0.85, 'cello');
      else if (idx === 2) A.playName('G4', 0.85, 'harp');
      else if (idx === 3) A.playName('E5', 0.85, 'flute');
      else A.playName('C6', 0.85, 'celesta');
    },

    _syncActiveCount: function () {
      var count = this.bots.filter(function (b) { return b.active; }).length;
      var sc = document.getElementById('hud-score');
      if (sc) sc.textContent = '🎻 ' + count + '/5 乐手';
    },

    _triggerSequencerStep: function (step) {
      if (!window.CONCERT_AR.isActive()) return;
      var A = window.CONCERT_AUDIO;
      if (!A.ctx || A.ctx.state !== 'running') return;
      var velBoost = 0.72 + this.conductBoost * 0.28;

      // 0: 定音鼓
      if (this.bots[0].active && SCORE.drum[step]) {
        A.playDrum(SCORE.drum[step] === 'kick' ? 'timpani' : SCORE.drum[step], velBoost * 0.82);
        this._pulseBot(0);
      }
      // 1: 大提琴
      if (this.bots[1].active && SCORE.cello[step]) {
        A.playName(SCORE.cello[step], velBoost * 0.88, 'cello');
        this._pulseBot(1);
      }
      // 2: 星竖琴
      if (this.bots[2].active && SCORE.harp[step]) {
        A.playName(SCORE.harp[step], velBoost * 0.74, 'harp');
        this._pulseBot(2);
      }
      // 3: 银长笛
      if (this.bots[3].active && SCORE.flute[step]) {
        A.playName(SCORE.flute[step], velBoost * 0.92, 'flute');
        this._pulseBot(3);
      }
      // 4: 星钟琴
      if (this.bots[4].active && SCORE.celesta[step]) {
        A.playName(SCORE.celesta[step], velBoost * 0.82, 'celesta');
        this._pulseBot(4);
      }
    },

    _pulseBot: function (idx) {
      var b = this.bots[idx];
      b.pulse = 1.0;
      if (this.fxNotes.length < 35) {
        var n = window.CONCERT_FX.make3DNote(b.spec.hex, 0.58);
        n.position.set(b.spec.pos[0], 0.22, b.spec.pos[2] + 0.15);
        this.fxGroup.add(n);
        this.fxNotes.push({
          mesh: n,
          vx: (Math.random() - 0.5) * 0.25,
          vy: 0.55 + Math.random() * 0.35,
          life: 0, maxLife: 0.85
        });
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      var micE = window.CONCERT_MIC.smoothEnergy || 0;

      // 1. 指挥棒速度衰减与实时 BPM 计算
      this.conductBoost = Math.max(0, this.conductBoost - dt * 0.32);
      var totalBoost = Math.min(1.0, this.conductBoost + micE * 0.45);
      this.bpm = Math.round(98 + totalBoost * 54); // 98 ~ 152 BPM

      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = Math.round(totalBoost * 100) + '%';
      var bpmLabel = document.getElementById('bpm-readout');
      if (bpmLabel) bpmLabel.textContent = '🪄 指挥速度 ' + this.bpm + ' BPM';

      // 16 步音序器推进（每拍 2 步 = 八分音符精度）
      var stepDur = 60 / this.bpm / 2;
      this.stepAccum += dt;
      if (this.stepAccum >= stepDur) {
        this.stepAccum -= stepDur;
        this._triggerSequencerStep(this.stepIndex);
        this.stepIndex = (this.stepIndex + 1) % 16;
      }

      this.stageSeal.rotation.z += dt * (0.25 + totalBoost * 1.4);

      // 2. 更新 5 位机器人动画与聚光灯
      for (var i = 0; i < this.bots.length; i++) {
        var b = this.bots[i];
        b.pulse *= Math.exp(-dt * 6.5);
        var targetSpot = b.active ? (0.16 + b.pulse * 0.16) : 0.0;
        b.spotMat.opacity += (targetSpot - b.spotMat.opacity) * Math.min(1, dt * 8);
        b.ringMat.opacity = b.active ? (0.65 + b.pulse * 0.35) : 0.18;
        b.ledMat.color.setHex(b.active ? b.spec.hex : 0x475569);

        if (b.active) {
          var sway = Math.sin(this.time * (this.bpm / 24) + i * 1.1);
          b.actor.position.y = 0.24 + Math.abs(sway) * 0.04 + b.pulse * 0.07;
          b.actor.rotation.z = sway * 0.08;
          b.head.rotation.x = b.pulse * 0.24;
          b.armL.rotation.x = -0.5 - b.pulse * 0.65 + sway * 0.25;
          b.armR.rotation.x = -0.5 + b.pulse * 0.65 - sway * 0.25;
        } else {
          b.actor.position.y += (0.19 - b.actor.position.y) * Math.min(1, dt * 5);
          b.actor.rotation.z *= 0.9;
          b.head.rotation.x += (0.22 - b.head.rotation.x) * Math.min(1, dt * 5); // 休止时微微低头待命
        }
      }

      // 3. 绘制 2D 金色指挥棒星尘丝带
      var ctx = this.batonCtx;
      if (ctx && this.batonCanvas) {
        ctx.clearRect(0, 0, this.batonCanvas.width, this.batonCanvas.height);
        if (this.batonTrail.length > 1) {
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (var k = 1; k < this.batonTrail.length; k++) {
            var p0 = this.batonTrail[k - 1];
            var p1 = this.batonTrail[k];
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.strokeStyle = 'rgba(255, 224, 115, ' + (p1.life * 0.88).toFixed(2) + ')';
            ctx.lineWidth = p1.life * 12;
            ctx.shadowColor = '#ff922b';
            ctx.shadowBlur = 16;
            ctx.stroke();
          }
        }
        for (var m = this.batonTrail.length - 1; m >= 0; m--) {
          this.batonTrail[m].life -= dt * 2.4;
          if (this.batonTrail[m].life <= 0) this.batonTrail.splice(m, 1);
        }
      }

      // 4. 飘飞音符更新
      for (var n = this.fxNotes.length - 1; n >= 0; n--) {
        var fn = this.fxNotes[n];
        fn.life += dt;
        if (fn.life >= fn.maxLife) {
          this.fxGroup.remove(fn.mesh);
          this.fxNotes.splice(n, 1);
          continue;
        }
        var pr = fn.life / fn.maxLife;
        fn.mesh.position.x += fn.vx * dt;
        fn.mesh.position.y += fn.vy * dt;
        fn.mesh.rotation.y += dt * 4;
        fn.mesh.scale.setScalar((1 - pr * 0.75) * 0.7);
      }
    }
  });
})();
