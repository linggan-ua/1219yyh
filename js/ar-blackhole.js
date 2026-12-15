/**
 * 方案 #9：黑洞吸音器 (Gargantua Black Hole Sound Absorber)
 * - 《星际穿越》卡冈图雅级视效：纯黑事件视界 + GLSL 菲涅尔光子球层 + 倾斜相对论流体吸积盘 + 引力透镜弯折光拱
 * - 320 颗螺旋星尘与 3D 发光立体音符持续沿对数螺旋吸入黑洞并奏响空灵乐音
 * - 核心爽点：按住屏幕「引力坍缩蓄力」（吸积盘高速向内压缩、音调持续攀升），松手或舞台重音瞬间触发「超新星彩虹交响大爆发」！
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var DUST_COUNT = 320;
  var RAINBOW = [0xff6b9d, 0xffa94d, 0xffe066, 0x69db7c, 0x4dabf7, 0xb197fc, 0xf783ac];

  AFRAME.registerComponent('ar-black-hole', {
    init: function () {
      var FX = window.CONCERT_FX;
      var root = this.el.object3D;
      this.time = 0;
      this.absorbed = 0;
      this.charging = false;
      this.charge = 0;       // 0..1
      this.novaFlash = 0;    // 超新星爆发闪光强度
      this.orbitNotes = [];
      this.novaShards = [];
      this.shockwaves = [];
      this.noteSpawnClock = 0;

      // 1. 黑洞核心组
      this.bhGroup = new THREE.Group();
      this.bhGroup.position.set(0, 0.08, 0.12);
      root.add(this.bhGroup);

      // 背景深空引力辉光
      this.bgGlow = FX.makeGlowSprite(0x9b5de5, 3.4, false);
      this.bgGlow.position.z = -0.15;
      this.bhGroup.add(this.bgGlow);

      // 纯黑事件视界球体
      var horizon = new THREE.Mesh(
        new THREE.SphereGeometry(0.41, 32, 24),
        new THREE.MeshBasicMaterial({ color: 0x020108 })
      );
      this.bhGroup.add(horizon);

      // GLSL 菲涅尔光子球边缘高光壳
      this.photonUniforms = { uCharge: { value: 0 }, uTime: { value: 0 } };
      var photonMat = new THREE.ShaderMaterial({
        uniforms: this.photonUniforms,
        vertexShader: [
          'varying vec3 vNormal;',
          'varying vec3 vViewPos;',
          'void main() {',
          '  vNormal = normalize(normalMatrix * normal);',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  vViewPos = -mv.xyz;',
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform float uCharge;',
          'uniform float uTime;',
          'varying vec3 vNormal;',
          'varying vec3 vViewPos;',
          'void main() {',
          '  float ndv = max(0.0, dot(normalize(vNormal), normalize(vViewPos)));',
          '  float rim = pow(1.0 - ndv, 3.2);',
          '  vec3 gold = vec3(1.0, 0.82, 0.42);',
          '  vec3 cyan = vec3(0.45, 0.95, 1.0);',
          '  vec3 col = mix(gold, cyan, uCharge * 0.75 + sin(uTime * 6.0) * 0.12);',
          '  gl_FragColor = vec4(col + vec3(0.45) * pow(rim, 3.0), rim * (0.95 + uCharge * 0.4));',
          '}'
        ].join('\n'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var photonShell = new THREE.Mesh(new THREE.SphereGeometry(0.445, 32, 24), photonMat);
      this.bhGroup.add(photonShell);

      // 2. 倾斜相对论流体吸积盘 (GLSL)
      this.diskUniforms = { uTime: { value: 0 }, uCharge: { value: 0 } };
      var diskMat = new THREE.ShaderMaterial({
        uniforms: this.diskUniforms,
        vertexShader: [
          'varying vec2 vPos;',
          'void main() {',
          '  vPos = position.xy;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime;',
          'uniform float uCharge;',
          'varying vec2 vPos;',
          'void main() {',
          '  float r = length(vPos);',
          '  float normR = clamp((r - 0.45) / (1.52 - 0.45), 0.0, 1.0);',
          '  float a = atan(vPos.y, vPos.x);',
          '  float speed = 3.2 + uCharge * 9.0;',
          '  float bands = sin(normR * 22.0 - uTime * speed + a * 3.0) * 0.5 + 0.5;',
          '  float fine = sin(normR * 46.0 + a * 5.0 - uTime * speed * 1.4) * 0.5 + 0.5;',
          '  vec3 hotInner = vec3(1.0, 0.96, 0.82);',
          '  vec3 midAmber = vec3(1.0, 0.52, 0.16);',
          '  vec3 outerViolet = vec3(0.58, 0.22, 0.96);',
          '  vec3 chargeCyan = vec3(0.35, 0.92, 1.0);',
          '  vec3 col = mix(hotInner, midAmber, smoothstep(0.0, 0.36, normR));',
          '  col = mix(col, outerViolet, smoothstep(0.32, 0.92, normR));',
          '  col = mix(col, chargeCyan, uCharge * 0.55 * (1.0 - normR));',
          '  col *= 0.72 + 0.38 * bands + 0.18 * fine;',
          '  float alpha = smoothstep(0.0, 0.08, normR) * (1.0 - smoothstep(0.55, 1.0, normR));',
          '  gl_FragColor = vec4(col, alpha * 0.95);',
          '}'
        ].join('\n'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      this.accretionDisk = new THREE.Mesh(new THREE.RingGeometry(0.45, 1.52, 72, 4), diskMat);
      this.accretionDisk.rotation.set(1.16, 0.14, -0.18);
      this.bhGroup.add(this.accretionDisk);

      // 引力透镜上下弯折光拱（卡冈图雅标志性立面光环）
      this.lensingArch = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.64, 64), diskMat);
      this.lensingArch.rotation.set(0.12, -0.1, 0.08);
      this.bhGroup.add(this.lensingArch);

      // 3. 320 颗对数螺旋吸入星尘
      this._initSpiralDust();

      // 4. 漂浮 3D 音符与超新星爆发层
      this.noteGroup = new THREE.Group();
      this.bhGroup.add(this.noteGroup);
      this.novaGroup = new THREE.Group();
      this.bhGroup.add(this.novaGroup);
      this.shardGeo = new THREE.OctahedronGeometry(0.058, 0);

      for (var i = 0; i < 7; i++) {
        this.spawnOrbitNote(true);
      }

      this._bindPointer();
      this._bindMic();
      this._bindButtons();
    },

    _initSpiralDust: function () {
      var FX = window.CONCERT_FX;
      var pos = new Float32Array(DUST_COUNT * 3);
      this.dustState = [];
      for (var i = 0; i < DUST_COUNT; i++) {
        var r = 0.48 + Math.random() * 1.45;
        var a = Math.random() * Math.PI * 2;
        var y = (Math.random() - 0.5) * 0.45 * (r / 1.5);
        this.dustState.push({ r: r, a: a, y: y, spd: 0.7 + Math.random() * 0.8 });
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = Math.sin(a) * r;
      }
      this.dustGeo = new THREE.BufferGeometry();
      this.dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      var dustMat = new THREE.PointsMaterial({
        size: 0.11,
        map: FX.glowTexture(),
        color: 0xffd89e,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      this.dustPoints = new THREE.Points(this.dustGeo, dustMat);
      this.dustPoints.rotation.set(0.35, 0, -0.18);
      this.bhGroup.add(this.dustPoints);
    },

    spawnOrbitNote: function (randomRadius) {
      if (this.orbitNotes.length >= 11) return;
      var FX = window.CONCERT_FX;
      var cIdx = Math.floor(Math.random() * RAINBOW.length);
      var hex = RAINBOW[cIdx];
      var mesh = FX.make3DNote(hex, 0.95);
      var r = randomRadius ? (0.75 + Math.random() * 1.15) : (1.55 + Math.random() * 0.45);
      var a = Math.random() * Math.PI * 2;
      var tilt = (Math.random() - 0.5) * 0.65;
      this.noteGroup.add(mesh);
      this.orbitNotes.push({
        mesh: mesh,
        hex: hex,
        r: r,
        a: a,
        tilt: tilt,
        inwardSpeed: 0.18 + Math.random() * 0.14
      });
    },

    _bindButtons: function () {
      var self = this;
      var btnNova = document.getElementById('btn-trigger-nova');
      if (btnNova) {
        btnNova.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          self.triggerSupernova(1.0);
        });
      }
      var btnFeed = document.getElementById('btn-feed-notes');
      if (btnFeed) {
        btnFeed.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          for (var i = 0; i < 4; i++) self.spawnOrbitNote(false);
          window.CONCERT_AUDIO.playNote(4, 0.65, 'harp');
        });
      }
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function (peak) {
        if (!window.CONCERT_AR.isActive()) return;
        // 如果观众正在按住蓄力且已经蓄满 45%，舞台高潮重音直接帮观众引爆超新星！
        if (self.charging && self.charge >= 0.45) {
          self.releaseCharge(true);
          return;
        }
        self.spawnOrbitNote(false);
        self.novaFlash = Math.max(self.novaFlash, 0.45 + peak * 0.5);
      });
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.control-bar') || ev.target.closest('.hud-btn') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate') || ev.target.closest('.scan-preview-tip')));
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !window.CONCERT_AR.isActive()) return;
        self.charging = true;
        window.CONCERT_AUDIO.startGravityCharge();
      }, { passive: true });

      var end = function () {
        if (!self.charging) return;
        self.releaseCharge(false);
      };
      window.addEventListener('pointerup', end, { passive: true });
      window.addEventListener('pointercancel', end, { passive: true });
    },

    releaseCharge: function (fromStageBeat) {
      this.charging = false;
      var power = this.charge;
      this.charge = 0;
      var fill = document.getElementById('energy-fill');
      if (fill) fill.style.width = '0%';

      if (power >= 0.22) {
        window.CONCERT_AUDIO.stopGravityCharge(false);
        this.triggerSupernova(power, fromStageBeat);
      } else {
        // 轻点屏幕：向黑洞投射 2 颗新音符并拨响竖琴泛音
        window.CONCERT_AUDIO.stopGravityCharge(false);
        window.CONCERT_AUDIO.playMelodyStep('celesta', 0.85);
        this.spawnOrbitNote(false);
        this.spawnOrbitNote(false);
      }
    },

    triggerSupernova: function (power, fromStageBeat) {
      var FX = window.CONCERT_FX;
      var p = Math.max(0.5, Math.min(1.0, power || 1.0));
      this.novaFlash = 1.8 * p;
      this.absorbed += Math.round(8 * p);

      var sc = document.getElementById('hud-score');
      if (sc) sc.textContent = '🕳️ ' + this.absorbed;

      window.CONCERT_AUDIO.playSupernovaChord();
      window.CONCERT_AR.showToast(fromStageBeat ? '💥 舞台高潮共振！超新星彩虹大爆发' : '🌈 超新星引力音爆！吐出漫天彩虹星河');
      FX.popupText(window.innerWidth * 0.5, window.innerHeight * 0.42, 'SUPERNOVA 🌈✨', '#ffe066');

      // 1. 双层彩虹冲击波球壳
      var colors = [0xff7eb8, 0x72f6ff, 0xffe066];
      for (var w = 0; w < colors.length; w++) {
        var wMat = new THREE.MeshBasicMaterial({
          color: colors[w],
          transparent: true,
          opacity: 0.75,
          wireframe: w === 2,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        var wMesh = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 18), wMat);
        this.novaGroup.add(wMesh);
        this.shockwaves.push({
          mesh: wMesh, mat: wMat,
          life: -w * 0.07,
          maxLife: 0.95,
          maxScale: (3.2 + w * 0.8) * p
        });
      }

      // 2. 喷射 32 颗彩虹立体音符与宝石星屑
      var burstCount = Math.round(28 * p) + 8;
      for (var i = 0; i < burstCount; i++) {
        var hex = RAINBOW[i % RAINBOW.length];
        var mesh;
        if (i % 3 === 0) {
          mesh = FX.make3DNote(hex, 0.85);
        } else {
          var sm = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.96 });
          mesh = new THREE.Mesh(this.shardGeo, sm);
        }
        mesh.position.set(0, 0, 0);
        var theta = Math.random() * Math.PI * 2;
        var phi = Math.acos(2 * Math.random() - 1);
        var spd = (1.6 + Math.random() * 2.4) * p;
        this.novaGroup.add(mesh);
        this.novaShards.push({
          mesh: mesh,
          vx: Math.sin(phi) * Math.cos(theta) * spd,
          vy: Math.sin(phi) * Math.sin(theta) * spd,
          vz: Math.cos(phi) * spd * 0.75 + 0.35,
          life: 0,
          maxLife: 1.15 + Math.random() * 0.55
        });
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      var micE = window.CONCERT_MIC.smoothEnergy || 0;
      this.novaFlash *= Math.exp(-dt * 3.2);

      // 1. 蓄力状态推进
      if (this.charging) {
        this.charge = Math.min(1.0, this.charge + dt * 0.62);
        window.CONCERT_AUDIO.updateGravityCharge(this.charge);
        var fill = document.getElementById('energy-fill');
        if (fill) fill.style.width = Math.round(this.charge * 100) + '%';
        // 蓄力到临界值时微震动
        var shake = this.charge * 0.032;
        this.bhGroup.position.set((Math.random() - 0.5) * shake, 0.08 + (Math.random() - 0.5) * shake, 0.12);
      } else {
        this.bhGroup.position.set(0, 0.08 + Math.sin(this.time * 1.4) * 0.03, 0.12);
      }

      // 更新黑洞与吸积盘 GLSL Uniform
      var compress = 1 - this.charge * 0.34 + this.novaFlash * 0.25;
      this.accretionDisk.scale.setScalar(compress);
      this.lensingArch.scale.setScalar(1 - this.charge * 0.18 + this.novaFlash * 0.22);
      this.photonUniforms.uTime.value = this.time;
      this.photonUniforms.uCharge.value = this.charge + this.novaFlash * 0.4;
      this.diskUniforms.uTime.value = this.time;
      this.diskUniforms.uCharge.value = this.charge + micE * 0.5;
      this.bgGlow.scale.setScalar(3.2 + this.novaFlash * 1.8 + this.charge * 0.9 + micE * 0.7);

      // 2. 320 颗星尘螺旋吸入
      var dAttr = this.dustGeo.attributes.position;
      var pullMul = 1 + this.charge * 5.2 + micE * 1.5;
      for (var i = 0; i < DUST_COUNT; i++) {
        var d = this.dustState[i];
        d.a += dt * (1.4 / Math.max(0.35, d.r)) * d.spd * pullMul;
        d.r -= dt * 0.32 * d.spd * pullMul;
        if (d.r <= 0.41) {
          d.r = 1.55 + Math.random() * 0.45;
          d.a = Math.random() * Math.PI * 2;
        }
        dAttr.setXYZ(i, Math.cos(d.a) * d.r, d.y * (d.r / 1.6), Math.sin(d.a) * d.r * 0.55);
      }
      dAttr.needsUpdate = true;

      // 3. 轨道立体音符螺旋吸入并在视界边缘发声
      this.noteSpawnClock += dt;
      if (this.noteSpawnClock > 0.85 && this.orbitNotes.length < 8) {
        this.noteSpawnClock = 0;
        this.spawnOrbitNote(false);
      }
      for (var n = this.orbitNotes.length - 1; n >= 0; n--) {
        var on = this.orbitNotes[n];
        on.a += dt * (1.25 / Math.max(0.4, on.r)) * pullMul;
        on.r -= dt * on.inwardSpeed * pullMul;
        if (on.r <= 0.43) {
          // 音符被黑洞吞噬：化作一道光脉冲 + 轻柔八音盒余音
          this.noteGroup.remove(on.mesh);
          this.orbitNotes.splice(n, 1);
          this.absorbed++;
          var scEl = document.getElementById('hud-score');
          if (scEl) scEl.textContent = '🕳️ ' + this.absorbed;
          if (!this.charging && window.CONCERT_AR.isActive()) {
            window.CONCERT_AUDIO.playMelodyStep('celesta', 0.48);
          }
          if (!this.charging) {
            this.charge = Math.min(0.95, this.charge + 0.06);
            var fl = document.getElementById('energy-fill');
            if (fl) fl.style.width = Math.round(this.charge * 100) + '%';
          }
          continue;
        }
        on.mesh.position.set(
          Math.cos(on.a) * on.r,
          Math.sin(on.a) * on.r * 0.42 + on.tilt * (on.r / 1.8),
          Math.sin(on.a) * on.r * 0.6
        );
        on.mesh.scale.setScalar(Math.min(1, (on.r - 0.35) * 1.1));
        on.mesh.rotation.z += dt * 2.5;
      }

      // 4. 超新星冲击波与彩虹碎片更新
      for (var w = this.shockwaves.length - 1; w >= 0; w--) {
        var sw = this.shockwaves[w];
        sw.life += dt;
        if (sw.life < 0) { sw.mesh.visible = false; continue; }
        sw.mesh.visible = true;
        if (sw.life >= sw.maxLife) {
          this.novaGroup.remove(sw.mesh);
          sw.mat.dispose();
          this.shockwaves.splice(w, 1);
          continue;
        }
        var wp = sw.life / sw.maxLife;
        var easeOut = 1 - Math.pow(1 - wp, 3);
        sw.mesh.scale.setScalar(0.5 + easeOut * sw.maxScale);
        sw.mat.opacity = (1 - wp) * 0.68;
      }

      for (var s = this.novaShards.length - 1; s >= 0; s--) {
        var sh = this.novaShards[s];
        sh.life += dt;
        if (sh.life >= sh.maxLife) {
          this.novaGroup.remove(sh.mesh);
          this.novaShards.splice(s, 1);
          continue;
        }
        var sp = sh.life / sh.maxLife;
        sh.vx *= 0.97; sh.vy *= 0.97; sh.vz *= 0.97;
        sh.mesh.position.x += sh.vx * dt;
        sh.mesh.position.y += sh.vy * dt;
        sh.mesh.position.z += sh.vz * dt;
        sh.mesh.rotation.x += dt * 4;
        sh.mesh.rotation.y += dt * 5;
        sh.mesh.scale.setScalar(1 - sp * 0.78);
      }
    }
  });
})();
