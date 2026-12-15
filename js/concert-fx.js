/**
 * 《生命之歌 · AI 交互音乐会》高级视觉与材质特效库 (CONCERT_FX)
 * - 程序化高精度发光贴图（柔和径向光晕、十字星芒、奇异魔法符文环、舞台光束）
 * - 程序化摄影棚环境反射贴图（让金属、玻璃、盲盒玩具材质呈现细腻高光与边缘反射）
 * - 精致 3D 迷你乐器/萌物眼睛高光构件生成工具
 * - 屏幕 2D 飘字（+1 ♪、COMBO!）与物理弹簧阻尼函数
 */
(function () {
  'use strict';

  var _cache = {};

  function getTHREE() {
    return window.AFRAME && window.AFRAME.THREE;
  }

  /** 1. 柔和光学辉光贴图（AdditiveBlending 零硬边，营造高级 Bloom 光感） */
  function glowTexture() {
    if (_cache.glow) return _cache.glow;
    var THREE = getTHREE();
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0.0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,250,240,0.82)');
    g.addColorStop(0.5, 'rgba(255,220,245,0.32)');
    g.addColorStop(1.0, 'rgba(255,200,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    _cache.glow = tex;
    return tex;
  }

  /** 2. 十字璀璨星芒贴图（粒子高光与魔法闪烁） */
  function starFlareTexture() {
    if (_cache.flare) return _cache.flare;
    var THREE = getTHREE();
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 0, 64, 64, 60);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,245,210,0.55)');
    g.addColorStop(1, 'rgba(255,220,180,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    ctx.save();
    ctx.translate(64, 64);
    for (var i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 4);
      var lg = ctx.createLinearGradient(-58, 0, 58, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, i % 2 === 0 ? 'rgba(255,255,255,0.95)' : 'rgba(255,240,200,0.45)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(0, 0, i % 2 === 0 ? 58 : 34, i % 2 === 0 ? 3.2 : 2.0, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    var tex = new THREE.CanvasTexture(c);
    _cache.flare = tex;
    return tex;
  }

  /** 3. 奇异秘术几何符文环贴图（用于 #6 魔法传送门 & #13 交响乐台） */
  function arcaneRingTexture(primaryHex, secondaryHex) {
    var key = 'arcane_' + primaryHex + '_' + secondaryHex;
    if (_cache[key]) return _cache[key];
    var THREE = getTHREE();
    var c = document.createElement('canvas');
    c.width = c.height = 512;
    var ctx = c.getContext('2d');
    ctx.translate(256, 256);

    ctx.strokeStyle = primaryHex || '#ffb84d';
    ctx.shadowColor = secondaryHex || '#ff6a00';
    ctx.shadowBlur = 14;

    // 外双环
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 232, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, 0, 206, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 158, 0, Math.PI * 2); ctx.stroke();

    // 交错双正方形神圣几何（奇异博士标志性八角曼陀罗）
    for (var s = 0; s < 3; s++) {
      ctx.save();
      ctx.rotate((s * Math.PI) / 6);
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-144, -144, 288, 288);
      ctx.restore();
    }

    // 24 个星象音符铭文刻度
    var glyphs = ['♪', '♫', '✦', '◈', '☉', '☽', '✶', '❖'];
    ctx.fillStyle = '#fff3d1';
    ctx.font = 'bold 20px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < 24; i++) {
      var a = (i / 24) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillText(glyphs[i % glyphs.length], 0, -219);
      ctx.beginPath();
      ctx.moveTo(0, -158);
      ctx.lineTo(0, -172);
      ctx.stroke();
      ctx.restore();
    }

    var tex = new THREE.CanvasTexture(c);
    _cache[key] = tex;
    return tex;
  }

  /** 4. 摄影棚柔和渐变反射 CubeTexture（赋予金属、盲盒角色、水晶球真实高级光泽） */
  function studioEnvMap() {
    if (_cache.envMap) return _cache.envMap;
    var THREE = getTHREE();
    var faces = [];
    var topCols = [
      ['#5b38a8', '#1d103d'], ['#6c3fa8', '#1e1240'],
      ['#fff0d4', '#8e64d8'], ['#140a2a', '#090514'],
      ['#7848b8', '#221348'], ['#4b3494', '#180d36']
    ];
    for (var i = 0; i < 6; i++) {
      var c = document.createElement('canvas');
      c.width = c.height = 64;
      var ctx = c.getContext('2d');
      var g = ctx.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0, topCols[i][0]);
      g.addColorStop(1, topCols[i][1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      // 棚灯柔光箱高光斑
      if (i === 0 || i === 2 || i === 4) {
        var rg = ctx.createRadialGradient(32, 20, 1, 32, 20, 22);
        rg.addColorStop(0, 'rgba(255,252,240,0.92)');
        rg.addColorStop(1, 'rgba(255,252,240,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, 64, 64);
      }
      faces.push(c);
    }
    var cube = new THREE.CubeTexture(faces);
    cube.needsUpdate = true;
    _cache.envMap = cube;
    return cube;
  }

  /** 创建带辉光光晕的发光 Sprite */
  function makeGlowSprite(colorHex, scale, useFlare) {
    var THREE = getTHREE();
    var mat = new THREE.SpriteMaterial({
      map: useFlare ? starFlareTexture() : glowTexture(),
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var sp = new THREE.Sprite(mat);
    sp.scale.setScalar(scale || 0.4);
    return sp;
  }

  /** 创建盲盒级灵动大眼睛（黑亮眼珠 + 双层白色眼神光） */
  function makeCuteEye(radius) {
    var THREE = getTHREE();
    var r = radius || 0.038;
    var g = new THREE.Group();
    var pupil = new THREE.Mesh(
      new THREE.SphereGeometry(r, 14, 12),
      new THREE.MeshStandardMaterial({
        color: 0x161024, roughness: 0.12, metalness: 0.2, envMap: studioEnvMap()
      })
    );
    pupil.scale.set(1, 1.08, 0.72);
    g.add(pupil);

    var hi1 = new THREE.Mesh(
      new THREE.SphereGeometry(r * 0.34, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    hi1.position.set(r * 0.32, r * 0.36, r * 0.58);
    g.add(hi1);

    var hi2 = new THREE.Mesh(
      new THREE.SphereGeometry(r * 0.16, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffeef8 })
    );
    hi2.position.set(-r * 0.28, -r * 0.24, r * 0.6);
    g.add(hi2);
    return g;
  }

  /** 创建精致 3D 立体八分音符模型（带金属/宝石光泽与柔光晕） */
  function make3DNote(colorHex, size) {
    var THREE = getTHREE();
    var s = size || 1;
    var group = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.38,
      roughness: 0.2,
      metalness: 0.45,
      envMap: studioEnvMap()
    });
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.085 * s, 16, 14), mat);
    head.scale.set(1.22, 0.88, 0.82);
    head.rotation.z = 0.36;
    head.position.set(-0.03 * s, -0.08 * s, 0);
    group.add(head);

    var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * s, 0.018 * s, 0.26 * s, 10), mat);
    stem.position.set(0.05 * s, 0.05 * s, 0);
    group.add(stem);

    // 飘逸弧形音符尾旗
    var flag = new THREE.Mesh(new THREE.TorusGeometry(0.065 * s, 0.016 * s, 8, 16, Math.PI * 0.85), mat);
    flag.position.set(0.095 * s, 0.125 * s, 0);
    flag.rotation.z = -0.7;
    group.add(flag);

    var glow = makeGlowSprite(colorHex, 0.44 * s, false);
    group.add(glow);
    return group;
  }

  /** 创建精致 3D 迷你乐器宝物（0:黄金竖琴, 1:星光小号, 2:水晶琵琶/琴, 3:时光沙漏, 4:双音符宝石） */
  function makeMiniInstrument(typeIdx, scale) {
    var THREE = getTHREE();
    var s = scale || 1;
    var env = studioEnvMap();
    var g = new THREE.Group();
    var t = ((typeIdx | 0) % 5 + 5) % 5;

    var goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd56b, emissive: 0x6e4400, emissiveIntensity: 0.28,
      roughness: 0.18, metalness: 0.85, envMap: env
    });
    var roseMat = new THREE.MeshStandardMaterial({
      color: 0xff7eb8, emissive: 0x66143c, emissiveIntensity: 0.32,
      roughness: 0.22, metalness: 0.35, envMap: env
    });
    var cyanMat = new THREE.MeshStandardMaterial({
      color: 0x72f2ff, emissive: 0x105566, emissiveIntensity: 0.38,
      roughness: 0.15, metalness: 0.3, envMap: env
    });

    if (t === 0) {
      // 迷你黄金星竖琴
      var arch = new THREE.Mesh(new THREE.TorusGeometry(0.13 * s, 0.022 * s, 10, 24, Math.PI * 1.35), goldMat);
      arch.rotation.z = 0.6;
      g.add(arch);
      var pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * s, 0.022 * s, 0.26 * s, 10), goldMat);
      pillar.position.set(-0.11 * s, 0, 0);
      g.add(pillar);
      var strMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });
      for (var i = 0; i < 4; i++) {
        var st = new THREE.Mesh(new THREE.CylinderGeometry(0.004 * s, 0.004 * s, (0.20 - i * 0.025) * s, 6), strMat);
        st.position.set((-0.06 + i * 0.042) * s, -0.01 * s, 0);
        g.add(st);
      }
      g.add(makeGlowSprite(0xffd86b, 0.52 * s, false));
    } else if (t === 1) {
      // 皇家黄金小号
      var tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * s, 0.018 * s, 0.24 * s, 10), goldMat);
      tube.rotation.z = Math.PI / 2;
      g.add(tube);
      var bell = new THREE.Mesh(new THREE.ConeGeometry(0.085 * s, 0.12 * s, 18, 1, true), goldMat);
      bell.material.side = THREE.DoubleSide;
      bell.rotation.z = Math.PI / 2;
      bell.position.set(0.14 * s, 0, 0);
      g.add(bell);
      var loop = new THREE.Mesh(new THREE.TorusGeometry(0.045 * s, 0.013 * s, 8, 18), goldMat);
      loop.position.set(-0.01 * s, -0.04 * s, 0);
      g.add(loop);
      g.add(makeGlowSprite(0xffbe55, 0.5 * s, false));
    } else if (t === 2) {
      // 梦幻水晶小提琴/鲁特琴
      var body1 = new THREE.Mesh(new THREE.SphereGeometry(0.095 * s, 16, 14), roseMat);
      body1.scale.set(0.95, 1.15, 0.42);
      body1.position.set(0, -0.06 * s, 0);
      g.add(body1);
      var body2 = new THREE.Mesh(new THREE.SphereGeometry(0.072 * s, 14, 12), roseMat);
      body2.scale.set(0.92, 1.0, 0.42);
      body2.position.set(0, 0.04 * s, 0);
      g.add(body2);
      var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.016 * s, 0.02 * s, 0.18 * s, 8), goldMat);
      neck.position.set(0, 0.16 * s, 0);
      g.add(neck);
      g.add(makeGlowSprite(0xff82c4, 0.52 * s, false));
    } else if (t === 3) {
      // 时光星沙漏
      var cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.085 * s, 0.12 * s, 16), cyanMat);
      cone1.rotation.x = Math.PI;
      cone1.position.set(0, 0.062 * s, 0);
      g.add(cone1);
      var cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.085 * s, 0.12 * s, 16), cyanMat);
      cone2.position.set(0, -0.062 * s, 0);
      g.add(cone2);
      var cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.098 * s, 0.098 * s, 0.022 * s, 16), goldMat);
      cap1.position.set(0, 0.125 * s, 0);
      var cap2 = cap1.clone();
      cap2.position.set(0, -0.125 * s, 0);
      g.add(cap1); g.add(cap2);
      g.add(makeGlowSprite(0x72f6ff, 0.52 * s, false));
    } else {
      // 璀璨双八分音符宝石
      var n = make3DNote(0xc084fc, 1.05 * s);
      g.add(n);
    }
    return g;
  }

  /** 屏幕 2D 飘字（clientX, clientY 处弹出 "+1 ♪" / "COMBO!"） */
  function popupText(x, y, text, color) {
    var layer = document.getElementById('fx-overlay');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'fx-overlay';
      document.body.appendChild(layer);
    }
    var el = document.createElement('div');
    el.className = 'fx-pop';
    el.textContent = text;
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    if (color) el.style.color = color;
    layer.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 900);
  }

  /** 世界坐标投射到屏幕像素坐标 */
  function worldToScreen(worldVec3) {
    var ar = window.CONCERT_AR;
    var sceneEl = ar && ar.sceneEl;
    var camera = sceneEl && sceneEl.camera;
    var canvas = sceneEl && sceneEl.renderer && sceneEl.renderer.domElement;
    if (!camera || !canvas) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5, visible: false };
    ar.syncProjectionInverse(camera);
    camera.updateMatrixWorld(true);
    var v = worldVec3.clone().project(camera);
    var rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
      visible: v.z >= -1 && v.z <= 1 && isFinite(v.x) && isFinite(v.y)
    };
  }

  window.CONCERT_FX = {
    glowTexture: glowTexture,
    starFlareTexture: starFlareTexture,
    arcaneRingTexture: arcaneRingTexture,
    studioEnvMap: studioEnvMap,
    makeGlowSprite: makeGlowSprite,
    makeCuteEye: makeCuteEye,
    make3DNote: make3DNote,
    makeMiniInstrument: makeMiniInstrument,
    popupText: popupText,
    worldToScreen: worldToScreen
  };
})();
