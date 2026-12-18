/**
 * 3D AR 生命之树核心引擎 v2（精致有机曲线建模 · 凹凸木纹与流光脉络材质 · 420片立体叶脉叶 · 电影三点布光）
 * - 严格保持移动端 60fps 流畅：420片3D叶片、90颗3D雨滴、60颗3D萤火星尘均采用 InstancedMesh 单次 Draw Call！
 * - 精细材质与光影：
 *     1) 程序化木纹凹凸贴图 (bumpMap) + 发光生命树液脉络贴图 (emissiveMap)，配合太阳动态 PointLight 与轮廓背光呈现真实立体光影；
 *     2) 高清透明叶脉纹理 + 3D 拱形弯曲叶片网格 + 12 层树冠体积光雾 + 24 条渐变垂落时光柳丝；
 *     3) 太阳 3D 体积光锥采用羽化渐变贴图，呈现柔和真实的电影丁达尔光束精准打在树冠上！
 * - 完整保留：水光平衡竞争（水多发白发蔫变小 / 阳多晒黑变小 / 蓝色均衡加速成长 / 100% 变璀璨金色自动全场手机同步合奏）与全场声音实时同步！
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var UP_VEC = new THREE.Vector3(0, 1, 0);

  // 4 种高级生态光影色调（古木沉稳树干 + 梦幻发光花叶冠，彻底告别荧光塑料感！）
  var COL_WHITE_WILT_TRUNK  = new THREE.Color(0x9aa6b2);
  var COL_WHITE_WILT_LEAF   = new THREE.Color(0xeef5fc);
  var COL_BLACK_BURN_TRUNK  = new THREE.Color(0x161211);
  var COL_BLACK_BURN_LEAF   = new THREE.Color(0x2a2220);
  var COL_BLUE_HEALTH_TRUNK = new THREE.Color(0x2d3f59);
  var COL_BLUE_HEALTH_LEAF  = new THREE.Color(0x63e6ff);
  var COL_GOLD_BLOOM_TRUNK  = new THREE.Color(0x5c4223);
  var COL_GOLD_BLOOM_LEAF   = new THREE.Color(0xffe696);

  var COL_EMISSIVE_WILT = new THREE.Color(0x5a6875);
  var COL_EMISSIVE_BURN = new THREE.Color(0x0c0503);
  var COL_EMISSIVE_BLUE = new THREE.Color(0x2298f5);
  var COL_EMISSIVE_GOLD = new THREE.Color(0xffb830);

  /** 程序化高清贴图 1：纵向木纹凹凸图 + 发光生命树液脉络图 */
  function makeBarkTextures() {
    var cBump = document.createElement('canvas');
    var cEm = document.createElement('canvas');
    cBump.width = cEm.width = 256;
    cBump.height = cEm.height = 256;
    var ctxB = cBump.getContext('2d');
    var ctxE = cEm.getContext('2d');

    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, 256, 256);
    ctxE.fillStyle = '#181818';
    ctxE.fillRect(0, 0, 256, 256);

    // 纵向有机木纹沟壑
    for (var i = 0; i < 90; i++) {
      var x = (i / 90) * 256 + (Math.sin(i * 3.1) * 4);
      var shade = 95 + Math.floor(Math.sin(i * 1.7) * 48);
      ctxB.strokeStyle = 'rgb(' + shade + ',' + shade + ',' + shade + ')';
      ctxB.lineWidth = 1.5 + (i % 4);
      ctxB.beginPath();
      ctxB.moveTo(x, 0);
      ctxB.bezierCurveTo(x + 8, 85, x - 8, 170, x + 3, 256);
      ctxB.stroke();
    }

    // 细密发光树液能量脉络（让树干在暗处和光影下都散发高级生命感）
    ctxE.strokeStyle = '#ffffff';
    ctxE.shadowColor = '#ffffff';
    ctxE.shadowBlur = 8;
    for (var v = 0; v < 14; v++) {
      var vx = (v / 14) * 256 + 6;
      ctxE.lineWidth = v % 3 === 0 ? 2.4 : 1.1;
      ctxE.globalAlpha = v % 3 === 0 ? 0.85 : 0.45;
      ctxE.beginPath();
      ctxE.moveTo(vx, 0);
      ctxE.bezierCurveTo(vx + 16, 90, vx - 14, 170, vx + 4, 256);
      ctxE.stroke();
    }

    var bumpTex = new THREE.CanvasTexture(cBump);
    bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(2, 3);

    var emTex = new THREE.CanvasTexture(cEm);
    emTex.wrapS = emTex.wrapT = THREE.RepeatWrapping;
    emTex.repeat.set(2, 3);

    return { bump: bumpTex, emissive: emTex };
  }

  /** 程序化高清贴图 2：带优雅叶尖与半透明发光叶脉的真实叶片纹理 */
  function makeLeafTexture() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);

    // 优雅水滴柳叶轮廓
    var grad = ctx.createRadialGradient(64, 58, 6, 64, 64, 56);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(225,248,255,0.92)');
    grad.addColorStop(1, 'rgba(180,235,255,0.58)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(64, 8);
    ctx.bezierCurveTo(106, 36, 108, 86, 64, 120);
    ctx.bezierCurveTo(20, 86, 22, 36, 64, 8);
    ctx.closePath();
    ctx.fill();

    // 发光中脉与侧脉
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(64, 16);
    ctx.lineTo(64, 114);
    ctx.stroke();

    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.7;
    for (var i = 0; i < 4; i++) {
      var y = 36 + i * 18;
      ctx.beginPath();
      ctx.moveTo(64, y + 8);
      ctx.quadraticCurveTo(80, y, 90 - i * 3, y - 6);
      ctx.moveTo(64, y + 8);
      ctx.quadraticCurveTo(48, y, 38 + i * 3, y - 6);
      ctx.stroke();
    }
    return new THREE.CanvasTexture(c);
  }

  /** 程序化高清贴图 3：柔和星云与光晕贴图 */
  function makeGlowTex() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.62)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  /** 程序化高清贴图 4：羽化丁达尔体积光束渐变贴图（上下自然消散、带细微光线条纹） */
  function makeSunbeamTex() {
    var c = document.createElement('canvas');
    c.width = 128; c.height = 256;
    var ctx = c.getContext('2d');
    var vg = ctx.createLinearGradient(0, 0, 0, 256);
    vg.addColorStop(0, 'rgba(255,250,220,0.0)');
    vg.addColorStop(0.12, 'rgba(255,240,180,0.92)');
    vg.addColorStop(0.65, 'rgba(255,220,130,0.38)');
    vg.addColorStop(1, 'rgba(255,210,110,0.0)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, 128, 256);

    // 细微丁达尔光柱条纹
    ctx.globalCompositeOperation = 'destination-in';
    var hg = ctx.createLinearGradient(0, 0, 128, 0);
    for (var s = 0; s <= 8; s++) {
      hg.addColorStop(s / 8, s % 2 === 0 ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.45)');
    }
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, 128, 256);
    return new THREE.CanvasTexture(c);
  }

  /** 程序化高清贴图 5：5瓣发光立体星花纹理（点缀树冠，蓝树开蓝花、金树绽金花！） */
  function makeBlossomTexture() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.translate(64, 64);

    for (var i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i / 5) * Math.PI * 2);
      var pg = ctx.createRadialGradient(0, -24, 2, 0, -26, 26);
      pg.addColorStop(0, 'rgba(255,255,255,1)');
      pg.addColorStop(0.55, 'rgba(235,248,255,0.9)');
      pg.addColorStop(1, 'rgba(200,235,255,0.2)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(0, -28, 13, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    var core = ctx.createRadialGradient(0, 0, 0, 0, 0, 14);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.6, '#fff6cc');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    return new THREE.CanvasTexture(c);
  }

  /** 程序化高清贴图 6：手绘水彩级蓬松花叶团纹理（替代多边形球，打造《奥日》/《阿凡达》绝美云冠！） */
  function makePainterlyFoliageTex() {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // 底层柔和云雾光晕
    var bg = ctx.createRadialGradient(128, 128, 12, 128, 128, 118);
    bg.addColorStop(0, 'rgba(255,255,255,0.62)');
    bg.addColorStop(0.55, 'rgba(215,244,255,0.34)');
    bg.addColorStop(1, 'rgba(180,225,255,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(128, 128, 118, 0, Math.PI * 2);
    ctx.fill();

    // 28 片手绘错落柔和花叶叠层，边缘轻盈通透！
    for (var i = 0; i < 28; i++) {
      var a = i * 2.39996;
      var r = 14 + Math.sqrt(i / 28) * 78;
      var lx = 128 + Math.cos(a) * r;
      var ly = 128 + Math.sin(a) * r * 0.84;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(a + 0.5);
      var lg = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
      lg.addColorStop(0, 'rgba(255,255,255,0.92)');
      lg.addColorStop(0.6, 'rgba(220,248,255,0.68)');
      lg.addColorStop(1, 'rgba(190,235,255,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22 + (i % 4) * 4, 12 + (i % 3) * 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    return new THREE.CanvasTexture(c);
  }

  /** 程序化高清贴图 7：宫崎骏动画质感手绘棉花糖体积云朵贴图（彻底告别塑料灰球！） */
  function makeSoftCloudTex() {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // 上部银白受光、下部靛蓝柔和阴影的蓬松云团
    var puffs = [
      [128, 126, 78, 'rgba(218,232,250,0.82)', 'rgba(92,118,158,0.0)'],
      [82, 142, 62, 'rgba(195,215,242,0.76)', 'rgba(72,96,136,0.0)'],
      [174, 140, 64, 'rgba(202,222,246,0.76)', 'rgba(76,102,142,0.0)'],
      [112, 98, 56, 'rgba(238,246,255,0.85)', 'rgba(120,148,186,0.0)'],
      [152, 102, 54, 'rgba(232,242,255,0.82)', 'rgba(115,142,182,0.0)'],
      [128, 158, 68, 'rgba(118,144,185,0.68)', 'rgba(58,80,120,0.0)']
    ];
    for (var i = 0; i < puffs.length; i++) {
      var p = puffs[i];
      var g = ctx.createRadialGradient(p[0], p[1] - 10, 8, p[0], p[1], p[2]);
      g.addColorStop(0, p[3]);
      g.addColorStop(0.55, 'rgba(148,174,212,0.42)');
      g.addColorStop(1, p[4]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p[0], p[1], p[2], 0, Math.PI * 2);
      ctx.fill();
    }
    return new THREE.CanvasTexture(c);
  }

  /** 程序化高清贴图 8：电影光学羽化太阳星芒贴图（彻底告别海胆刺猬锥体！） */
  function makeSolarFlareTex() {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    ctx.translate(128, 128);

    // 宽广柔和暖金大气日冕
    var halo = ctx.createRadialGradient(0, 0, 6, 0, 0, 124);
    halo.addColorStop(0, 'rgba(255,255,245,1)');
    halo.addColorStop(0.18, 'rgba(255,238,175,0.92)');
    halo.addColorStop(0.45, 'rgba(255,196,88,0.38)');
    halo.addColorStop(0.78, 'rgba(255,160,55,0.08)');
    halo.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 124, 0, Math.PI * 2);
    ctx.fill();

    // 12 道极度羽化的电影星芒射线
    for (var i = 0; i < 12; i++) {
      ctx.save();
      ctx.rotate((i / 12) * Math.PI * 2);
      var len = i % 2 === 0 ? 118 : 82;
      var rg = ctx.createLinearGradient(0, 0, 0, -len);
      rg.addColorStop(0, 'rgba(255,252,230,0.85)');
      rg.addColorStop(0.45, 'rgba(255,222,135,0.28)');
      rg.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(0, -len);
      ctx.lineTo(4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    return new THREE.CanvasTexture(c);
  }

  /** 创建微微拱起的 3D 立体弯曲叶片几何体（比平片更有立体受光层次！） */
  function makeCurvedLeafGeo() {
    var geo = new THREE.PlaneGeometry(0.14, 0.17, 2, 3);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      // 沿叶脉方向自然向上拱起 + 两侧微卷
      var z = -Math.pow(y / 0.085, 2) * 0.022 + Math.abs(x) * 0.14;
      pos.setZ(i, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /** 沿自然弯曲的 3D 曲线构建渐细有机树干/树枝（局部原点严格位于起点 p0，缩放生长时永不脱离父枝！） */
  function makeOrganicBranchGeo(p0, p1, rBottom, rTop, bendAmp, seed) {
    var localEnd = new THREE.Vector3().subVectors(p1, p0);
    var len = localEnd.length();
    var mid = localEnd.clone().multiplyScalar(0.5);
    mid.x += Math.sin(seed * 2.3) * len * bendAmp;
    mid.z += Math.cos(seed * 1.9) * len * bendAmp;

    var curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), mid, localEnd]);
    var radialSegs = 10;
    var tubularSegs = 8;
    var geo = new THREE.TubeGeometry(curve, tubularSegs, 1.0, radialSegs, false);

    // 沿曲线长度 t 优雅渐细半径，底部微微外扩形成自然雕塑树墩感！
    var pos = geo.attributes.position;
    var v = new THREE.Vector3();
    for (var i = 0; i <= tubularSegs; i++) {
      var t = i / tubularSegs;
      var center = curve.getPointAt(t);
      var flare = t < 0.2 ? (1 + Math.pow(1 - t / 0.2, 2) * 0.28) : 1.0;
      var rad = (rBottom + (rTop - rBottom) * t) * flare;
      for (var j = 0; j <= radialSegs; j++) {
        var idx = i * (radialSegs + 1) + j;
        v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(rad).add(center);
        pos.setXYZ(idx, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  /** 创建风格化蓬松 3D 树冠叶团几何体（柔和有机起伏球冠，打造《奥日》/《光遇》圣树饱满剪影！） */
  function makeFoliageClusterGeo() {
    var geo = new THREE.IcosahedronGeometry(1.0, 2);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var n = 1.0 + 0.14 * Math.sin(x * 4.2 + y * 3.1) * Math.cos(z * 3.8);
      // 微微压扁成优雅伞冠云朵造型
      pos.setXYZ(i, x * n * 1.18, y * n * 0.72, z * n * 1.18);
    }
    geo.computeVertexNormals();
    return geo;
  }

  AFRAME.registerComponent('ar-life-tree', {
    init: function () {
      this.root = this.el.object3D;
      this.time = 0;

      // 生态与成长核心状态
      this.balance = 0.0;
      this.displayBalance = 0.0;
      this.growth = 0.0;
      this.displayGrowth = 0.0;
      this.balancedStreak = 0;
      this.goldBlend = 0.0;
      this.goldenTriggered = false;
      this.composingPhase = false;
      this.symphProgress = 0;
      this.currentMovName = '';
      this.activeFruitIdx = 0;

      // 共享程序化高清贴图
      this.barkTex = makeBarkTextures();
      this.leafTex = makeLeafTexture();
      this.blossomTex = makeBlossomTexture();
      this.foliageTex = makePainterlyFoliageTex();
      this.cloudTex = makeSoftCloudTex();
      this.solarTex = makeSolarFlareTex();
      this.glowTex = makeGlowTex();
      this.beamTex = makeSunbeamTex();

      // 天气 3D 目标位置
      this.cloudPos = new THREE.Vector3(-0.68, 1.92, 0.14);
      this.cloudTarget = this.cloudPos.clone();
      this.rainBurst = 0;

      this.sunPos = new THREE.Vector3(0.72, 1.98, 0.18);
      this.sunTarget = this.sunPos.clone();
      this.sunBurst = 0;

      this.tmpVec = new THREE.Vector3();
      this.tmpVec2 = new THREE.Vector3();
      this.tmpQuat = new THREE.Quaternion();
      this.tmpMat = new THREE.Matrix4();
      this.tmpScale = new THREE.Vector3();
      this.tmpEuler = new THREE.Euler();
      this.tmpCol = new THREE.Color();
      this.tmpCol2 = new THREE.Color();
      this.tmpEm = new THREE.Color();

      this._buildLighting();
      this._buildStarPoolAndSprout();
      this._build3DTree();
      this._build3DFireflies();
      this._build3DCloudAndRain();
      this._build3DSunAndBeam();
      this._initAudioAndNetwork();
      this._bindControls();
    },

    /** 电影级三点动态布光：天光半球光 + 轮廓背光 Rim Light + 太阳动态点光 + 树心柔光 */
    _buildLighting: function () {
      this.hemiLight = new THREE.HemisphereLight(0xaee6ff, 0x162447, 0.95);
      this.root.add(this.hemiLight);

      // 轮廓背光：从斜后上方勾勒出树干与树叶的晶莹高光边缘
      this.rimLight = new THREE.DirectionalLight(0x88e8ff, 0.85);
      this.rimLight.position.set(-1.4, 2.2, -1.6);
      this.root.add(this.rimLight);

      // 太阳真实动态点光源：随太阳飞到哪就从哪照亮 3D 树干与木纹凹凸！
      this.sunLight = new THREE.PointLight(0xffe49e, 1.8, 9.0, 1.4);
      this.sunLight.position.copy(this.sunPos);
      this.root.add(this.sunLight);

      // 树冠内部柔和生命核光
      this.treeCoreLight = new THREE.PointLight(0x3bf0ff, 1.3, 4.8, 1.6);
      this.treeCoreLight.position.set(0, 1.05, 0.15);
      this.root.add(this.treeCoreLight);
    },

    /** 精雕 3D 悬浮星光岛屿台座 + 发光苔藓土丘 + 12 块环绕微光浮石 + 嫩芽小草 */
    _buildStarPoolAndSprout: function () {
      // 1. 悬浮星光土丘台座（树不再插在空空气里！）
      var moundGeo = new THREE.CylinderGeometry(0.52, 0.72, 0.14, 24);
      moundGeo.translate(0, -0.05, 0);
      this.moundMat = new THREE.MeshStandardMaterial({
        color: 0x16263f, emissive: 0x0d365c, emissiveIntensity: 0.45,
        bumpMap: this.barkTex.bump, bumpScale: 0.02, roughness: 0.72, metalness: 0.15
      });
      this.root.add(new THREE.Mesh(moundGeo, this.moundMat));

      // 岛屿倒锥晶石底托
      var baseConeGeo = new THREE.ConeGeometry(0.72, 0.36, 12);
      baseConeGeo.rotateX(Math.PI);
      baseConeGeo.translate(0, -0.30, 0);
      this.root.add(new THREE.Mesh(baseConeGeo, new THREE.MeshStandardMaterial({
        color: 0x0d172a, emissive: 0x082240, emissiveIntensity: 0.35, roughness: 0.55, metalness: 0.35
      })));

      // 12 块环绕台座缓缓悬浮旋转的 3D 微光浮石
      this.floatStones = [];
      var stoneGeo = new THREE.DodecahedronGeometry(0.052, 0);
      this.stoneMat = new THREE.MeshStandardMaterial({
        color: 0x3b6088, emissive: 0x1a75b8, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.45
      });
      for (var st = 0; st < 12; st++) {
        var sa = (st / 12) * Math.PI * 2;
        var sr = 0.76 + (st % 3) * 0.12;
        var sm = new THREE.Mesh(stoneGeo, this.stoneMat);
        sm.position.set(Math.cos(sa) * sr, -0.04 + (st % 2) * 0.08, Math.sin(sa) * sr);
        sm.scale.set(1.0, 0.65 + (st % 3) * 0.2, 0.85);
        this.root.add(sm);
        this.floatStones.push({ mesh: sm, ang: sa, rad: sr, baseY: sm.position.y, ph: st * 0.7 });
      }

      // 2. 双层星池水面光晕与旋转法阵环
      var poolGeo = new THREE.PlaneGeometry(2.3, 2.3);
      this.poolMat = new THREE.MeshBasicMaterial({
        map: this.glowTex, color: 0x3bf0ff, transparent: true, opacity: 0.44,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var pool = new THREE.Mesh(poolGeo, this.poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.y = 0.022;
      this.root.add(pool);

      var ringGeo = new THREE.RingGeometry(0.66, 0.695, 48);
      this.poolRingMat = new THREE.MeshBasicMaterial({
        color: 0x7ef9ff, transparent: true, opacity: 0.60,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      this.poolRing = new THREE.Mesh(ringGeo, this.poolRingMat);
      this.poolRing.rotation.x = -Math.PI / 2;
      this.poolRing.position.y = 0.026;
      this.root.add(this.poolRing);

      var outerRingGeo = new THREE.RingGeometry(0.92, 0.94, 64);
      this.outerRing = new THREE.Mesh(outerRingGeo, new THREE.MeshBasicMaterial({
        color: 0x52c8ff, transparent: true, opacity: 0.32,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      }));
      this.outerRing.rotation.x = -Math.PI / 2;
      this.outerRing.position.y = 0.024;
      this.root.add(this.outerRing);

      // 精致 3D 晶莹嫩芽小草（采用弯曲叶片贴图，柔美生动）
      this.sproutGroup = new THREE.Group();
      this.sproutStemMat = new THREE.MeshStandardMaterial({
        color: 0x4ef7c8, emissive: 0x16a388, emissiveIntensity: 0.55,
        roughness: 0.35, metalness: 0.1
      });
      var stemGeo = makeOrganicBranchGeo(
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.26, 0), 0.022, 0.011, 0.14, 1.1
      );
      this.sproutGroup.add(new THREE.Mesh(stemGeo, this.sproutStemMat));

      var curvedLeaf = makeCurvedLeafGeo();
      this.sproutLeafMat = new THREE.MeshStandardMaterial({
        map: this.leafTex, color: 0x67f5d4, emissive: 0x18b89a, emissiveIntensity: 0.65,
        transparent: true, alphaTest: 0.2, roughness: 0.28, side: THREE.DoubleSide
      });
      var l1 = new THREE.Mesh(curvedLeaf, this.sproutLeafMat);
      l1.position.set(-0.08, 0.25, 0);
      l1.rotation.set(0.35, 0, 0.95);
      l1.scale.setScalar(1.35);
      var l2 = new THREE.Mesh(curvedLeaf, this.sproutLeafMat);
      l2.position.set(0.08, 0.25, 0);
      l2.rotation.set(0.35, 0, -0.95);
      l2.scale.setScalar(1.35);
      this.sproutGroup.add(l1);
      this.sproutGroup.add(l2);

      for (var i = 0; i < 6; i++) {
        var ang = (i / 6) * Math.PI * 2;
        var bGeo = makeOrganicBranchGeo(
          new THREE.Vector3(Math.cos(ang) * 0.06, 0, Math.sin(ang) * 0.06),
          new THREE.Vector3(Math.cos(ang) * 0.16, 0.14 + (i % 2) * 0.05, Math.sin(ang) * 0.16),
          0.012, 0.002, 0.12, i + 2
        );
        this.sproutGroup.add(new THREE.Mesh(bGeo, this.sproutStemMat));
      }
      this.root.add(this.sproutGroup);
    },

    /** 精致有机弯曲 3D 生命之树（凹凸木纹流光材质 + 420片带叶脉3D弯叶 + 12层体积光雾 + 24条垂落柳丝） */
    _build3DTree: function () {
      this.treeGroup = new THREE.Group();
      this.root.add(this.treeGroup);

      // 高定树干材质：凹凸木纹 + 发光生命树液脉络
      this.trunkMat = new THREE.MeshStandardMaterial({
        color: COL_BLUE_HEALTH_TRUNK.clone(),
        emissive: COL_EMISSIVE_BLUE.clone(),
        emissiveMap: this.barkTex.emissive,
        emissiveIntensity: 0.85,
        bumpMap: this.barkTex.bump,
        bumpScale: 0.032,
        roughness: 0.44,
        metalness: 0.18
      });

      this.branchItems = [];
      var tips = [];

      // 1. 7 条有机弯曲盘绕树根（严格以 p0 为局部原点，永不脱节！）
      for (var r = 0; r < 7; r++) {
        var rAng = (r / 7) * Math.PI * 2 + 0.18;
        var p0 = new THREE.Vector3(Math.cos(rAng) * 0.03, 0.14, Math.sin(rAng) * 0.03);
        var p1 = new THREE.Vector3(Math.cos(rAng) * 0.46, 0.01, Math.sin(rAng) * 0.46);
        var rGeo = makeOrganicBranchGeo(p0, p1, 0.056, 0.012, 0.18, r + 3.1);
        var rMesh = new THREE.Mesh(rGeo, this.trunkMat);
        rMesh.position.copy(p0);
        this.treeGroup.add(rMesh);
        this.branchItems.push({ mesh: rMesh, depth: 0.15 });
      }

      // 2. 递归构建 4 级有机弯曲 3D 分形枝干（每根枝干以自身起点 p0 为原点，无缝生长绝不断裂！）
      var self = this;
      function growCurveBranch(p0, dir, len, rStart, depth, maxDepth, seed) {
        var p1 = p0.clone().addScaledVector(dir, len);
        var rEnd = rStart * (depth === 0 ? 0.62 : 0.56);
        var geo = makeOrganicBranchGeo(p0, p1, rStart, rEnd, depth === 0 ? 0.06 : 0.13, seed);
        var mesh = new THREE.Mesh(geo, self.trunkMat);
        mesh.position.copy(p0);
        self.treeGroup.add(mesh);
        self.branchItems.push({ mesh: mesh, depth: depth });

        if (depth >= maxDepth - 1) tips.push(p1.clone());
        if (depth >= maxDepth) return;

        var childCount = depth === 0 ? 5 : (depth === 1 ? 3 : 2);
        for (var c = 0; c < childCount; c++) {
          var az = (c / childCount) * Math.PI * 2 + seed * 1.45 + depth * 0.85;
          var spread = 0.44 + depth * 0.09;
          var nDir = dir.clone();
          nDir.x += Math.cos(az) * spread;
          nDir.z += Math.sin(az) * spread;
          nDir.y = Math.max(0.28, nDir.y * 0.85);
          nDir.normalize();
          growCurveBranch(p1, nDir, len * 0.68, rEnd * 0.96, depth + 1, maxDepth, seed * 2.13 + c + 1.3);
        }
      }

      growCurveBranch(new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(0, 1, 0), 0.56, 0.098, 0, 3, 2.3);

      // 2.2 42 层手绘蓬松水彩花叶云冠（彻底废弃多边形土豆球，呈现《奥日》/《阿凡达》级如云似雾绝美圣树！）
      this.canopyClusterMat = new THREE.SpriteMaterial({
        map: this.foliageTex,
        color: COL_BLUE_HEALTH_LEAF.clone(),
        transparent: true,
        opacity: 0.78,
        depthWrite: false
      });
      this.canopyClusters = [];
      for (var cl = 0; cl < 42; cl++) {
        var ctp = tips[cl % tips.length] || new THREE.Vector3(0, 1.25, 0);
        var cAng = (cl / 42) * Math.PI * 2;
        var cm = new THREE.Sprite(this.canopyClusterMat);
        var isCrownTop = cl < 8;
        var cx = isCrownTop ? (Math.cos(cAng) * 0.24) : (ctp.x + Math.cos(cAng) * 0.16);
        var cy = isCrownTop ? (1.36 + (cl % 3) * 0.09) : (ctp.y + 0.04 + (cl % 3) * 0.07);
        var cz = isCrownTop ? (Math.sin(cAng) * 0.24) : (ctp.z + Math.sin(cAng) * 0.16);
        cm.position.set(cx, cy, cz);
        var baseR = isCrownTop ? 0.68 : (0.44 + (cl % 4) * 0.09);
        cm.visible = false;
        this.treeGroup.add(cm);
        this.canopyClusters.push({
          mesh: cm,
          basePos: cm.position.clone(),
          baseR: baseR,
          revealAt: 0.20 + (cl / 42) * 0.65,
          ph: cl * 0.55
        });
      }

      // 2.5 缠绕主干盘旋而上的 3D 发光能量光藤 (Helix Vine)
      var vinePts = [];
      for (var vp = 0; vp <= 28; vp++) {
        var vt = vp / 28;
        var va = vt * Math.PI * 4.5;
        var vr = (0.11 - vt * 0.04) + Math.sin(vt * Math.PI) * 0.03;
        vinePts.push(new THREE.Vector3(Math.cos(va) * vr, 0.04 + vt * 0.78, Math.sin(va) * vr));
      }
      var vineGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vinePts), 32, 0.009, 6, false);
      this.vineMat = new THREE.MeshBasicMaterial({
        color: 0x7ef9ff, transparent: true, opacity: 0.78,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.energyVine = new THREE.Mesh(vineGeo, this.vineMat);
      this.treeGroup.add(this.energyVine);

      // 3. 树冠内部 12 层柔和体积光雾 Sprite（赋予电影级阿凡达灵魂之树通透氛围）
      this.canopySprites = [];
      this.canopyGlowMat = new THREE.SpriteMaterial({
        map: this.glowTex, color: 0x3bf0ff, transparent: true, opacity: 0.24,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      for (var cs = 0; cs < 12; cs++) {
        var sp = new THREE.Sprite(this.canopyGlowMat);
        var ca = (cs / 12) * Math.PI * 2;
        var cr = cs < 4 ? 0.20 : 0.52;
        sp.position.set(Math.cos(ca) * cr, 1.12 + (cs % 3) * 0.16, Math.sin(ca) * cr);
        sp.scale.setScalar(0.68 + (cs % 3) * 0.18);
        this.treeGroup.add(sp);
        this.canopySprites.push(sp);
      }

      // 4. 420 片精细带叶脉的 3D 弯曲立体树叶（单次 InstancedMesh Draw Call！）
      var leafCount = 420;
      var leafGeo = makeCurvedLeafGeo();
      this.leafMat = new THREE.MeshStandardMaterial({
        map: this.leafTex,
        color: COL_BLUE_HEALTH_LEAF.clone(),
        emissive: COL_EMISSIVE_BLUE.clone(),
        emissiveIntensity: 0.62,
        transparent: true,
        alphaTest: 0.22,
        roughness: 0.28,
        metalness: 0.12,
        side: THREE.DoubleSide
      });
      this.leafInstanced = new THREE.InstancedMesh(leafGeo, this.leafMat, leafCount);
      this.leafInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.treeGroup.add(this.leafInstanced);

      this.leafData = [];
      for (var li = 0; li < leafCount; li++) {
        var tp = tips[li % tips.length] || new THREE.Vector3(0, 1.25, 0);
        var phi = Math.acos(1 - 2 * ((li * 0.618033) % 1));
        var theta = li * 2.39996;
        var rad = 0.06 + Math.sqrt((li % 17) / 17) * 0.38;
        var pos = new THREE.Vector3(
          tp.x + Math.sin(phi) * Math.cos(theta) * rad,
          tp.y + Math.cos(phi) * rad * 0.72,
          tp.z + Math.sin(phi) * Math.sin(theta) * rad
        );
        this.leafData.push({
          basePos: pos,
          rotX: 0.3 + (li % 7) * 0.32,
          rotY: theta % (Math.PI * 2),
          rotZ: (li % 5) * 0.45 - 0.9,
          scale: 0.68 + (li % 6) * 0.16,
          revealAt: 0.16 + (li / leafCount) * 0.74,
          phase: li * 0.31
        });
      }

      // 4.5 80 朵 5 瓣发光立体星花（单次 InstancedMesh，蓝树开蓝花、金树绽满树金花！）
      var blossomCount = 80;
      var blossomGeo = new THREE.PlaneGeometry(0.11, 0.11);
      this.blossomMat = new THREE.MeshBasicMaterial({
        map: this.blossomTex, color: 0x9ef6ff, transparent: true, opacity: 0.92,
        alphaTest: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      this.blossomInstanced = new THREE.InstancedMesh(blossomGeo, this.blossomMat, blossomCount);
      this.blossomInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.treeGroup.add(this.blossomInstanced);

      this.blossomData = [];
      for (var bi2 = 0; bi2 < blossomCount; bi2++) {
        var btp = tips[(bi2 * 3) % tips.length] || new THREE.Vector3(0, 1.25, 0);
        var bphi = Math.acos(1 - 2 * ((bi2 * 0.7548) % 1));
        var bth = bi2 * 2.39996;
        var brad = 0.12 + ((bi2 % 9) / 9) * 0.34;
        this.blossomData.push({
          basePos: new THREE.Vector3(
            btp.x + Math.sin(bphi) * Math.cos(bth) * brad,
            btp.y + Math.cos(bphi) * brad * 0.68,
            btp.z + Math.sin(bphi) * Math.sin(bth) * brad
          ),
          revealAt: 0.42 + (bi2 / blossomCount) * 0.52,
          scale: 0.7 + (bi2 % 4) * 0.22,
          ph: bi2 * 0.51
        });
      }

      // 5. 24 条带渐变光点的 3D 垂落时光柳丝
      this.willowMat = new THREE.MeshBasicMaterial({
        map: this.beamTex, color: 0x67f5ff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var willowGeo = new THREE.PlaneGeometry(0.016, 0.52);
      willowGeo.translate(0, -0.26, 0);
      this.willows = [];
      for (var w = 0; w < 24; w++) {
        var wa = (w / 24) * Math.PI * 2;
        var wr = 0.44 + (w % 4) * 0.12;
        var wm = new THREE.Mesh(willowGeo, this.willowMat);
        wm.position.set(Math.cos(wa) * wr, 1.22 + (w % 3) * 0.14, Math.sin(wa) * wr);
        wm.rotation.y = wa;
        this.treeGroup.add(wm);
        this.willows.push({ mesh: wm, ph: w * 0.55 });
      }

      // 6. 16 颗环绕树冠的精致 3D 悬浮星音晶果（内晶 + 外光环）
      this.fruits = [];
      var fruitGeo = new THREE.OctahedronGeometry(0.048, 0);
      for (var f = 0; f < 16; f++) {
        var fa = (f / 16) * Math.PI * 2;
        var fr = 0.60 + (f % 2) * 0.16;
        var fg = new THREE.Group();
        var fm = new THREE.MeshBasicMaterial({
          color: 0x3bf0ff, transparent: true, opacity: 0.9,
          blending: THREE.AdditiveBlending
        });
        fg.add(new THREE.Mesh(fruitGeo, fm));
        var halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0.55,
          blending: THREE.AdditiveBlending, depthWrite: false
        }));
        halo.scale.setScalar(0.24);
        fg.add(halo);
        fg.position.set(Math.cos(fa) * fr, 1.12 + Math.sin(f * 1.5) * 0.24, Math.sin(fa) * fr);
        fg.visible = false;
        this.treeGroup.add(fg);
        this.fruits.push({ mesh: fg, mat: fm, basePos: fg.position.clone(), pulse: 0, planted: false });
      }
    },

    /** 60 颗环绕树冠缓缓上升的 3D 萤火星尘（InstancedMesh 单次 Draw Call） */
    _build3DFireflies: function () {
      var count = 60;
      var geo = new THREE.OctahedronGeometry(0.018, 0);
      this.fireflyMat = new THREE.MeshBasicMaterial({
        color: 0x7ef9ff, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.fireflyInstanced = new THREE.InstancedMesh(geo, this.fireflyMat, count);
      this.fireflyInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.fireflyInstanced);

      this.fireflyData = [];
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI * 2;
        var r = 0.25 + Math.random() * 0.85;
        this.fireflyData.push({
          pos: new THREE.Vector3(Math.cos(a) * r, 0.1 + Math.random() * 1.7, Math.sin(a) * r),
          vy: 0.12 + Math.random() * 0.22,
          ph: Math.random() * Math.PI * 2
        });
      }
    },

    /** 宫崎骏手绘质感 16 层柔和体积 3D 云团（彻底告别灰塑料球！）+ InstancedMesh 90 颗水晶雨滴 */
    _build3DCloudAndRain: function () {
      this.cloudGroup = new THREE.Group();
      this.cloudGroup.position.copy(this.cloudPos);
      this.root.add(this.cloudGroup);

      this.cloudMat = new THREE.SpriteMaterial({
        map: this.cloudTex, color: 0xbfd8f5, transparent: true, opacity: 0.88, depthWrite: false
      });
      var puffLayout = [
        [0, 0.05, 0, 0.72],
        [-0.24, -0.02, 0.06, 0.56],
        [0.25, -0.01, -0.04, 0.58],
        [-0.12, 0.12, -0.06, 0.52],
        [0.14, 0.11, 0.07, 0.50],
        [-0.36, -0.06, -0.03, 0.42],
        [0.37, -0.05, 0.04, 0.44],
        [0.02, -0.05, 0.16, 0.48],
        [-0.04, -0.05, -0.15, 0.46]
      ];
      for (var i = 0; i < puffLayout.length; i++) {
        var pl = puffLayout[i];
        var sp = new THREE.Sprite(this.cloudMat);
        sp.position.set(pl[0], pl[1], pl[2]);
        sp.scale.set(pl[3] * 1.15, pl[3] * 0.78, 1);
        this.cloudGroup.add(sp);
      }

      this.cloudFlashLight = new THREE.PointLight(0x88eeff, 0, 3.2, 2.0);
      this.cloudFlashLight.position.set(0, -0.06, 0);
      this.cloudGroup.add(this.cloudFlashLight);

      var cloudGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: 0x5ce1ff, transparent: true, opacity: 0.36,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      cloudGlow.position.y = -0.10;
      cloudGlow.scale.set(1.05, 0.36, 1);
      this.cloudGroup.add(cloudGlow);

      var rainCount = 90;
      var rainGeo = new THREE.ConeGeometry(0.024, 0.19, 6);
      rainGeo.rotateX(Math.PI);
      this.rainMat = new THREE.MeshBasicMaterial({
        color: 0x8ef9ff, transparent: true, opacity: 0.94,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.rainInstanced = new THREE.InstancedMesh(rainGeo, this.rainMat, rainCount);
      this.rainInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.rainInstanced);

      this.rainDrops = [];
      for (var k = 0; k < rainCount; k++) {
        this.rainDrops.push({ pos: new THREE.Vector3(0, -10, 0), vel: new THREE.Vector3(0, -2.4, 0), active: false, life: 0 });
      }
      this.rainCursor = 0;
    },

    /** 电影光学级神圣暖阳（珍珠光核 + 羽化星芒日冕 + 宽广暖金大气晕 + 丁达尔光束，彻底告别刺猬硬锥！） */
    _build3DSunAndBeam: function () {
      this.sunGroup = new THREE.Group();
      this.sunGroup.position.copy(this.sunPos);
      this.root.add(this.sunGroup);

      // 柔和珍珠暖白核心
      var sunCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 20, 16),
        new THREE.MeshBasicMaterial({ color: 0xfffef2 })
      );
      this.sunGroup.add(sunCore);

      // 旋转羽化电影星芒日冕（零硬边！）
      this.sunFlareMat = new THREE.SpriteMaterial({
        map: this.solarTex, color: 0xffe8a3, transparent: true, opacity: 0.96,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.sunFlare = new THREE.Sprite(this.sunFlareMat);
      this.sunFlare.scale.setScalar(1.05);
      this.sunGroup.add(this.sunFlare);

      // 外层宽广温柔暖金大气光晕
      this.sunCorona = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: 0xffb840, transparent: true, opacity: 0.65,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      this.sunCorona.scale.setScalar(1.55);
      this.sunGroup.add(this.sunCorona);

      // 羽化丁达尔 3D 太阳体积光束圆锥
      var beamGeo = new THREE.CylinderGeometry(0.10, 0.82, 1.0, 20, 1, true);
      beamGeo.translate(0, -0.5, 0);
      this.sunBeamMat = new THREE.MeshBasicMaterial({
        map: this.beamTex, color: 0xffe082, transparent: true, opacity: 0.28,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      this.sunBeam = new THREE.Mesh(beamGeo, this.sunBeamMat);
      this.root.add(this.sunBeam);
    },

    _spawnRainBurst: function (count, instantCurtain) {
      for (var i = 0; i < count; i++) {
        var d = this.rainDrops[this.rainCursor % this.rainDrops.length];
        this.rainCursor++;
        d.active = true;
        d.life = 0;
        // 按下雨水瞬间直接铺开整片多高度雨帘，0ms 肉眼立刻看见大雨倾泻！
        var dropOffsetY = instantCurtain ? (0.08 + Math.random() * 0.95) : (0.10 + Math.random() * 0.16);
        d.pos.set(
          this.cloudPos.x + (Math.random() - 0.5) * 0.56,
          Math.max(0.25, this.cloudPos.y - dropOffsetY),
          this.cloudPos.z + (Math.random() - 0.5) * 0.42
        );
        d.vel.set(
          (-this.cloudPos.x) * 0.28 + (Math.random() - 0.5) * 0.18,
          -2.45 - Math.random() * 0.9,
          (-this.cloudPos.z) * 0.28 + (Math.random() - 0.5) * 0.18
        );
      }
    },

    _initAudioAndNetwork: function () {
      var self = this;
      var params = new URLSearchParams(location.search);
      this.room = params.get('room') || '1219';
      this.isHost = params.get('host') === '1';
      if (this.isHost) {
        var hb = document.getElementById('host-bar');
        if (hb) hb.classList.add('show');
      }

      this.uid = localStorage.getItem('yyh_ar3d_uid') || ('u' + Math.random().toString(36).slice(2, 9));
      localStorage.setItem('yyh_ar3d_uid', this.uid);
      var num = parseInt(localStorage.getItem('yyh_ar3d_num') || String(Math.floor(Math.random() * 99) + 1), 10);
      localStorage.setItem('yyh_ar3d_num', String(num));
      this.myTag = '#' + String(num).padStart(2, '0');
      this.chordCursor = 0;
      this.lastRemoteSoundAt = 0;

      // 观众手机端彻底静音！所有声音统一由舞台大屏 (ar-host.html) 接现场大喇叭播出！
      this.audio = {
        getMode: function () { return self._remoteMode || 'gathering'; },
        start: function () {},
        plantNote: function () {},
        plantChord: function () {},
        startSymphony: function () { self._remoteMode = 'symphony'; },
        resetTree: function () { self._remoteMode = 'gathering'; },
        setMuted: function () {},
        isMuted: function () { return true; }
      };
      this._remoteMode = 'gathering';

      var netDot = document.getElementById('net-dot');
      var netText = document.getElementById('net-text');
      this.net = window.TREE_NET.createClient({
        room: this.room,
        role: this.isHost ? 'ar3dhost' : 'ar3d',
        onStatus: function (st) {
          if (netDot) netDot.classList.toggle('online', st === 'online');
          if (netText) netText.textContent = st === 'online' ? '全场已联动' : '连接中…';
        },
        onMessage: function (topic, data) {
          if (!data) return;
          if (topic === 'weather') {
            if (data.uid === self.uid) return;
            self._applyWeatherAction(data, false);
          } else if (topic === 'cmd') {
            if (data.action === 'symphony') self._triggerGoldenSymphony(data.seed || 1219);
            else if (data.action === 'reset') self._resetRound();
          } else if (topic === 'symph_prog') {
            self.symphProgress = data.progress || 0;
            if (data.movName) self.currentMovName = data.movName;
            if (typeof data.slot16 === 'number') {
              self.activeFruitIdx = data.slot16 % self.fruits.length;
              self.fruits[self.activeFruitIdx].pulse = 1.0;
            }
            if (data.done) {
              self._remoteMode = 'finale';
              var fin = document.getElementById('ar-finale');
              if (fin) fin.classList.add('show');
            }
            self._syncHud();
          }
        }
      });
      this.net.subscribe('weather');
      this.net.subscribe('cmd');
      this.net.subscribe('symph_prog');
      this.net.connect();
    },

    _applyWeatherAction: function (data, isLocal) {
      if (this.goldenTriggered || this.composingPhase || this.audio.getMode() === 'symphony') return;

      var now = performance.now();
      var allowSound = isLocal || (now - this.lastRemoteSoundAt >= 32);
      if (!isLocal && allowSound) this.lastRemoteSoundAt = now;

      if (!isLocal) {
        var nt = document.getElementById('net-text');
        if (nt) {
          nt.textContent = (data.tag || '队友') + (data.type === 'rain' ? ' 降下雨水' : ' 洒下阳光');
          clearTimeout(this._netBadgeTimer);
          this._netBadgeTimer = setTimeout(function () { nt.textContent = '全场已联动'; }, 1200);
        }
      }

      if (data.type === 'rain') {
        if (typeof data.tx === 'number') this.cloudTarget.set(data.tx, data.ty, data.tz);
        this.rainBurst = 1.85;
        this._spawnRainBurst(36, true);
        this.balance = Math.max(-1.0, this.balance - 0.14);

        var slotIdx = (typeof data.slotIdx === 'number') ? (data.slotIdx % 16) : Math.floor(Math.random() * 16);
        this.audio.plantNote(slotIdx, data.lane || 0, data.tag || '观众', '#3bf0ff', !allowSound);
        this.fruits[slotIdx].planted = true;
        this.fruits[slotIdx].pulse = 1.0;
        this.fruits[slotIdx].mesh.visible = true;
      } else {
        if (typeof data.tx === 'number') this.sunTarget.set(data.tx, data.ty, data.tz);
        this.sunBurst = 1.85;
        this.balance = Math.min(1.0, this.balance + 0.14);

        var barIdx = this.chordCursor++ % 4;
        this.audio.plantChord(barIdx, data.chordId || 0, data.tag || '观众', !allowSound);
      }

      if (Math.abs(this.balance) <= 0.22) {
        this.growth = Math.min(1.0, this.growth + 0.009);
      }
      this._syncHud();
    },

    _sendUserAction: function (type) {
      window.AR_TREE_SPACE.started = true;
      if (this.goldenTriggered || this.composingPhase || this.audio.getMode() === 'symphony') return;

      this.audio.start();
      if (navigator.vibrate) { try { navigator.vibrate(14); } catch (e) {} }

      var tx = (Math.random() - 0.5) * 1.80;
      var ty = 1.68 + Math.random() * 0.46;
      var tz = (Math.random() - 0.5) * 0.72;
      var payload = {
        type: type,
        uid: this.uid,
        tag: this.myTag,
        tx: Number(tx.toFixed(2)),
        ty: Number(ty.toFixed(2)),
        tz: Number(tz.toFixed(2)),
        lane: Math.floor(Math.random() * 5),
        chordId: Math.floor(Math.random() * 4),
        slotIdx: Math.floor(Math.random() * 16)
      };

      this._applyWeatherAction(payload, true);
      this.net.publish('weather', payload);
    },

    _triggerGoldenSymphony: function (syncSeed) {
      if (this.goldenTriggered) return;
      this.goldenTriggered = true;
      this.growth = 1.0;
      this.balance = 0;
      this.composingPhase = true;
      this._syncHud();

      var self = this;
      setTimeout(function () {
        self.composingPhase = false;
        self.audio.startSymphony(syncSeed);
        self._syncHud();
      }, 1500);
    },

    _resetRound: function () {
      var fin = document.getElementById('ar-finale');
      if (fin) fin.classList.remove('show');
      this.balance = 0;
      this.displayBalance = 0;
      this.growth = 0;
      this.displayGrowth = 0;
      this.balancedStreak = 0;
      this.goldBlend = 0;
      this.goldenTriggered = false;
      this.composingPhase = false;
      this.symphProgress = 0;
      this.currentMovName = '';
      for (var i = 0; i < this.fruits.length; i++) {
        this.fruits[i].planted = false;
        this.fruits[i].mesh.visible = false;
      }
      this.audio.resetTree();
      this._syncHud();
    },

    _bindControls: function () {
      var self = this;
      var btnStart = document.getElementById('start-ar-btn');
      if (btnStart) {
        btnStart.addEventListener('click', function () {
          self.audio.start();
          window.AR_TREE_SPACE.openCameraAndStart();
        });
      }
      var btnStartPrev = document.getElementById('start-preview-btn');
      if (btnStartPrev) {
        btnStartPrev.addEventListener('click', function () {
          self.audio.start();
          window.AR_TREE_SPACE.started = true;
          window.AR_TREE_SPACE._closeOverlay();
          window.AR_TREE_SPACE.setPreviewMode(true);
        });
      }
      var retPrev = document.getElementById('reticle-preview');
      if (retPrev) {
        retPrev.addEventListener('click', function () {
          self.audio.start();
          window.AR_TREE_SPACE.started = true;
          window.AR_TREE_SPACE.setPreviewMode(true);
        });
      }
      var btnPrev = document.getElementById('btn-preview');
      if (btnPrev) {
        btnPrev.addEventListener('click', function () {
          self.audio.start();
          window.AR_TREE_SPACE.started = true;
          window.AR_TREE_SPACE.setPreviewMode(!window.AR_TREE_SPACE.previewMode);
        });
      }
      var btnMute = document.getElementById('btn-mute');
      if (btnMute) {
        btnMute.addEventListener('click', function () {
          var next = !self.audio.isMuted();
          self.audio.setMuted(next);
          btnMute.classList.toggle('on', next);
          btnMute.textContent = next ? '已静音' : '声音';
        });
      }

      // 任意触碰屏幕立刻解锁移动端 Web Audio，确保即使只看屏幕不按按钮也能同步听到队友的声音！
      window.addEventListener('touchstart', function () { self.audio.start(); }, { passive: true, once: true });
      window.addEventListener('pointerdown', function () { self.audio.start(); }, { passive: true, once: true });

      function bindInstantBtn(el, type) {
        if (!el) return;
        var lastTap = 0;
        var fire = function (ev) {
          if (ev.cancelable) ev.preventDefault();
          ev.stopPropagation();
          var now = performance.now();
          if (now - lastTap < 70) return;
          lastTap = now;
          self._sendUserAction(type);
          el.classList.add('fired');
          setTimeout(function () { el.classList.remove('fired'); }, 150);
        };
        el.addEventListener('touchstart', fire, { passive: false });
        el.addEventListener('pointerdown', fire);
      }

      bindInstantBtn(document.getElementById('btn-rain'), 'rain');
      bindInstantBtn(document.getElementById('btn-sun'), 'sun');

      var btnCloseFin = document.getElementById('btn-finale-close');
      if (btnCloseFin) {
        btnCloseFin.addEventListener('click', function () {
          document.getElementById('ar-finale').classList.remove('show');
        });
      }

      var btnHostPlay = document.getElementById('btn-host-play');
      if (btnHostPlay) {
        btnHostPlay.addEventListener('click', function () {
          var seed = Math.floor(Date.now() % 1000000);
          self.net.publish('cmd', { action: 'symphony', seed: seed });
          self._triggerGoldenSymphony(seed);
        });
      }
      var btnHostReset = document.getElementById('btn-host-reset');
      if (btnHostReset) {
        btnHostReset.addEventListener('click', function () {
          self.net.publish('cmd', { action: 'reset' });
          self._resetRound();
        });
      }
    },

    _syncHud: function () {
      var phaseEl = document.getElementById('ar-phase');
      var fillEl = document.getElementById('ar-fill');
      var balDot = document.getElementById('balance-dot');
      var bottomEl = document.getElementById('ar-bottom');

      var mode = this.audio.getMode();
      var hideDock = this.goldenTriggered || this.composingPhase || mode === 'symphony' || mode === 'finale';
      if (bottomEl) bottomEl.classList.toggle('playing-hide', hideDock);

      if (balDot) {
        balDot.style.left = (50 + this.displayBalance * 46).toFixed(1) + '%';
      }

      if (!phaseEl || !fillEl) return;
      if (this.composingPhase) {
        phaseEl.textContent = '生命之树化为璀璨金色 · 全场即将同步合奏…';
        phaseEl.className = 'ar-phase gold';
        fillEl.style.width = '100%';
      } else if (mode === 'symphony') {
        phaseEl.textContent = this.currentMovName || '金色生命之树 · 全场手机同步合奏中';
        phaseEl.className = 'ar-phase gold';
        fillEl.style.width = Math.round(this.symphProgress * 100) + '%';
      } else if (mode === 'finale') {
        phaseEl.textContent = '金色生命之歌已诞生';
        phaseEl.className = 'ar-phase gold';
        fillEl.style.width = '100%';
      } else {
        if (this.balance < -0.22) {
          phaseEl.textContent = '雨水太多，树发白变蔫了 · 快补点阳光！';
          phaseEl.className = 'ar-phase wilt';
        } else if (this.balance > 0.22) {
          phaseEl.textContent = '阳光太烈，树晒黑变小了 · 快降点雨水！';
          phaseEl.className = 'ar-phase burn';
        } else {
          phaseEl.textContent = '水光均衡！蓝色生命之树正在加速长大…';
          phaseEl.className = 'ar-phase blue';
        }
        fillEl.style.width = Math.min(100, Math.round(this.displayGrowth * 100)) + '%';
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;

      window.AR_TREE_SPACE.updatePoseFilter(dt);

      // 1. 提高门槛的「真协作水光平衡竞争与生长」逻辑（拒绝挂机自动长满！）
      this.displayBalance += (this.balance - this.displayBalance) * Math.min(1, dt * 5.0);

      if (!this.goldenTriggered && window.AR_TREE_SPACE.started) {
        var isActivelyNurtured = (this.rainBurst > 0.1 || this.sunBurst > 0.1);
        if (Math.abs(this.balance) <= 0.22) {
          // 只有全场正在持续交互浇灌，且保持在精准黄金蓝色区间 [-0.22, +0.22]，树才加速长大！
          if (isActivelyNurtured) {
            this.balancedStreak = Math.min(10, this.balancedStreak + dt);
            var speed = 0.011 + this.balancedStreak * 0.0018;
            this.growth = Math.min(1.0, this.growth + speed * dt);
          } else {
            // 大家停手不按：停止白嫖成长，并缓慢回落加速倍率
            this.balancedStreak = Math.max(0, this.balancedStreak - dt * 1.5);
          }
        } else {
          // 失衡惩罚（水多发白发蔫 / 阳多晒黑）：连击清零，树明显萎缩变小！
          this.balancedStreak = 0;
          this.growth = Math.max(0.0, this.growth - 0.032 * dt);
        }

        if (this.growth >= 1.0 && !this.goldenTriggered) {
          var autoSeed = Math.floor(Date.now() / 10000);
          this.net.publish('cmd', { action: 'symphony', seed: autoSeed });
          this._triggerGoldenSymphony(autoSeed);
        }
      }

      this.displayGrowth += (this.growth - this.displayGrowth) * Math.min(1, dt * 1.8);
      var g = this.displayGrowth;

      if (this.goldenTriggered) this.goldBlend = Math.min(1.0, this.goldBlend + dt * 0.75);
      else this.goldBlend = Math.max(0.0, this.goldBlend - dt * 1.2);

      // 2. 生态光影材质过渡（白蔫 <-> 星海蓝 <-> 黑焦 <-> 璀璨金）
      var bVal = this.displayBalance;
      var trunkCol = this.tmpCol.copy(COL_BLUE_HEALTH_TRUNK);
      var leafCol = this.tmpCol2.copy(COL_BLUE_HEALTH_LEAF);
      var emCol = this.tmpEm.copy(COL_EMISSIVE_BLUE);
      var wiltDroop = 0;

      if (bVal < -0.25) {
        var wk = Math.min(1, (-bVal - 0.25) / 0.55);
        trunkCol.lerp(COL_WHITE_WILT_TRUNK, wk);
        leafCol.lerp(COL_WHITE_WILT_LEAF, wk);
        emCol.lerp(COL_EMISSIVE_WILT, wk);
        wiltDroop = wk * 0.32;
      } else if (bVal > 0.25) {
        var bk = Math.min(1, (bVal - 0.25) / 0.55);
        trunkCol.lerp(COL_BLACK_BURN_TRUNK, bk);
        leafCol.lerp(COL_BLACK_BURN_LEAF, bk);
        emCol.lerp(COL_EMISSIVE_BURN, bk);
        wiltDroop = bk * 0.18;
      }

      if (this.goldBlend > 0.001) {
        trunkCol.lerp(COL_GOLD_BLOOM_TRUNK, this.goldBlend);
        leafCol.lerp(COL_GOLD_BLOOM_LEAF, this.goldBlend);
        emCol.lerp(COL_EMISSIVE_GOLD, this.goldBlend);
        wiltDroop *= (1 - this.goldBlend);
      }

      this.trunkMat.color.copy(trunkCol);
      this.trunkMat.emissive.copy(emCol);
      this.trunkMat.emissiveIntensity = 0.72 + Math.sin(this.time * 2.4) * 0.16 + this.goldBlend * 0.45;
      this.barkTex.emissive.offset.y = -this.time * 0.16; // 树干生命能量脉络持续向上流动！

      this.leafMat.color.copy(leafCol);
      this.leafMat.emissive.copy(emCol);
      this.canopyClusterMat.color.copy(leafCol);
      this.sproutStemMat.color.copy(leafCol);
      this.sproutLeafMat.color.copy(leafCol);
      this.poolMat.color.copy(leafCol);
      this.poolRingMat.color.copy(leafCol);
      this.vineMat.color.copy(this.goldBlend > 0.3 ? COL_GOLD_BLOOM_LEAF : leafCol);
      this.blossomMat.color.copy(this.goldBlend > 0.3 ? COL_GOLD_BLOOM_LEAF : leafCol);
      this.stoneMat.emissive.copy(emCol);
      this.canopyGlowMat.color.copy(leafCol);
      this.canopyGlowMat.opacity = Math.max(0, (g - 0.28) / 0.72) * (0.24 + this.goldBlend * 0.18);
      this.fireflyMat.color.copy(this.goldBlend > 0.3 ? COL_GOLD_BLOOM_LEAF : leafCol);

      this.treeCoreLight.color.copy(leafCol);
      this.treeCoreLight.intensity = 1.0 + g * 1.4 + this.goldBlend * 1.0;
      this.rimLight.color.copy(leafCol);

      // 3. 星池台座、浮石、嫩芽小草、能量光藤与有机弯曲枝干
      this.poolRing.rotation.z = this.time * 0.35;
      this.outerRing.rotation.z = -this.time * 0.22;
      for (var st = 0; st < this.floatStones.length; st++) {
        var fsObj = this.floatStones[st];
        var fa = fsObj.ang + this.time * 0.18;
        fsObj.mesh.position.set(Math.cos(fa) * fsObj.rad, fsObj.baseY + Math.sin(this.time * 1.8 + fsObj.ph) * 0.04, Math.sin(fa) * fsObj.rad);
        fsObj.mesh.rotation.y += dt * 0.8;
      }

      this.energyVine.visible = g > 0.18;
      this.energyVine.scale.setScalar(Math.min(1, Math.max(0.01, (g - 0.15) / 0.55)));
      this.energyVine.rotation.y = this.time * 0.25;

      var sproutS = g < 0.35 ? (0.95 + g * 1.15) : Math.max(0.45, 1.35 - (g - 0.35) * 1.15);
      this.sproutGroup.scale.setScalar(sproutS);
      this.sproutGroup.rotation.z = Math.sin(this.time * 2.2) * 0.06;

      var depthLevel = g * 4.5;
      for (var bi = 0; bi < this.branchItems.length; bi++) {
        var bItem = this.branchItems[bi];
        var prog = Math.max(0, Math.min(1, depthLevel - bItem.depth));
        if (prog <= 0.01) {
          bItem.mesh.visible = false;
        } else {
          bItem.mesh.visible = true;
          // 枝干以自身起点 p0 为局部原点精准生长，永不与父枝分离！
          bItem.mesh.scale.set(0.35 + prog * 0.65, prog, 0.35 + prog * 0.65);
        }
      }

      // 3.5 32 团蓬松伞状 3D 风格化叶冠（随成长丰满绽放，失衡发蔫时微垂）
      for (var cli = 0; cli < this.canopyClusters.length; cli++) {
        var clItem = this.canopyClusters[cli];
        var clProg = Math.max(0, Math.min(1, (g - clItem.revealAt) / 0.22));
        if (clProg <= 0.01) {
          clItem.mesh.visible = false;
        } else {
          clItem.mesh.visible = true;
          var cr = clItem.baseR * clProg * (1 + this.goldBlend * 0.16) * (0.96 + 0.04 * Math.sin(this.time * 1.8 + clItem.ph));
          clItem.mesh.scale.setScalar(cr);
          clItem.mesh.position.y = clItem.basePos.y - wiltDroop * 0.14 + Math.sin(this.time * 1.5 + clItem.ph) * 0.014;
        }
      }

      // 4. 420 片带叶脉 3D 弯曲立体树叶 InstancedMesh
      for (var li = 0; li < this.leafData.length; li++) {
        var ld = this.leafData[li];
        var lProg = Math.max(0, Math.min(1, (g - ld.revealAt) / 0.16));
        if (lProg <= 0.01) {
          this.tmpScale.set(0, 0, 0);
        } else {
          var s = ld.scale * lProg * (1 + this.goldBlend * 0.22);
          this.tmpScale.set(s, s, s);
        }
        var sway = Math.sin(this.time * 2.0 + ld.phase) * 0.024;
        this.tmpVec.set(
          ld.basePos.x + sway,
          ld.basePos.y - wiltDroop * 0.18 + Math.cos(this.time * 1.7 + ld.phase) * 0.014,
          ld.basePos.z + sway * 0.7
        );
        this.tmpEuler.set(ld.rotX + wiltDroop * 1.3, ld.rotY + sway * 2.5, ld.rotZ);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpMat.compose(this.tmpVec, this.tmpQuat, this.tmpScale);
        this.leafInstanced.setMatrixAt(li, this.tmpMat);
      }
      this.leafInstanced.instanceMatrix.needsUpdate = true;

      // 4.5 80 朵 5 瓣立体发光星花绽放
      for (var bl = 0; bl < this.blossomData.length; bl++) {
        var bd = this.blossomData[bl];
        var bProg = Math.max(0, Math.min(1, (g - bd.revealAt) / 0.18));
        if (bProg <= 0.01) {
          this.tmpScale.set(0, 0, 0);
        } else {
          var bs = bd.scale * bProg * (1 + this.goldBlend * 0.35) * (0.88 + 0.12 * Math.sin(this.time * 3.0 + bd.ph));
          this.tmpScale.set(bs, bs, bs);
        }
        this.tmpVec.set(
          bd.basePos.x + Math.sin(this.time * 1.8 + bd.ph) * 0.02,
          bd.basePos.y - wiltDroop * 0.16,
          bd.basePos.z + Math.cos(this.time * 1.6 + bd.ph) * 0.02
        );
        this.tmpEuler.set(0, this.time * 0.8 + bd.ph, Math.sin(this.time * 2 + bd.ph) * 0.25);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpMat.compose(this.tmpVec, this.tmpQuat, this.tmpScale);
        this.blossomInstanced.setMatrixAt(bl, this.tmpMat);
      }
      this.blossomInstanced.instanceMatrix.needsUpdate = true;

      // 5. 60 颗上升 3D 萤火星尘
      for (var fi = 0; fi < this.fireflyData.length; fi++) {
        var ff = this.fireflyData[fi];
        ff.pos.y += ff.vy * dt;
        ff.pos.x += Math.sin(this.time * 1.4 + ff.ph) * 0.08 * dt;
        if (ff.pos.y > 1.85) ff.pos.y = 0.08;
        var fs = (0.35 + g * 0.75) * (0.65 + 0.35 * Math.sin(this.time * 3.0 + ff.ph));
        this.tmpScale.setScalar(fs);
        this.tmpMat.compose(ff.pos, this.tmpQuat.identity(), this.tmpScale);
        this.fireflyInstanced.setMatrixAt(fi, this.tmpMat);
      }
      this.fireflyInstanced.instanceMatrix.needsUpdate = true;

      // 6. 24 条垂落时光柳丝与 16 颗星音晶果
      var wVis = Math.max(0, Math.min(1, (g - 0.52) / 0.36));
      this.willowMat.opacity = wVis * (0.52 + this.goldBlend * 0.36);
      this.willowMat.color.copy(this.goldBlend > 0.3 ? COL_GOLD_BLOOM_LEAF : leafCol);
      for (var wi = 0; wi < this.willows.length; wi++) {
        this.willows[wi].mesh.visible = wVis > 0.02;
        this.willows[wi].mesh.scale.y = wVis;
        this.willows[wi].mesh.rotation.z = Math.sin(this.time * 1.8 + this.willows[wi].ph) * 0.09;
      }

      for (var frIdx = 0; frIdx < this.fruits.length; frIdx++) {
        var fr = this.fruits[frIdx];
        fr.pulse = Math.max(0, fr.pulse - dt * 2.2);
        if (fr.planted && g > 0.25) {
          fr.mesh.visible = true;
          fr.mesh.position.y = fr.basePos.y * (0.45 + g * 0.55) + Math.sin(this.time * 2.4 + frIdx) * 0.03;
          fr.mesh.rotation.y += dt * 1.6;
          fr.mesh.scale.setScalar(0.8 + fr.pulse * 0.9);
          fr.mat.color.copy(this.goldBlend > 0.3 ? COL_GOLD_BLOOM_LEAF : leafCol);
        } else {
          fr.mesh.visible = false;
        }
      }

      // 7. 3D 乌云疾速响应移位与倾泻 3D 水滴
      this.cloudPos.lerp(this.cloudTarget, Math.min(1, dt * 8.5));
      this.cloudGroup.position.copy(this.cloudPos);
      this.cloudGroup.position.y += Math.sin(this.time * 1.9) * 0.035;
      this.rainBurst = Math.max(0, this.rainBurst - dt);
      this.cloudMat.opacity = 0.80 + Math.min(1, this.rainBurst) * 0.18;
      this.cloudFlashLight.intensity = this.rainBurst > 0.5 && Math.random() < 0.25 ? 2.8 : Math.max(0, this.cloudFlashLight.intensity - dt * 12);
      if (this.rainBurst > 0.15 && Math.random() < 0.75) this._spawnRainBurst(5, false);

      for (var ri = 0; ri < this.rainDrops.length; ri++) {
        var rd = this.rainDrops[ri];
        if (!rd.active) {
          this.tmpScale.set(0, 0, 0);
          this.tmpMat.compose(this.tmpVec.set(0, -10, 0), this.tmpQuat.identity(), this.tmpScale);
          this.rainInstanced.setMatrixAt(ri, this.tmpMat);
          continue;
        }
        rd.life += dt;
        rd.pos.addScaledVector(rd.vel, dt);
        if (rd.pos.y <= 0.04 || rd.life > 1.2) {
          rd.active = false;
          this.tmpScale.set(0, 0, 0);
        } else {
          this.tmpScale.set(1, 1, 1);
        }
        this.tmpMat.compose(rd.pos, this.tmpQuat.identity(), this.tmpScale);
        this.rainInstanced.setMatrixAt(ri, this.tmpMat);
      }
      this.rainInstanced.instanceMatrix.needsUpdate = true;

      // 8. 电影光学级 3D 太阳移位、缓慢旋光日冕与丁达尔体积光锥
      this.sunPos.lerp(this.sunTarget, Math.min(1, dt * 8.5));
      this.sunGroup.position.copy(this.sunPos);
      this.sunGroup.position.y += Math.cos(this.time * 1.7) * 0.035;
      this.sunBurst = Math.max(0, this.sunBurst - dt);

      var sunBoost = Math.min(1, this.sunBurst);
      this.sunFlareMat.rotation = this.time * 0.28;
      this.sunFlare.scale.setScalar(1.05 + sunBoost * 0.35 + Math.sin(this.time * 2.6) * 0.05);
      this.sunCorona.scale.setScalar(1.55 + sunBoost * 0.50 + Math.sin(this.time * 3.2) * 0.08);
      this.sunLight.position.copy(this.sunGroup.position);
      this.sunLight.intensity = 1.6 + sunBoost * 2.8 + Math.max(0, this.displayBalance) * 1.5;

      var treeTargetY = 0.25 + g * 0.90;
      this.tmpVec.set(0, treeTargetY, 0);
      this.tmpVec2.subVectors(this.tmpVec, this.sunGroup.position);
      var beamLen = this.tmpVec2.length();
      if (beamLen > 0.1) {
        this.sunBeam.position.copy(this.sunGroup.position);
        this.tmpVec2.divideScalar(beamLen);
        this.sunBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.tmpVec2);
        this.sunBeam.scale.set(1 + sunBoost * 0.42, beamLen, 1 + sunBoost * 0.42);
      }
      this.sunBeamMat.opacity = 0.22 + sunBoost * 0.40 + Math.max(0, this.displayBalance) * 0.18;

      if (Math.floor(this.time * 8) !== this._lastHudTick) {
        this._lastHudTick = Math.floor(this.time * 8);
        this._syncHud();
      }
    }
  });
})();
