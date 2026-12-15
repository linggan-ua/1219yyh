/**
 * 液态声塑 · MERCURY — 高精度 GLSL 液态金属流体雕塑
 * - 3D Simplex Noise 实时有机液态形变 + 切线有限差分法线重算（真实液态镜面折射反光）
 * - 指尖按住/滑动实时在雕塑表面拉起液态波峰并激起球面同心波纹；长按向内压缩蓄力，松手释放声学涟漪
 * - 3 套美术馆级光学质感平滑过渡：黑曜水银 (Obsidian) / 鎏金熔液 (Aurum) / 极光棱镜 (Prism)
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;

  var PALETTES = {
    obsidian: {
      base: new THREE.Color(0x090910),
      mid: new THREE.Color(0x2d2942),
      rim: new THREE.Color(0xd8c8ff),
      spec: new THREE.Color(0xffffff),
      iri: 0.42
    },
    aurum: {
      base: new THREE.Color(0x160f06),
      mid: new THREE.Color(0x8a5e22),
      rim: new THREE.Color(0xffe4a8),
      spec: new THREE.Color(0xfff6e0),
      iri: 0.25
    },
    prism: {
      base: new THREE.Color(0x0c0e24),
      mid: new THREE.Color(0x283668),
      rim: new THREE.Color(0x9ceeff),
      spec: new THREE.Color(0xffffff),
      iri: 0.92
    }
  };

  var VERT_SHADER = [
    'uniform float uTime;',
    'uniform vec3 uTouchDir;',
    'uniform float uTouchStrength;',
    'uniform float uRippleTime;',
    'uniform float uRippleAmp;',
    'uniform float uCompress;',
    'varying vec3 vNormalView;',
    'varying vec3 vViewDir;',
    'varying float vDisp;',
    'varying float vRipple;',

    // 3D Simplex Noise (Ashima Arts)
    'vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}',
    'vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}',
    'float snoise(vec3 v){',
    '  const vec2 C = vec2(1.0/6.0, 1.0/3.0);',
    '  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);',
    '  vec3 i  = floor(v + dot(v, C.yyy));',
    '  vec3 x0 = v - i + dot(i, C.xxx);',
    '  vec3 g = step(x0.yzx, x0.xyz);',
    '  vec3 l = 1.0 - g;',
    '  vec3 i1 = min(g.xyz, l.zxy);',
    '  vec3 i2 = max(g.xyz, l.zxy);',
    '  vec3 x1 = x0 - i1 + C.xxx;',
    '  vec3 x2 = x0 - i2 + C.yyy;',
    '  vec3 x3 = x0 - D.yyy;',
    '  i = mod(i, 289.0);',
    '  vec4 p = permute(permute(permute(',
    '    i.z + vec4(0.0, i1.z, i2.z, 1.0))',
    '    + i.y + vec4(0.0, i1.y, i2.y, 1.0))',
    '    + i.x + vec4(0.0, i1.x, i2.x, 1.0));',
    '  float n_ = 1.0/7.0;',
    '  vec3 ns = n_ * D.wyz - D.xzx;',
    '  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);',
    '  vec4 x_ = floor(j * ns.z);',
    '  vec4 y_ = floor(j - 7.0 * x_);',
    '  vec4 x = x_ * ns.x + ns.yyyy;',
    '  vec4 y = y_ * ns.x + ns.yyyy;',
    '  vec4 h = 1.0 - abs(x) - abs(y);',
    '  vec4 b0 = vec4(x.xy, y.xy);',
    '  vec4 b1 = vec4(x.zw, y.zw);',
    '  vec4 s0 = floor(b0)*2.0 + 1.0;',
    '  vec4 s1 = floor(b1)*2.0 + 1.0;',
    '  vec4 sh = -step(h, vec4(0.0));',
    '  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;',
    '  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;',
    '  vec3 p0 = vec3(a0.xy, h.x);',
    '  vec3 p1 = vec3(a0.zw, h.y);',
    '  vec3 p2 = vec3(a1.xy, h.z);',
    '  vec3 p3 = vec3(a1.zw, h.w);',
    '  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));',
    '  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;',
    '  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);',
    '  m = m * m;',
    '  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));',
    '}',

    'float evalDisp(vec3 dir) {',
    '  float n1 = snoise(dir * 1.45 + vec3(uTime * 0.28, -uTime * 0.22, uTime * 0.18));',
    '  float n2 = snoise(dir * 3.10 + vec3(-uTime * 0.55, uTime * 0.42, 0.0)) * 0.34;',
    '  float baseFluid = (n1 + n2) * (0.14 + uTouchStrength * 0.09 + uCompress * 0.11);',
    '  float ang = acos(clamp(dot(dir, normalize(uTouchDir)), -1.0, 1.0));',
    '  float pull = exp(-ang * ang * 3.2) * uTouchStrength * 0.26;',
    '  float wave = sin(ang * 14.0 - uRippleTime * 11.5) * exp(-ang * 2.1) * uRippleAmp * 0.13;',
    '  float pinch = -uCompress * 0.18;',
    '  return baseFluid + pull + wave + pinch;',
    '}',

    'void main() {',
    '  vec3 dir = normalize(position);',
    '  float d = evalDisp(dir);',
    '  float baseR = length(position);',
    '  vec3 pos = dir * (baseR + d);',

    '  // 切线空间双方向有限差分，重构真实液态曲面法线',
    '  vec3 upRef = abs(dir.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);',
    '  vec3 t1 = normalize(cross(upRef, dir));',
    '  vec3 t2 = normalize(cross(dir, t1));',
    '  float eps = 0.028;',
    '  vec3 d1 = normalize(dir + t1 * eps);',
    '  vec3 d2 = normalize(dir + t2 * eps);',
    '  vec3 p1 = d1 * (baseR + evalDisp(d1));',
    '  vec3 p2 = d2 * (baseR + evalDisp(d2));',
    '  vec3 perturbedN = normalize(cross(p2 - pos, p1 - pos));',
    '  if (dot(perturbedN, dir) < 0.0) perturbedN = -perturbedN;',

    '  vec4 mv = modelViewMatrix * vec4(pos, 1.0);',
    '  vNormalView = normalize(normalMatrix * perturbedN);',
    '  vViewDir = normalize(-mv.xyz);',
    '  vDisp = d;',
    '  float ang = acos(clamp(dot(dir, normalize(uTouchDir)), -1.0, 1.0));',
    '  vRipple = exp(-ang * 2.2) * (uTouchStrength * 0.7 + uRippleAmp);',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');

  var FRAG_SHADER = [
    'uniform float uTime;',
    'uniform vec3 uBaseCol;',
    'uniform vec3 uMidCol;',
    'uniform vec3 uRimCol;',
    'uniform vec3 uSpecCol;',
    'uniform float uIri;',
    'uniform float uCompress;',
    'varying vec3 vNormalView;',
    'varying vec3 vViewDir;',
    'varying float vDisp;',
    'varying float vRipple;',

    // 薄膜干涉彩虹色（克制版油膜光学折射）
    'vec3 thinFilm(float t) {',
    '  return 0.5 + 0.5 * cos(6.28318 * (vec3(1.0, 0.95, 0.88) * t + vec3(0.0, 0.28, 0.58)));',
    '}',

    'void main() {',
    '  vec3 N = normalize(vNormalView);',
    '  vec3 V = normalize(vViewDir);',
    '  vec3 R = reflect(-V, N);',
    '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
    '  float fresnel = pow(1.0 - ndv, 3.0);',

    '  // 摄影棚双柔光箱镜面反射',
    '  vec3 L1 = normalize(vec3(0.55, 0.78, 0.65));',
    '  vec3 L2 = normalize(vec3(-0.72, -0.35, 0.58));',
    '  vec3 H1 = normalize(L1 + V);',
    '  vec3 H2 = normalize(L2 + V);',
    '  float spec1 = pow(max(dot(N, H1), 0.0), 68.0);',
    '  float spec2 = pow(max(dot(N, H2), 0.0), 22.0) * 0.45;',

    '  // 柔和金属环境带反射（模拟水银球反射暗场与天光）',
    '  float envBand = smoothstep(-0.25, 0.75, R.y) * 0.72 + smoothstep(0.65, 0.95, abs(R.x)) * 0.28;',
    '  vec3 col = mix(uBaseCol, uMidCol, clamp(envBand * 0.85 + vDisp * 1.4 + 0.2, 0.0, 1.0));',

    '  // 薄膜虹彩边缘光泽',
    '  vec3 iriCol = thinFilm(ndv * 1.25 + vDisp * 1.8 + uTime * 0.06);',
    '  vec3 rimTint = mix(uRimCol, iriCol, uIri);',
    '  col = mix(col, rimTint, fresnel * 0.88);',

    '  // 触控波纹处叠加微弱内发光 + 锐利高光',
    '  col += rimTint * clamp(vRipple, 0.0, 1.0) * 0.28;',
    '  col += uSpecCol * (spec1 * 1.15 + spec2 * 0.45);',
    '  col += uRimCol * uCompress * fresnel * 0.55;',

    '  gl_FragColor = vec4(col, 0.98);',
    '}'
  ].join('\n');

  function makeSoftDotTexture() {
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(245,236,225,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  AFRAME.registerComponent('mercury-sculpture', {
    init: function () {
      var root = this.el.object3D;
      this.time = 0;
      this.mode = 'obsidian';
      this.targetPal = PALETTES.obsidian;

      this.isDown = false;
      this.downAt = 0;
      this.hasInteracted = false;
      this.lastPt = { x: 0.5, y: 0.5 };
      this.touchStrength = 0;
      this.targetTouchStrength = 0;
      this.rippleTime = 10;
      this.rippleAmp = 0;
      this.compress = 0;
      this.rotVelX = 0;
      this.rotVelY = 0;

      this.uniforms = {
        uTime: { value: 0 },
        uTouchDir: { value: new THREE.Vector3(0, 0, 1) },
        uTouchStrength: { value: 0 },
        uRippleTime: { value: 10 },
        uRippleAmp: { value: 0 },
        uCompress: { value: 0 },
        uBaseCol: { value: PALETTES.obsidian.base.clone() },
        uMidCol: { value: PALETTES.obsidian.mid.clone() },
        uRimCol: { value: PALETTES.obsidian.rim.clone() },
        uSpecCol: { value: PALETTES.obsidian.spec.clone() },
        uIri: { value: PALETTES.obsidian.iri }
      };

      // 1. 高细分液态金属核心雕塑
      var geo = new THREE.SphereGeometry(0.92, 96, 64);
      var mat = new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: VERT_SHADER,
        fragmentShader: FRAG_SHADER,
        transparent: true
      });
      this.mesh = new THREE.Mesh(geo, mat);
      root.add(this.mesh);

      // 2. 极克制的单道极细空间坐标环（赋予空间景深与建筑尺度感）
      this.hairlineMat = new THREE.MeshBasicMaterial({
        color: 0xf0e6d8,
        transparent: true,
        opacity: 0.26
      });
      this.hairline = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.0045, 8, 128), this.hairlineMat);
      this.hairline.rotation.set(1.18, 0.24, 0);
      root.add(this.hairline);

      // 3. 松手绽放时的声学扩散细环
      this.waveMat = new THREE.MeshBasicMaterial({
        color: 0xf5e6c8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      this.waveRing = new THREE.Mesh(new THREE.RingGeometry(0.96, 0.985, 96), this.waveMat);
      this.waveLife = 1;
      root.add(this.waveRing);

      // 4. 极微细悬浮微尘场（140 粒）
      var count = 140;
      var pos = new Float32Array(count * 3);
      this.dustBase = [];
      for (var i = 0; i < count; i++) {
        var r = 1.22 + Math.random() * 1.15;
        var theta = Math.random() * Math.PI * 2;
        var phi = Math.acos(2 * Math.random() - 1);
        var x = r * Math.sin(phi) * Math.cos(theta);
        var y = r * Math.sin(phi) * Math.sin(theta);
        var z = r * Math.cos(phi) * 0.7;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        this.dustBase.push({ x: x, y: y, z: z, phase: Math.random() * Math.PI * 2 });
      }
      this.dustGeo = new THREE.BufferGeometry();
      this.dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.dustMat = new THREE.PointsMaterial({
        size: 0.055,
        map: makeSoftDotTexture(),
        color: 0xf2ece4,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
      root.add(this.dustPoints);

      this._bindPointer();
      this._bindModeTabs();
    },

    _bindModeTabs: function () {
      var self = this;
      var tabs = document.querySelectorAll('[data-mode]');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          var m = tab.getAttribute('data-mode');
          if (!PALETTES[m]) return;
          self.mode = m;
          self.targetPal = PALETTES[m];
          self.triggerRipple(0.85);
          window.MERCURY_AUDIO.setMode(m);
          tabs.forEach(function (t) { t.classList.toggle('active', t === tab); });
        });
      });
    },

    _screenToSphereDir: function (nx, ny) {
      // 把屏幕归一坐标映射到面向观众的半球向量
      var sx = (nx - 0.5) * 2.1;
      var sy = -(ny - 0.5) * 2.1;
      var d2 = sx * sx + sy * sy;
      var sz = d2 < 1 ? Math.sqrt(1 - d2) : 0.15;
      var v = new THREE.Vector3(sx, sy, sz).normalize();
      // 变换到雕塑自身局部坐标系，保证旋转后波纹依然精准跟随指尖
      v.applyQuaternion(this.mesh.quaternion.clone().invert());
      return v;
    },

    triggerRipple: function (amp) {
      this.rippleTime = 0;
      this.rippleAmp = Math.max(this.rippleAmp, amp || 1.0);
    },

    _bindPointer: function () {
      var self = this;
      var isUi = function (ev) {
        return !!(ev.target && ev.target.closest && (ev.target.closest('.mode-bar') || ev.target.closest('.hud-actions') || ev.target.closest('.start-overlay') || ev.target.closest('#tap-gate') || ev.target.closest('#reticle-preview')));
      };

      window.addEventListener('pointerdown', function (ev) {
        if (isUi(ev) || !window.MERCURY_AR.isActive()) return;
        if (!self.hasInteracted) {
          self.hasInteracted = true;
          var wh = document.getElementById('whisper-hint');
          if (wh) wh.classList.add('faded');
        }
        var nx = ev.clientX / (window.innerWidth || 1);
        var ny = ev.clientY / (window.innerHeight || 1);
        self.isDown = true;
        self.downAt = performance.now();
        self.lastPt = { x: nx, y: ny };
        self.targetTouchStrength = 1.0;
        self.uniforms.uTouchDir.value.copy(self._screenToSphereDir(nx, ny));
        self.triggerRipple(1.0);
        window.MERCURY_AUDIO.beginTouch(nx, ny);
      }, { passive: true });

      window.addEventListener('pointermove', function (ev) {
        if (!self.isDown || isUi(ev) || !window.MERCURY_AR.isActive()) return;
        var nx = ev.clientX / (window.innerWidth || 1);
        var ny = ev.clientY / (window.innerHeight || 1);
        var dx = nx - self.lastPt.x;
        var dy = ny - self.lastPt.y;
        var spd = Math.hypot(dx, dy) * 30;
        self.lastPt = { x: nx, y: ny };

        self.rotVelY += dx * 2.4;
        self.rotVelX += dy * 2.4;
        self.uniforms.uTouchDir.value.lerp(self._screenToSphereDir(nx, ny), 0.35).normalize();
        if (spd > 0.35) self.rippleAmp = Math.max(self.rippleAmp, Math.min(1.0, spd * 0.45));
        window.MERCURY_AUDIO.moveTouch(nx, ny, spd);
      }, { passive: true });

      var end = function () {
        if (!self.isDown) return;
        self.isDown = false;
        self.targetTouchStrength = 0;
        var heldSec = (performance.now() - self.downAt) / 1000;
        var bloom = heldSec > 0.42;
        if (bloom) {
          self.triggerRipple(1.35);
          self.waveLife = 0;
        }
        window.MERCURY_AUDIO.endTouch(bloom);
      };
      window.addEventListener('pointerup', end, { passive: true });
      window.addEventListener('pointercancel', end, { passive: true });
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      this.rippleTime += dt;
      this.rippleAmp *= Math.exp(-dt * 1.9);

      // 触控与长按压缩平滑插值
      this.touchStrength += (this.targetTouchStrength - this.touchStrength) * Math.min(1, dt * 7);
      var targetCompress = this.isDown ? Math.min(1.0, (performance.now() - this.downAt) / 1400) : 0;
      this.compress += (targetCompress - this.compress) * Math.min(1, dt * (this.isDown ? 2.4 : 6.5));

      // 惯性阻尼旋转
      this.rotVelX *= Math.exp(-dt * 3.8);
      this.rotVelY *= Math.exp(-dt * 3.8);
      this.mesh.rotation.y += dt * 0.18 + this.rotVelY;
      this.mesh.rotation.x += this.rotVelX;
      this.mesh.rotation.x *= Math.exp(-dt * 0.6);

      // 材质色彩丝滑过渡
      var lerpK = Math.min(1, dt * 4.5);
      this.uniforms.uTime.value = this.time;
      this.uniforms.uTouchStrength.value = this.touchStrength;
      this.uniforms.uRippleTime.value = this.rippleTime;
      this.uniforms.uRippleAmp.value = this.rippleAmp;
      this.uniforms.uCompress.value = this.compress;
      this.uniforms.uBaseCol.value.lerp(this.targetPal.base, lerpK);
      this.uniforms.uMidCol.value.lerp(this.targetPal.mid, lerpK);
      this.uniforms.uRimCol.value.lerp(this.targetPal.rim, lerpK);
      this.uniforms.uSpecCol.value.lerp(this.targetPal.spec, lerpK);
      this.uniforms.uIri.value += (this.targetPal.iri - this.uniforms.uIri.value) * lerpK;

      // 极细空间环与声学扩散细环
      this.hairline.rotation.z += dt * (0.08 + this.touchStrength * 0.25);
      this.hairline.scale.setScalar(1 - this.compress * 0.08);
      this.hairlineMat.opacity = 0.22 + this.touchStrength * 0.22;

      if (this.waveLife < 1) {
        this.waveLife = Math.min(1, this.waveLife + dt * 0.85);
        var ease = 1 - Math.pow(1 - this.waveLife, 3);
        this.waveRing.scale.setScalar(0.95 + ease * 1.45);
        this.waveMat.opacity = (1 - this.waveLife) * 0.45;
      } else {
        this.waveMat.opacity = 0;
      }

      // 微尘场呼吸漂浮
      this.dustPoints.rotation.y -= dt * 0.06;
      this.dustPoints.scale.setScalar(1 - this.compress * 0.14);
    }
  });
})();
