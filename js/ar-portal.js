/**
 * 方案 #6：AR 魔法传送门 (Dr. Strange Arcane Spark Portal)
 * - 260 颗切线飞溅火花粒子 + 双层反向旋转神圣几何秘术符文环 + GLSL 异次元星璇内核
 * - 点击传送门即可从异次元跃出 5 款盲盒级精雕 3D 奇幻萌物/乐器驻场表演
 * - 点击已召唤的萌物可触发 360° 后空翻独奏，集齐 5 只触发全员星际交响嘉年华
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var PORTAL_R = 0.88;
  var SPARK_COUNT = 260;

  var CAST_SPECS = [
    { name: '星冕果冻宝', voice: 'celesta', color: '#72f6ff', hex: 0x72f6ff, slot: [-1.12, -0.35, 0.36] },
    { name: '云翼黄金琴', voice: 'harp', color: '#ffd86b', hex: 0xffd86b, slot: [-0.68, 0.86, 0.30] },
    { name: '耳机波波怪', voice: 'marimba', color: '#ff7eb8', hex: 0xff7eb8, slot: [0.0, 1.15, 0.34] },
    { name: '皇家飞天号', voice: 'brass', color: '#ffae42', hex: 0xffae42, slot: [0.68, 0.86, 0.30] },
    { name: '星环八音碟', voice: 'flute', color: '#c084fc', hex: 0xc084fc, slot: [1.12, -0.35, 0.36] }
  ];

  AFRAME.registerComponent('ar-arcane-portal', {
    init: function () {
      var FX = window.CONCERT_FX;
      var root = this.el.object3D;
      this.time = 0;
      this.summonCursor = 0;
      this.totalActs = 0;
      this.portalFlare = 0;
      this.performers = [null, null, null, null, null];
      this.burstNotes = [];

      // 1. 传送门主容器
      this.portalGroup = new THREE.Group();
      this.portalGroup.position.set(0, -0.1, 0.0);
      root.add(this.portalGroup);

      // 背景暖金大辉光
      this.portalGlow = FX.makeGlowSprite(0xff922b, 3.1, false);
      this.portalGlow.position.z = -0.06;
      this.portalGroup.add(this.portalGlow);

      // 异次元星璇深渊 GLSL 着色器
      this.vortexUniforms = { uTime: { value: 0 }, uFlare: { value: 0 } };
      var vortexMat = new THREE.ShaderMaterial({
        uniforms: this.vortexUniforms,
        vertexShader: [
          'varying vec2 vUv;',
          'void main() {',
          '  vUv = uv * 2.0 - 1.0;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime;',
          'uniform float uFlare;',
          'varying vec2 vUv;',
          'void main() {',
          '  float r = length(vUv);',
          '  if (r > 1.0) discard;',
          '  float a = atan(vUv.y, vUv.x);',
          '  float spiral = sin(r * 12.0 - uTime * 4.2 - a * 4.0) * 0.5 + 0.5;',
          '  float stars = pow(max(0.0, sin(vUv.x * 26.0 + uTime) * cos(vUv.y * 26.0 - uTime * 1.3)), 10.0);',
          '  vec3 deep = vec3(0.05, 0.03, 0.16);',
          '  vec3 mystic = vec3(0.28, 0.16, 0.58);',
          '  vec3 rimGold = vec3(1.0, 0.68, 0.18);',
          '  vec3 col = mix(deep, mystic, spiral * (1.0 - r * 0.4));',
          '  col += vec3(0.95, 0.9, 1.0) * stars * 0.8;',
          '  float edge = smoothstep(0.66, 1.0, r);',
          '  col = mix(col, rimGold, edge * (0.85 + uFlare * 0.3));',
          '  col += vec3(1.0, 0.85, 0.5) * uFlare * (1.0 - r) * 0.55;',
          '  gl_FragColor = vec4(col, 0.96);',
          '}'
        ].join('\n'),
        transparent: true,
        side: THREE.DoubleSide
      });
      var vortexDisc = new THREE.Mesh(new THREE.CircleGeometry(PORTAL_R * 0.96, 48), vortexMat);
      this.portalGroup.add(vortexDisc);

      // 双层神圣几何符文环（正反转）
      var runeTex = FX.arcaneRingTexture('#ffd470', '#ff6a00');
      var runeMat1 = new THREE.MeshBasicMaterial({
        map: runeTex, transparent: true, opacity: 0.92,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      this.runeRing1 = new THREE.Mesh(new THREE.PlaneGeometry(PORTAL_R * 2.38, PORTAL_R * 2.38), runeMat1);
      this.runeRing1.position.z = 0.02;
      this.portalGroup.add(this.runeRing1);

      var runeMat2 = runeMat1.clone();
      runeMat2.opacity = 0.58;
      this.runeRing2 = new THREE.Mesh(new THREE.PlaneGeometry(PORTAL_R * 1.88, PORTAL_R * 1.88), runeMat2);
      this.runeRing2.position.z = 0.03;
      this.portalGroup.add(this.runeRing2);

      // 高亮炽白金核心火环
      var fireCore = new THREE.Mesh(
        new THREE.TorusGeometry(PORTAL_R * 0.95, 0.026, 12, 64),
        new THREE.MeshBasicMaterial({ color: 0xfff0c2 })
      );
      fireCore.position.z = 0.025;
      this.portalGroup.add(fireCore);

      // 2. 奇异博士标志性「切线飞溅火花粒子系统」
      this._initTangentialSparks();

      // 3. 召唤萌物与音符粒子层
      this.castGroup = new THREE.Group();
      root.add(this.castGroup);
      this.fxGroup = new THREE.Group();
      root.add(this.fxGroup);

      // 开场自动先钻出第一只萌物吸引眼球
      var self = this;
      setTimeout(function () {
        self.summonNext(false);
      }, 450);

      this._bindPointer();
      this._bindMic();
      this._bindButtons();
    },

    _initTangentialSparks: function () {
      var FX = window.CONCERT_FX;
      var pos = new Float32Array(SPARK_COUNT * 3);
      this.sparkData = [];
      for (var i = 0; i < SPARK_COUNT; i++) {
        var sd = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: Math.random(), maxLife: 0.4 + Math.random() * 0.55 };
        this._respawnSpark(sd, 1);
        this.sparkData.push(sd);
        pos[i * 3] = sd.x; pos[i * 3 + 1] = sd.y; pos[i * 3 + 2] = sd.z;
      }
      this.sparkGeo = new THREE.BufferGeometry();
      this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      var sparkMat = new THREE.PointsMaterial({
        size: 0.16,
        map: FX.starFlareTexture(),
        color: 0xffb84d,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      this.sparkPoints = new THREE.Points(this.sparkGeo, sparkMat);
      this.portalGroup.add(this.sparkPoints);
    },

    _respawnSpark: function (sd, speedMul) {
      var a = Math.random() * Math.PI * 2;
      var r = PORTAL_R * (0.92 + (Math.random() - 0.5) * 0.08);
      sd.x = Math.cos(a) * r;
      sd.y = Math.sin(a) * r;
      sd.z = (Math.random() - 0.5) * 0.08;
      // 严格沿逆时针切线飞出 + 微量向外离心分量（复刻奇异博士火花物理）
      var tx = -Math.sin(a);
      var ty = Math.cos(a);
      var spd = (1.35 + Math.random() * 1.45) * (speedMul || 1);
      sd.vx = tx * spd + Math.cos(a) * 0.32 * spd;
      sd.vy = ty * spd + Math.sin(a) * 0.32 * spd;
      sd.vz = (Math.random() - 0.3) * 0.35;
      sd.life = 0;
      sd.maxLife = 0.28 + Math.random() * 0.42;
    },

    /** 精雕 5 款盲盒级奇幻萌物/乐器角色 */
    _buildPerformerMesh: function (idx) {
      var FX = window.CONCERT_FX;
      var env = FX.studioEnvMap();
      var g = new THREE.Group();

      if (idx === 0) {
        // 0: 星冕果冻宝（薄荷青圆润外星萌宠 + 灵动大眼 + 发光触角球）
        var bodyMat = new THREE.MeshStandardMaterial({
          color: 0x5ef2ff, emissive: 0x0e4d66, emissiveIntensity: 0.28,
          roughness: 0.18, metalness: 0.15, envMap: env
        });
        var body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 20), bodyMat);
        body.scale.set(1.08, 0.94, 0.98);
        g.add(body);
        var eyeL = FX.makeCuteEye(0.036); eyeL.position.set(-0.075, 0.03, 0.195);
        var eyeR = FX.makeCuteEye(0.036); eyeR.position.set(0.075, 0.03, 0.195);
        g.add(eyeL); g.add(eyeR);
        // 腮红
        var blushMat = new THREE.MeshBasicMaterial({ color: 0xff85c0 });
        var bl1 = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), blushMat);
        bl1.scale.set(1.3, 0.7, 0.4); bl1.position.set(-0.125, -0.025, 0.19);
        var bl2 = bl1.clone(); bl2.position.x = 0.125;
        g.add(bl1); g.add(bl2);
        // 发光触角
        var antMat = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffa800, emissiveIntensity: 0.6 });
        for (var s = -1; s <= 1; s += 2) {
          var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.13, 8), bodyMat);
          stem.position.set(s * 0.08, 0.23, 0); stem.rotation.z = -s * 0.28;
          var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 10), antMat);
          bulb.position.set(s * 0.11, 0.30, 0);
          g.add(stem); g.add(bulb);
        }
        g.add(FX.makeGlowSprite(0x72f6ff, 0.72, false));
      } else if (idx === 1) {
        // 1: 云翼黄金竖琴（带拍动珍珠羽翼的黄金星竖琴）
        var harp = FX.makeMiniInstrument(0, 1.45);
        g.add(harp);
        var wingMat = new THREE.MeshStandardMaterial({
          color: 0xfff8ff, emissive: 0x6b46c1, emissiveIntensity: 0.22,
          roughness: 0.25, metalness: 0.2, envMap: env
        });
        for (var w = -1; w <= 1; w += 2) {
          var wing = new THREE.Group();
          for (var f = 0; f < 3; f++) {
            var feather = new THREE.Mesh(new THREE.SphereGeometry(0.09 - f * 0.015, 12, 10), wingMat);
            feather.scale.set(1.7, 0.42, 0.25);
            feather.position.set(w * (0.14 + f * 0.05), 0.06 - f * 0.065, -0.02);
            feather.rotation.z = w * (0.35 - f * 0.22);
            wing.add(feather);
          }
          g.add(wing);
        }
      } else if (idx === 2) {
        // 2: 耳机波波怪（粉紫盲盒团子 + 金色头戴式大耳机）
        var pinkMat = new THREE.MeshStandardMaterial({
          color: 0xff7eb8, emissive: 0x61123a, emissiveIntensity: 0.28,
          roughness: 0.2, metalness: 0.15, envMap: env
        });
        var goldMat = new THREE.MeshStandardMaterial({
          color: 0xffd56b, roughness: 0.18, metalness: 0.88, envMap: env
        });
        var boba = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 20), pinkMat);
        boba.scale.set(1.06, 0.96, 1.0);
        g.add(boba);
        var e1 = FX.makeCuteEye(0.036); e1.position.set(-0.075, 0.02, 0.20);
        var e2 = FX.makeCuteEye(0.036); e2.position.set(0.075, 0.02, 0.20);
        g.add(e1); g.add(e2);
        // 头戴金耳机
        var band = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.022, 10, 28, Math.PI), goldMat);
        g.add(band);
        var cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.055, 16), goldMat);
        cupL.rotation.z = Math.PI / 2; cupL.position.set(-0.235, 0.01, 0);
        var cupR = cupL.clone(); cupR.position.x = 0.235;
        g.add(cupL); g.add(cupR);
        g.add(FX.makeGlowSprite(0xff7eb8, 0.72, false));
      } else if (idx === 3) {
        // 3: 皇家飞天号角
        var horn = FX.makeMiniInstrument(1, 1.55);
        horn.rotation.z = 0.25;
        g.add(horn);
      } else {
        // 4: 星环八音飞碟（金属飞碟 + 透明玻璃舱盖 + 迷你外星领航员）
        var silverMat = new THREE.MeshStandardMaterial({
          color: 0xe6e9ff, roughness: 0.16, metalness: 0.86, envMap: env
        });
        var rimMat = new THREE.MeshStandardMaterial({
          color: 0xc084fc, emissive: 0x7e22ce, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.6
        });
        var saucer = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 14), silverMat);
        saucer.scale.set(1.15, 0.32, 1.15);
        g.add(saucer);
        var ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.022, 10, 32), rimMat);
        ring.rotation.x = Math.PI / 2;
        g.add(ring);
        var dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.145, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
          new THREE.MeshPhongMaterial({ color: 0x9ef5ff, transparent: true, opacity: 0.46, shininess: 95 })
        );
        dome.position.y = 0.04;
        g.add(dome);
        var pilot = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe484 }));
        pilot.position.y = 0.08;
        g.add(pilot);
        g.add(FX.makeGlowSprite(0xc084fc, 0.76, false));
      }

      // 脚下迷你星光悬浮底座环
      var pad = new THREE.Mesh(
        new THREE.TorusGeometry(0.22, 0.012, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0.72 })
      );
      pad.rotation.x = Math.PI / 2;
      pad.position.y = -0.26;
      g.add(pad);

      return g;
    },

    _bindButtons: function () {
      var self = this;
      var btnSummon = document.getElementById('btn-portal-summon');
      if (btnSummon) {
        btnSummon.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          self.summonNext(true);
        });
      }
      var btnParty = document.getElementById('btn-portal-party');
      if (btnParty) {
        btnParty.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          self.ensembleFinale();
        });
      }
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function (peak) {
        if (!window.CONCERT_AR.isActive()) return;
        self.portalFlare = Math.max(self.portalFlare, 0.85 + peak);
        for (var i = 0; i < self.performers.length; i++) {
          if (self.performers[i]) self.performers[i].bounce = 0.9;
        }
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
      this.castGroup.updateMatrixWorld(true);
      var wPos = new THREE.Vector3();
      var hitSlot = -1;
      var bestD = 58;

      for (var i = 0; i < this.performers.length; i++) {
        var pf = this.performers[i];
        if (!pf) continue;
        pf.mesh.getWorldPosition(wPos);
        var sc = FX.worldToScreen(wPos);
        if (!sc.visible) continue;
        var d = Math.hypot(clientX - sc.x, clientY - sc.y);
        if (d < bestD) {
          bestD = d;
          hitSlot = i;
        }
      }

      if (hitSlot >= 0) {
        this.soloPerformer(hitSlot, clientX, clientY);
      } else {
        this.summonNext(true, clientX, clientY);
      }
    },

    summonNext: function (withSound, sx, sy) {
      var FX = window.CONCERT_FX;
      this.portalFlare = 1.35;

      // 寻找空位；如果 5 只已齐，则触发轮换狂欢独奏
      var slot = -1;
      for (var i = 0; i < CAST_SPECS.length; i++) {
        if (!this.performers[i]) { slot = i; break; }
      }

      if (slot === -1) {
        var pick = this.summonCursor % CAST_SPECS.length;
        this.summonCursor++;
        this.soloPerformer(pick, sx || window.innerWidth * 0.5, sy || window.innerHeight * 0.45);
        return;
      }

      var spec = CAST_SPECS[slot];
      var mesh = this._buildPerformerMesh(slot);
      mesh.position.set(0, -0.1, 0.06);
      mesh.scale.setScalar(0.08);
      this.castGroup.add(mesh);

      this.performers[slot] = {
        slot: slot,
        spec: spec,
        mesh: mesh,
        age: 0,
        bounce: 1.0,
        flip: 0,
        phase: slot * 1.15
      };

      if (withSound !== false) {
        window.CONCERT_AUDIO.playDrum('timpani', 0.65);
        window.CONCERT_AUDIO.playMelodyStep(spec.voice, 0.92);
      }
      if (sx != null && sy != null) {
        FX.popupText(sx, sy, '✨ 召唤 ' + spec.name + '!', spec.color);
      } else {
        window.CONCERT_AR.showToast('✨ 传送门开启：' + spec.name + ' 登场！');
      }

      this._emitNoteBurst(0, -0.1, 0.2, spec.hex, 4);
      this._addProgress(16);

      // 刚集齐 5 位萌物时自动来一场全员合奏庆典！
      var count = this.performers.filter(Boolean).length;
      if (count === CAST_SPECS.length && withSound !== false) {
        var self = this;
        setTimeout(function () { self.ensembleFinale(); }, 550);
      }
    },

    soloPerformer: function (slot, sx, sy) {
      var pf = this.performers[slot];
      if (!pf) return;
      pf.flip = Math.PI * 2;
      pf.bounce = 1.35;
      window.CONCERT_AUDIO.playMelodyStep(pf.spec.voice, 0.96);
      window.CONCERT_FX.popupText(sx, sy, pf.spec.name + ' SOLO! ♪', pf.spec.color);
      this._emitNoteBurst(pf.mesh.position.x, pf.mesh.position.y + 0.15, pf.mesh.position.z, pf.spec.hex, 5);
      this._addProgress(12);
    },

    ensembleFinale: function () {
      var self = this;
      // 如果还没召唤满，一键补齐全部 5 位！
      for (var i = 0; i < CAST_SPECS.length; i++) {
        if (!this.performers[i]) this.summonNext(false);
      }
      this.portalFlare = 1.8;
      window.CONCERT_AUDIO.playSupernovaChord();
      window.CONCERT_AR.showToast('🎺 异次元五重奏全员齐鸣！');
      this.performers.forEach(function (pf, idx) {
        if (!pf) return;
        setTimeout(function () {
          pf.flip = Math.PI * 2;
          pf.bounce = 1.4;
          self._emitNoteBurst(pf.mesh.position.x, pf.mesh.position.y, pf.mesh.position.z, pf.spec.hex, 4);
        }, idx * 80);
      });
    },

    _addProgress: function (delta) {
      this.totalActs++;
      this.energy = Math.min(100, (this.energy || 0) + delta);
      var sc = document.getElementById('hud-score');
      if (sc) sc.textContent = '🌀 ' + this.totalActs;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = this.energy + '%';
      if (this.energy >= 100) {
        this.energy = 0;
        if (fill) fill.style.width = '0%';
        this.ensembleFinale();
      }
    },

    _emitNoteBurst: function (x, y, z, hex, count) {
      var FX = window.CONCERT_FX;
      for (var i = 0; i < count; i++) {
        if (this.burstNotes.length > 45) break;
        var n = FX.make3DNote(hex, 0.72);
        n.position.set(x, y, z);
        var a = Math.random() * Math.PI * 2;
        var spd = 0.45 + Math.random() * 0.75;
        this.fxGroup.add(n);
        this.burstNotes.push({
          mesh: n,
          vx: Math.cos(a) * spd,
          vy: 0.45 + Math.random() * 0.7,
          vz: 0.2 + Math.random() * 0.45,
          life: 0, maxLife: 0.95
        });
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      var micE = window.CONCERT_MIC.smoothEnergy || 0;
      this.portalFlare *= Math.exp(-dt * 3.5);

      // 1. 符文环与星璇更新
      var spinMul = 1 + micE * 2.2 + this.portalFlare * 1.6;
      this.runeRing1.rotation.z += dt * 0.65 * spinMul;
      this.runeRing2.rotation.z -= dt * 0.92 * spinMul;
      this.vortexUniforms.uTime.value = this.time;
      this.vortexUniforms.uFlare.value = this.portalFlare + micE * 0.6;
      this.portalGlow.scale.setScalar(3.0 + this.portalFlare * 0.9 + micE * 0.6);

      // 2. 切线飞溅火花更新
      var attr = this.sparkGeo.attributes.position;
      var sparkSpeedMul = 1 + micE * 1.4 + this.portalFlare * 1.3;
      for (var i = 0; i < SPARK_COUNT; i++) {
        var sd = this.sparkData[i];
        sd.life += dt;
        if (sd.life >= sd.maxLife) {
          this._respawnSpark(sd, sparkSpeedMul);
        } else {
          sd.x += sd.vx * dt;
          sd.y += sd.vy * dt;
          sd.z += sd.vz * dt;
          sd.vy -= 1.65 * dt; // 火花重力微坠感
        }
        attr.setXYZ(i, sd.x, sd.y, sd.z);
      }
      attr.needsUpdate = true;

      // 3. 召唤出的 5 位奇幻角色驻场律动 + 空翻动画
      for (var p = 0; p < this.performers.length; p++) {
        var pf = this.performers[p];
        if (!pf) continue;
        pf.age += dt;
        pf.bounce *= Math.exp(-dt * 5.0);
        if (pf.flip > 0.01) {
          var step = Math.min(pf.flip, dt * 11.5);
          pf.flip -= step;
          pf.mesh.rotation.x = -pf.flip;
        } else {
          pf.mesh.rotation.x = 0;
        }

        var k = Math.min(1, pf.age / 0.62);
        var ease = 1 - Math.pow(1 - k, 3);
        var sl = pf.spec.slot;
        var arcLift = Math.sin(k * Math.PI) * 0.45;
        var bob = Math.sin(this.time * 2.8 + pf.phase) * (0.06 + micE * 0.08) + pf.bounce * 0.16;

        pf.mesh.position.set(
          sl[0] * ease,
          -0.1 + (sl[1] - (-0.1)) * ease + arcLift + bob,
          0.06 + (sl[2] - 0.06) * ease
        );
        var sq = 1 + pf.bounce * 0.22;
        pf.mesh.scale.setScalar((0.12 + 0.88 * ease) * sq);
        pf.mesh.rotation.y = Math.sin(this.time * 1.7 + pf.phase) * 0.35;
      }

      // 4. 飘散 3D 音符特效
      for (var b = this.burstNotes.length - 1; b >= 0; b--) {
        var bn = this.burstNotes[b];
        bn.life += dt;
        if (bn.life >= bn.maxLife) {
          this.fxGroup.remove(bn.mesh);
          this.burstNotes.splice(b, 1);
          continue;
        }
        var pr = bn.life / bn.maxLife;
        bn.mesh.position.x += bn.vx * dt;
        bn.mesh.position.y += bn.vy * dt;
        bn.mesh.position.z += bn.vz * dt;
        bn.mesh.rotation.y += dt * 4.5;
        bn.mesh.scale.setScalar((1 - pr * 0.7) * 0.85);
      }
    }
  });
})();
