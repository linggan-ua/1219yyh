/**
 * 3D AR 生命之树 v4 — 「皮克斯 / 动森」粘土手办级治愈可爱 3D 建模版
 * - 彻底摒弃杂乱细枝与碎纸片，全面采用光滑圆润 Q 弹手办造型：
 *     1) 圆润青草小浮岛底座 + 迷你发光小蘑菇 + 旋转星光环；
 *     2) 胖乎乎 Q 弹双叶小嫩芽（0% 时摇摆卖萌）；
 *     3) 温润焦糖木圆润主干 + 3 根柔和主枝 + 14 团紧密相拥的棉花糖圆润大树冠 + 28 颗可爱发光小星花；
 *     4) 软萌棉花糖 3D 小雨云（倾泻饱满水滴）+ 暖萌 3D 小太阳（圆润胶囊光芒 + 柔和丁达尔光束）；
 * - 完整保留：水光平衡竞争（水多发白变蔫 / 阳多晒黑变小 / 蓝色均衡加速长大 / 100% 变金色触发大喇叭柔和合奏）与全场景 60fps 丝滑渲染。
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;

  // 治愈可爱的 4 种生态颜色（焦糖木干 + 糖果云冠）
  var COL_TRUNK_HEALTHY = new THREE.Color(0x9c6b4e); // 温暖焦糖木色
  var COL_TRUNK_WILT    = new THREE.Color(0xb8c4cf); // 发白发蔫
  var COL_TRUNK_BURN    = new THREE.Color(0x2a1f1d); // 晒黑焦炭
  var COL_TRUNK_GOLD    = new THREE.Color(0xb87b32); // 暖金古木

  var COL_CROWN_BLUE = new THREE.Color(0x52dcff); // 清澈治愈星海蓝
  var COL_CROWN_WILT = new THREE.Color(0xeef5fc); // 惨白发蔫
  var COL_CROWN_BURN = new THREE.Color(0x2e2524); // 焦黑
  var COL_CROWN_GOLD = new THREE.Color(0xffda6b); // 璀璨暖金

  var COL_EM_BLUE = new THREE.Color(0x1688e0);
  var COL_EM_WILT = new THREE.Color(0x7c8b99);
  var COL_EM_BURN = new THREE.Color(0x120604);
  var COL_EM_GOLD = new THREE.Color(0xe89c18);

  function makeGlowTex() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.32, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function makeCuteRoundLeafTex() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);

    // 圆润可爱的心形/水滴圆叶（带柔和渐变与中心亮脉）
    var g = ctx.createRadialGradient(64, 58, 6, 64, 64, 54);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.58, 'rgba(225,248,255,0.95)');
    g.addColorStop(1, 'rgba(185,235,255,0.75)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(64, 14);
    ctx.bezierCurveTo(112, 34, 114, 92, 64, 114);
    ctx.bezierCurveTo(14, 92, 16, 34, 64, 14);
    ctx.closePath();
    ctx.fill();

    // 柔和白色叶脉
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(64, 24);
    ctx.lineTo(64, 108);
    ctx.moveTo(64, 56);
    ctx.quadraticCurveTo(78, 48, 86, 42);
    ctx.moveTo(64, 56);
    ctx.quadraticCurveTo(50, 48, 42, 42);
    ctx.moveTo(64, 78);
    ctx.quadraticCurveTo(80, 72, 90, 64);
    ctx.moveTo(64, 78);
    ctx.quadraticCurveTo(48, 72, 38, 64);
    ctx.stroke();
    return new THREE.CanvasTexture(c);
  }

  function makeSunbeamTex() {
    var c = document.createElement('canvas');
    c.width = 64; c.height = 256;
    var ctx = c.getContext('2d');
    var vg = ctx.createLinearGradient(0, 0, 0, 256);
    vg.addColorStop(0, 'rgba(255,250,220,0)');
    vg.addColorStop(0.14, 'rgba(255,240,175,0.88)');
    vg.addColorStop(0.68, 'rgba(255,220,130,0.30)');
    vg.addColorStop(1, 'rgba(255,210,110,0)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, 64, 256);
    return new THREE.CanvasTexture(c);
  }

  /** 构建圆润平滑的弯曲树干/主枝 */
  function makeSmoothLimbGeo(points, rStart, rEnd) {
    var curve = new THREE.CatmullRomCurve3(points);
    var tubularSegs = 14;
    var radialSegs = 14;
    var geo = new THREE.TubeGeometry(curve, tubularSegs, 1.0, radialSegs, false);
    var pos = geo.attributes.position;
    var v = new THREE.Vector3();
    for (var i = 0; i <= tubularSegs; i++) {
      var t = i / tubularSegs;
      var center = curve.getPointAt(t);
      var flare = t < 0.22 ? (1 + Math.pow(1 - t / 0.22, 2) * 0.32) : 1.0;
      var rad = (rStart + (rEnd - rStart) * t) * flare;
      for (var j = 0; j <= radialSegs; j++) {
        var idx = i * (radialSegs + 1) + j;
        v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(rad).add(center);
        pos.setXYZ(idx, v.x, v.y, v.z);
      }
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

      this.glowTex = makeGlowTex();
      this.roundLeafTex = makeCuteRoundLeafTex();
      this.beamTex = makeSunbeamTex();

      this.cloudPos = new THREE.Vector3(-0.72, 1.98, 0.12);
      this.cloudTarget = this.cloudPos.clone();
      this.rainBurst = 0;

      this.sunPos = new THREE.Vector3(0.75, 2.02, 0.16);
      this.sunTarget = this.sunPos.clone();
      this.sunBurst = 0;

      this.tmpVec = new THREE.Vector3();
      this.tmpVec2 = new THREE.Vector3();
      this.tmpQuat = new THREE.Quaternion();
      this.tmpMat = new THREE.Matrix4();
      this.tmpScale = new THREE.Vector3();
      this.tmpCol = new THREE.Color();
      this.tmpCol2 = new THREE.Color();
      this.tmpEm = new THREE.Color();

      this._buildLighting();
      this._buildCuteIslandAndSprout();
      this._buildCuteTree();
      this._buildFireflies();
      this._buildCuteCloudAndRain();
      this._buildCuteSunAndBeam();
      this._initAudioAndNetwork();
      this._bindControls();
    },

    /** 柔和温暖的皮克斯三点布光（柔和立体高光，绝不刺眼暗沉） */
    _buildLighting: function () {
      this.hemiLight = new THREE.HemisphereLight(0xfff8f0, 0x3b5b8c, 1.15);
      this.root.add(this.hemiLight);

      var keyLight = new THREE.DirectionalLight(0xfff5e4, 0.85);
      keyLight.position.set(1.2, 2.8, 2.2);
      this.root.add(keyLight);

      this.rimLight = new THREE.DirectionalLight(0x88eeff, 0.75);
      this.rimLight.position.set(-1.5, 2.0, -1.5);
      this.root.add(this.rimLight);

      this.sunLight = new THREE.PointLight(0xffe6a3, 1.6, 8.5, 1.4);
      this.sunLight.position.copy(this.sunPos);
      this.root.add(this.sunLight);

      this.treeCoreLight = new THREE.PointLight(0x52dcff, 1.0, 4.2, 1.6);
      this.treeCoreLight.position.set(0, 1.1, 0.25);
      this.root.add(this.treeCoreLight);
    },

    /** 软萌青草小浮岛 + 迷你发光小蘑菇 + 胖乎乎 Q 弹双叶嫩芽 */
    _buildCuteIslandAndSprout: function () {
      // 1. 圆润青草小土丘（像动森小岛！）
      var grassGeo = new THREE.SphereGeometry(0.68, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
      grassGeo.scale(1.0, 0.32, 1.0);
      this.grassMat = new THREE.MeshStandardMaterial({
        color: 0x4cd6a8, emissive: 0x166b56, emissiveIntensity: 0.35,
        roughness: 0.65, metalness: 0.04
      });
      var grassTop = new THREE.Mesh(grassGeo, this.grassMat);
      grassTop.position.y = -0.02;
      this.root.add(grassTop);

      // 圆润暖棕色小岛底托
      var soilGeo = new THREE.SphereGeometry(0.65, 24, 16, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52);
      soilGeo.scale(1.0, 0.48, 1.0);
      var soil = new THREE.Mesh(soilGeo, new THREE.MeshStandardMaterial({
        color: 0x6b4f3d, emissive: 0x241710, emissiveIntensity: 0.25, roughness: 0.82
      }));
      soil.position.y = -0.01;
      this.root.add(soil);

      // 4 颗迷你可爱发光小蘑菇点缀草坪
      var capGeo = new THREE.SphereGeometry(0.055, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6);
      var stemGeo = new THREE.CylinderGeometry(0.018, 0.024, 0.06, 10);
      var mushPositions = [[-0.36, 0.14, 0.22], [0.38, 0.12, 0.18], [-0.24, 0.16, -0.32], [0.30, 0.14, -0.26]];
      var mushColors = [0xff85c0, 0x7ef9ff, 0xffe082, 0xc4a7ff];
      for (var m = 0; m < mushPositions.length; m++) {
        var mg = new THREE.Group();
        var stM = new THREE.Mesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0xfff4e6, roughness: 0.6 }));
        stM.position.y = 0.03;
        var cpM = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({
          color: mushColors[m], emissive: mushColors[m], emissiveIntensity: 0.45, roughness: 0.35
        }));
        cpM.position.y = 0.055;
        mg.add(stM); mg.add(cpM);
        mg.position.set(mushPositions[m][0], mushPositions[m][1], mushPositions[m][2]);
        mg.scale.setScalar(0.85 + (m % 2) * 0.3);
        this.root.add(mg);
      }

      // 柔和星光水环
      var ringGeo = new THREE.RingGeometry(0.76, 0.79, 48);
      this.poolRingMat = new THREE.MeshBasicMaterial({
        color: 0x7ef9ff, transparent: true, opacity: 0.48,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      this.poolRing = new THREE.Mesh(ringGeo, this.poolRingMat);
      this.poolRing.rotation.x = -Math.PI / 2;
      this.poolRing.position.y = 0.02;
      this.root.add(this.poolRing);

      // 2. 超级可爱的胖乎乎 Q 弹双叶小嫩芽（0% 时的主角！）
      this.sproutGroup = new THREE.Group();
      this.sproutGroup.position.y = 0.16;
      this.sproutMat = new THREE.MeshStandardMaterial({
        color: 0x62f2c8, emissive: 0x1ca382, emissiveIntensity: 0.42,
        roughness: 0.38, metalness: 0.05
      });

      var sStem = new THREE.Mesh(
        makeSmoothLimbGeo([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, 0.14, 0), new THREE.Vector3(0, 0.28, 0)], 0.032, 0.020),
        this.sproutMat
      );
      this.sproutGroup.add(sStem);

      // 两片胖乎乎圆润大嫩叶
      var fatLeafGeo = new THREE.SphereGeometry(0.11, 18, 14);
      fatLeafGeo.scale(1.45, 0.42, 0.82);
      var leafL = new THREE.Mesh(fatLeafGeo, this.sproutMat);
      leafL.position.set(-0.13, 0.28, 0);
      leafL.rotation.z = 0.36;
      var leafR = new THREE.Mesh(fatLeafGeo, this.sproutMat);
      leafR.position.set(0.13, 0.28, 0);
      leafR.rotation.z = -0.36;
      this.sproutGroup.add(leafL);
      this.sproutGroup.add(leafR);

      // 顶端一颗晶莹小露珠
      var dew = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 14, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      dew.position.set(0, 0.33, 0);
      this.sproutGroup.add(dew);
      this.root.add(this.sproutGroup);
    },

    /** 治愈可爱 3D 生命之树：圆润焦糖木干 + 3 根柔和主枝 + 14 团紧密棉花糖大云冠 + 28 朵可爱小星花 */
    _buildCuteTree: function () {
      this.treeGroup = new THREE.Group();
      this.treeGroup.position.y = 0.14;
      this.root.add(this.treeGroup);

      // 1. 圆润温暖的焦糖木树干材质（干净光滑粘土感，绝不杂乱！）
      this.trunkMat = new THREE.MeshStandardMaterial({
        color: COL_TRUNK_HEALTHY.clone(),
        emissive: new THREE.Color(0x2a1a10),
        emissiveIntensity: 0.22,
        roughness: 0.62,
        metalness: 0.05
      });

      this.trunkGroup = new THREE.Group();
      this.treeGroup.add(this.trunkGroup);

      // 粗壮饱满微弯的可爱主干
      var mainTrunkGeo = makeSmoothLimbGeo([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(-0.03, 0.34, 0.02),
        new THREE.Vector3(0.02, 0.68, -0.01),
        new THREE.Vector3(0, 0.96, 0)
      ], 0.145, 0.072);
      this.trunkGroup.add(new THREE.Mesh(mainTrunkGeo, this.trunkMat));

      // 5 根清晰舒展的可爱弯曲主枝 + 10 根圆润小分枝（枝叶分明、优雅托起树冠！）
      var mainBranches = [
        { mid: [-0.22, 0.78,  0.14], end: [-0.46, 1.02,  0.26] },
        { mid: [ 0.24, 0.80,  0.12], end: [ 0.48, 1.04,  0.22] },
        { mid: [ 0.02, 0.82, -0.24], end: [ 0.04, 1.06, -0.48] },
        { mid: [-0.20, 0.84, -0.18], end: [-0.42, 1.08, -0.34] },
        { mid: [ 0.22, 0.84, -0.16], end: [ 0.42, 1.08, -0.32] }
      ];
      for (var l = 0; l < mainBranches.length; l++) {
        var mb = mainBranches[l];
        var pStart = new THREE.Vector3(0, 0.56 + (l % 2) * 0.08, 0);
        var pMid = new THREE.Vector3(mb.mid[0], mb.mid[1], mb.mid[2]);
        var pEnd = new THREE.Vector3(mb.end[0], mb.end[1], mb.end[2]);
        this.trunkGroup.add(new THREE.Mesh(makeSmoothLimbGeo([pStart, pMid, pEnd], 0.062, 0.026), this.trunkMat));

        // 每根主枝再分出 2 根可爱圆润小枝杈
        for (var s = -1; s <= 1; s += 2) {
          var subEnd = new THREE.Vector3(
            pEnd.x + s * 0.14,
            pEnd.y + 0.18,
            pEnd.z + (l % 2 === 0 ? s * 0.10 : -s * 0.10)
          );
          var subMid = new THREE.Vector3().addVectors(pMid, subEnd).multiplyScalar(0.5);
          subMid.y += 0.04;
          this.trunkGroup.add(new THREE.Mesh(makeSmoothLimbGeo([pMid, subMid, subEnd], 0.032, 0.012), this.trunkMat));
        }
      }

      // 2. 14 团柔和蓬松的云冠内芯（衬托外层 180 片圆润可爱立体叶片，既有枝叶又圆润饱满！）
      var puffGeo = new THREE.SphereGeometry(1.0, 22, 16);
      this.crownMat = new THREE.MeshStandardMaterial({
        color: COL_CROWN_BLUE.clone(),
        emissive: COL_EM_BLUE.clone(),
        emissiveIntensity: 0.34,
        roughness: 0.46,
        metalness: 0.05
      });

      var crownSpec = [
        [ 0.0,  1.44,  0.0,  0.42, 0.33, 0.42],
        [ 0.0,  1.22,  0.0,  0.45, 0.30, 0.45],
        [-0.44, 1.18,  0.22, 0.30, 0.24, 0.30],
        [ 0.45, 1.20,  0.18, 0.31, 0.24, 0.31],
        [ 0.02, 1.20, -0.44, 0.31, 0.24, 0.31],
        [ 0.04, 1.18,  0.40, 0.29, 0.23, 0.29],
        [-0.36, 1.22, -0.30, 0.28, 0.22, 0.28],
        [ 0.38, 1.22, -0.28, 0.28, 0.22, 0.28],
        [-0.24, 1.46,  0.20, 0.25, 0.21, 0.25],
        [ 0.26, 1.46,  0.16, 0.25, 0.21, 0.25],
        [-0.22, 1.44, -0.22, 0.24, 0.20, 0.24],
        [ 0.24, 1.44, -0.20, 0.24, 0.20, 0.24],
        [ 0.0,  1.66,  0.02, 0.24, 0.19, 0.24],
        [-0.08, 1.08,  0.34, 0.22, 0.18, 0.22]
      ];

      this.crownGroup = new THREE.Group();
      this.treeGroup.add(this.crownGroup);
      this.crownPuffs = [];
      for (var c = 0; c < crownSpec.length; c++) {
        var cs = crownSpec[c];
        var pm = new THREE.Mesh(puffGeo, this.crownMat);
        pm.position.set(cs[0], cs[1], cs[2]);
        pm.scale.set(cs[3], cs[4], cs[5]);
        this.crownGroup.add(pm);
        this.crownPuffs.push({
          mesh: pm,
          basePos: pm.position.clone(),
          baseScale: new THREE.Vector3(cs[3], cs[4], cs[5]),
          ph: c * 0.55
        });
      }

      // 2.5 180 片整齐顺着云冠外表面朝外绽放的可爱圆润心形叶片（单次 InstancedMesh，既有枝叶感又圆润可爱！）
      var leafCount = 180;
      var leafPlaneGeo = new THREE.PlaneGeometry(0.15, 0.17);
      this.cuteLeafMat = new THREE.MeshStandardMaterial({
        map: this.roundLeafTex,
        color: COL_CROWN_BLUE.clone(),
        emissive: COL_EM_BLUE.clone(),
        emissiveIntensity: 0.48,
        transparent: true,
        alphaTest: 0.25,
        roughness: 0.35,
        side: THREE.DoubleSide
      });
      this.cuteLeavesInstanced = new THREE.InstancedMesh(leafPlaneGeo, this.cuteLeafMat, leafCount);
      this.cuteLeavesInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.crownGroup.add(this.cuteLeavesInstanced);

      this.cuteLeafData = [];
      var upV = new THREE.Vector3(0, 1, 0);
      for (var li = 0; li < leafCount; li++) {
        var pf = crownSpec[li % crownSpec.length];
        var lPhi = Math.acos(1 - 2 * ((li * 0.618033) % 1)) * 0.78;
        var lTheta = li * 2.39996;
        var nx = Math.sin(lPhi) * Math.cos(lTheta);
        var ny = Math.cos(lPhi);
        var nz = Math.sin(lPhi) * Math.sin(lTheta);
        var pos = new THREE.Vector3(
          pf[0] + nx * pf[3] * 1.06,
          pf[1] + ny * pf[4] * 1.06,
          pf[2] + nz * pf[5] * 1.06
        );
        var normalDir = new THREE.Vector3(nx, ny, nz).normalize();
        var baseQ = new THREE.Quaternion().setFromUnitVectors(upV, normalDir);
        this.cuteLeafData.push({
          pos: pos,
          quat: baseQ,
          scale: 0.78 + (li % 4) * 0.18,
          revealAt: 0.12 + (li / leafCount) * 0.80,
          ph: li * 0.41
        });
      }

      // 树冠柔光大气外晕 Sprite
      this.crownHaloMat = new THREE.SpriteMaterial({
        map: this.glowTex, color: 0x52dcff, transparent: true, opacity: 0.32,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.crownHalo = new THREE.Sprite(this.crownHaloMat);
      this.crownHalo.position.set(0, 1.30, 0);
      this.crownHalo.scale.setScalar(1.95);
      this.treeGroup.add(this.crownHalo);

      // 3. 28 颗点缀在圆润云冠表面的可爱小花蕾/发光星果（整齐精致、绝不凌乱！）
      this.blossoms = [];
      var budGeo = new THREE.SphereGeometry(0.048, 14, 12);
      this.blossomMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, emissive: 0xffe89e, emissiveIntensity: 0.85, roughness: 0.25
      });
      for (var b = 0; b < 28; b++) {
        var phi = Math.acos(1 - 2 * ((b + 0.5) / 28)) * 0.62; // 集中点缀在上半球树冠表面
        var theta = b * 2.39996;
        var rx = 0.68, ry = 0.44, rz = 0.68;
        var bm = new THREE.Mesh(budGeo, this.blossomMat);
        bm.position.set(
          Math.sin(phi) * Math.cos(theta) * rx,
          1.24 + Math.cos(phi) * ry,
          Math.sin(phi) * Math.sin(theta) * rz
        );
        bm.visible = false;
        this.crownGroup.add(bm);
        this.blossoms.push({ mesh: bm, pulse: 0, revealAt: 0.35 + (b / 28) * 0.55, ph: b * 0.6 });
      }
    },

    /** 36 颗环绕可爱大树的柔和萤火星尘（InstancedMesh 单次 Draw Call） */
    _buildFireflies: function () {
      var count = 36;
      var geo = new THREE.SphereGeometry(0.018, 8, 6);
      this.fireflyMat = new THREE.MeshBasicMaterial({
        color: 0x9ef9ff, transparent: true, opacity: 0.88,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.fireflyInstanced = new THREE.InstancedMesh(geo, this.fireflyMat, count);
      this.fireflyInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.fireflyInstanced);

      this.fireflyData = [];
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI * 2;
        var r = 0.45 + Math.random() * 0.65;
        this.fireflyData.push({
          pos: new THREE.Vector3(Math.cos(a) * r, 0.2 + Math.random() * 1.6, Math.sin(a) * r),
          vy: 0.10 + Math.random() * 0.16,
          ph: Math.random() * Math.PI * 2
        });
      }
    },

    /** 软萌棉花糖 3D 小雨云（光滑圆润奶蓝粘土风）+ 饱满水滴 */
    _buildCuteCloudAndRain: function () {
      this.cloudGroup = new THREE.Group();
      this.cloudGroup.position.copy(this.cloudPos);
      this.root.add(this.cloudGroup);

      this.cloudMat = new THREE.MeshStandardMaterial({
        color: 0xdbeafe, emissive: 0x60a5fa, emissiveIntensity: 0.24,
        roughness: 0.55, metalness: 0.04
      });
      // 5 团超圆润可爱的棉花糖云朵组合
      var cutePuffs = [
        [0, 0.08, 0, 0.22],
        [-0.19, 0.0, 0.02, 0.16],
        [0.19, 0.0, -0.01, 0.17],
        [-0.08, 0.14, 0.05, 0.14],
        [0.09, 0.12, -0.04, 0.14]
      ];
      var puffGeo = new THREE.SphereGeometry(1, 20, 16);
      for (var i = 0; i < cutePuffs.length; i++) {
        var p = cutePuffs[i];
        var m = new THREE.Mesh(puffGeo, this.cloudMat);
        m.position.set(p[0], p[1], p[2]);
        m.scale.set(p[3] * 1.08, p[3] * 0.92, p[3]);
        this.cloudGroup.add(m);
      }

      // 饱满 Q 弹 3D 水滴（InstancedMesh 80 颗）
      var rainCount = 80;
      var rainGeo = new THREE.SphereGeometry(0.024, 10, 8);
      rainGeo.scale(0.85, 1.85, 0.85);
      this.rainMat = new THREE.MeshBasicMaterial({
        color: 0x7ef9ff, transparent: true, opacity: 0.92,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.rainInstanced = new THREE.InstancedMesh(rainGeo, this.rainMat, rainCount);
      this.rainInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.rainInstanced);

      this.rainDrops = [];
      for (var k = 0; k < rainCount; k++) {
        this.rainDrops.push({ pos: new THREE.Vector3(0, -10, 0), vel: new THREE.Vector3(0, -2.2, 0), active: false, life: 0 });
      }
      this.rainCursor = 0;
    },

    /** 暖萌 3D 小太阳（圆滚滚暖金核 + 8 颗圆润胶囊光芒 + 柔和丁达尔光束） */
    _buildCuteSunAndBeam: function () {
      this.sunGroup = new THREE.Group();
      this.sunGroup.position.copy(this.sunPos);
      this.root.add(this.sunGroup);

      // 圆滚滚暖金小太阳本体
      var sunCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 24, 20),
        new THREE.MeshStandardMaterial({
          color: 0xffe066, emissive: 0xffb703, emissiveIntensity: 0.78, roughness: 0.3
        })
      );
      this.sunGroup.add(sunCore);

      // 8 颗圆润可爱的胶囊状光芒（完全圆角，毫无尖刺感！）
      this.sunRaysGroup = new THREE.Group();
      var capRayGeo = new THREE.SphereGeometry(0.032, 12, 10);
      capRayGeo.scale(0.82, 1.75, 0.82);
      var capRayMat = new THREE.MeshBasicMaterial({ color: 0xffe88a });
      for (var i = 0; i < 8; i++) {
        var a = (i / 8) * Math.PI * 2;
        var rm = new THREE.Mesh(capRayGeo, capRayMat);
        rm.position.set(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0);
        rm.rotation.z = a - Math.PI * 0.5;
        this.sunRaysGroup.add(rm);
      }
      this.sunGroup.add(this.sunRaysGroup);

      // 外层暖金柔光晕
      this.sunCorona = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: 0xffc847, transparent: true, opacity: 0.72,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      this.sunCorona.scale.setScalar(1.25);
      this.sunGroup.add(this.sunCorona);

      // 柔和丁达尔 3D 体积光束
      var beamGeo = new THREE.CylinderGeometry(0.10, 0.80, 1.0, 20, 1, true);
      beamGeo.translate(0, -0.5, 0);
      this.sunBeamMat = new THREE.MeshBasicMaterial({
        map: this.beamTex, color: 0xffe28a, transparent: true, opacity: 0.24,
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
        var dropOffsetY = instantCurtain ? (0.08 + Math.random() * 0.92) : (0.10 + Math.random() * 0.16);
        var cloudY = this.cloudPos.y + this.displayGrowth * 0.95;
        d.pos.set(
          this.cloudPos.x + (Math.random() - 0.5) * 0.48,
          Math.max(0.24, cloudY - dropOffsetY),
          this.cloudPos.z + (Math.random() - 0.5) * 0.34
        );
        d.vel.set(
          (-this.cloudPos.x) * 0.26 + (Math.random() - 0.5) * 0.16,
          -2.4 - Math.random() * 0.85,
          (-this.cloudPos.z) * 0.26 + (Math.random() - 0.5) * 0.16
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
      this._remoteMode = 'gathering';

      // 观众手机端完全静音，所有柔和声音由舞台大屏 (ar-host.html) 接大喇叭统一播出！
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
              var bIdx = data.slot16 % self.blossoms.length;
              self.blossoms[bIdx].pulse = 1.0;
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
        this._spawnRainBurst(34, true);
        this.balance = Math.max(-1.0, this.balance - 0.14);
      } else {
        if (typeof data.tx === 'number') this.sunTarget.set(data.tx, data.ty, data.tz);
        this.sunBurst = 1.85;
        this.balance = Math.min(1.0, this.balance + 0.14);
      }

      if (Math.abs(this.balance) <= 0.22) {
        this.growth = Math.min(1.0, this.growth + 0.009);
      }
      this._syncHud();
    },

    _sendUserAction: function (type) {
      window.AR_TREE_SPACE.started = true;
      if (this.goldenTriggered || this.composingPhase || this.audio.getMode() === 'symphony') return;

      if (navigator.vibrate) { try { navigator.vibrate(14); } catch (e) {} }

      var tx = (Math.random() - 0.5) * 1.75;
      var ty = 1.76 + Math.random() * 0.44;
      var tz = (Math.random() - 0.5) * 0.68;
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
      this.audio.resetTree();
      this._syncHud();
    },

    _bindControls: function () {
      var self = this;
      var btnStart = document.getElementById('start-ar-btn');
      if (btnStart) btnStart.addEventListener('click', function () { window.AR_TREE_SPACE.openCameraAndStart(); });
      var btnStartPrev = document.getElementById('start-preview-btn');
      if (btnStartPrev) {
        btnStartPrev.addEventListener('click', function () {
          window.AR_TREE_SPACE.started = true;
          window.AR_TREE_SPACE._closeOverlay();
          window.AR_TREE_SPACE.setPreviewMode(true);
        });
      }
      var retPrev = document.getElementById('reticle-preview');
      if (retPrev) {
        retPrev.addEventListener('click', function () {
          window.AR_TREE_SPACE.started = true;
          window.AR_TREE_SPACE.setPreviewMode(true);
        });
      }
      var btnPrev = document.getElementById('btn-preview');
      if (btnPrev) {
        btnPrev.addEventListener('click', function () {
          window.AR_TREE_SPACE.started = true;
          window.AR_TREE_SPACE.setPreviewMode(!window.AR_TREE_SPACE.previewMode);
        });
      }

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
      if (btnCloseFin) btnCloseFin.addEventListener('click', function () { document.getElementById('ar-finale').classList.remove('show'); });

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

      if (balDot) balDot.style.left = (50 + this.displayBalance * 46).toFixed(1) + '%';

      if (!phaseEl || !fillEl) return;
      if (this.composingPhase) {
        phaseEl.textContent = '生命之树化为璀璨金色 · 舞台即将奏响乐章…';
        phaseEl.className = 'ar-phase gold';
        fillEl.style.width = '100%';
      } else if (mode === 'symphony') {
        phaseEl.textContent = this.currentMovName || '金色生命之树 · 舞台主音响演奏中';
        phaseEl.className = 'ar-phase gold';
        fillEl.style.width = Math.round(this.symphProgress * 100) + '%';
      } else if (mode === 'finale') {
        phaseEl.textContent = '金色生命之歌已诞生';
        phaseEl.className = 'ar-phase gold';
        fillEl.style.width = '100%';
      } else {
        if (this.balance < -0.22) {
          phaseEl.textContent = '雨水太多，小树发白变蔫了 · 快补点阳光！';
          phaseEl.className = 'ar-phase wilt';
        } else if (this.balance > 0.22) {
          phaseEl.textContent = '阳光太烈，小树晒黑变小了 · 快降点雨水！';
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

      // 1. 水光平衡竞争与高门槛成长逻辑
      this.displayBalance += (this.balance - this.displayBalance) * Math.min(1, dt * 5.0);

      if (!this.goldenTriggered && window.AR_TREE_SPACE.started) {
        var isActivelyNurtured = (this.rainBurst > 0.1 || this.sunBurst > 0.1);
        if (Math.abs(this.balance) <= 0.22) {
          if (isActivelyNurtured) {
            this.balancedStreak = Math.min(10, this.balancedStreak + dt);
            var speed = 0.011 + this.balancedStreak * 0.0018;
            this.growth = Math.min(1.0, this.growth + speed * dt);
          } else {
            this.balancedStreak = Math.max(0, this.balancedStreak - dt * 1.5);
          }
        } else {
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

      // 2. 生态颜色过渡（发白发蔫 <-> 星海蓝 <-> 焦黑 <-> 璀璨金）
      var bVal = this.displayBalance;
      var trunkCol = this.tmpCol.copy(COL_TRUNK_HEALTHY);
      var crownCol = this.tmpCol2.copy(COL_CROWN_BLUE);
      var emCol = this.tmpEm.copy(COL_EM_BLUE);
      var wiltTilt = 0;

      if (bVal < -0.22) {
        var wk = Math.min(1, (-bVal - 0.22) / 0.55);
        trunkCol.lerp(COL_TRUNK_WILT, wk);
        crownCol.lerp(COL_CROWN_WILT, wk);
        emCol.lerp(COL_EM_WILT, wk);
        wiltTilt = wk * 0.14;
      } else if (bVal > 0.22) {
        var bk = Math.min(1, (bVal - 0.22) / 0.55);
        trunkCol.lerp(COL_TRUNK_BURN, bk);
        crownCol.lerp(COL_CROWN_BURN, bk);
        emCol.lerp(COL_EM_BURN, bk);
        wiltTilt = -bk * 0.10;
      }

      if (this.goldBlend > 0.001) {
        trunkCol.lerp(COL_TRUNK_GOLD, this.goldBlend);
        crownCol.lerp(COL_CROWN_GOLD, this.goldBlend);
        emCol.lerp(COL_EM_GOLD, this.goldBlend);
        wiltTilt *= (1 - this.goldBlend);
      }

      this.trunkMat.color.copy(trunkCol);
      this.crownMat.color.copy(crownCol);
      this.crownMat.emissive.copy(emCol);
      this.crownMat.emissiveIntensity = 0.30 + this.goldBlend * 0.38;
      this.cuteLeafMat.color.copy(crownCol);
      this.cuteLeafMat.emissive.copy(emCol);
      this.sproutMat.color.copy(crownCol);
      this.crownHaloMat.color.copy(crownCol);
      this.crownHaloMat.opacity = Math.max(0, (g - 0.25) / 0.75) * (0.34 + this.goldBlend * 0.25);
      this.poolRingMat.color.copy(crownCol);
      this.fireflyMat.color.copy(this.goldBlend > 0.3 ? COL_CROWN_GOLD : crownCol);
      this.treeCoreLight.color.copy(crownCol);
      this.treeCoreLight.intensity = 0.9 + g * 1.1 + this.goldBlend * 0.9;
      this.rimLight.color.copy(crownCol);

      // 3. 可爱嫩芽 -> 参天圆润大树无缝丝滑缩放过渡！
      this.poolRing.rotation.z = this.time * 0.35;

      // 嫩芽阶段 (0..0.28) 主角卖萌摇摆，长大后自然藏入大树根下
      var sproutVis = Math.max(0, 1 - Math.max(0, (g - 0.16) / 0.22));
      this.sproutGroup.visible = sproutVis > 0.02;
      this.sproutGroup.scale.setScalar((0.85 + g * 1.6) * sproutVis);
      this.sproutGroup.rotation.z = Math.sin(this.time * 2.6) * 0.09 + wiltTilt;

      // 大树从 0% 到 100% 全程持续「越长越大」（绝不半途停长！0% 迷你树苗 -> 100% 1.62 倍参天巨树！）
      var treeScale = Math.max(0, (g - 0.03) / 0.97);
      this.treeGroup.visible = treeScale > 0.01;
      var overallXZ = 0.22 + treeScale * 1.38; // 0.22x -> 1.60x 一路长大！
      var overallY  = 0.16 + treeScale * 1.48; // 0.16x -> 1.64x 一路拔高！
      this.treeGroup.scale.set(overallXZ, overallY, overallXZ);
      this.treeGroup.rotation.z = Math.sin(this.time * 1.4) * 0.025 + wiltTilt;

      // 14 团云冠内芯随成长持续蓬松扩大至 100%
      var crownPop = Math.max(0, Math.min(1, (g - 0.08) / 0.88));
      for (var cp = 0; cp < this.crownPuffs.length; cp++) {
        var puff = this.crownPuffs[cp];
        var breathe = 1 + Math.sin(this.time * 2.2 + puff.ph) * 0.032;
        puff.mesh.scale.copy(puff.baseScale).multiplyScalar((0.35 + crownPop * 0.65) * breathe);
      }

      // 180 片可爱圆润心形叶片一路萌发到 100%！
      for (var li = 0; li < this.cuteLeafData.length; li++) {
        var ld = this.cuteLeafData[li];
        var lProg = Math.max(0, Math.min(1, (g - ld.revealAt) / 0.14));
        if (lProg <= 0.01) {
          this.tmpScale.set(0, 0, 0);
        } else {
          var ls = ld.scale * lProg * (0.92 + 0.08 * Math.sin(this.time * 2.4 + ld.ph));
          this.tmpScale.set(ls, ls, ls);
        }
        this.tmpMat.compose(ld.pos, ld.quat, this.tmpScale);
        this.cuteLeavesInstanced.setMatrixAt(li, this.tmpMat);
      }
      this.cuteLeavesInstanced.instanceMatrix.needsUpdate = true;

      // 28 颗可爱发光小花蕾随成长点缀枝头
      for (var b = 0; b < this.blossoms.length; b++) {
        var bl = this.blossoms[b];
        bl.pulse = Math.max(0, bl.pulse - dt * 2.4);
        var bProg = Math.max(0, Math.min(1, (g - bl.revealAt) / 0.16));
        bl.mesh.visible = bProg > 0.02;
        if (bl.mesh.visible) {
          bl.mesh.scale.setScalar(bProg * (0.85 + bl.pulse * 0.8 + this.goldBlend * 0.25));
        }
      }

      // 4. 36 颗柔和上升萤火星尘
      for (var fi = 0; fi < this.fireflyData.length; fi++) {
        var ff = this.fireflyData[fi];
        ff.pos.y += ff.vy * dt;
        ff.pos.x += Math.sin(this.time * 1.4 + ff.ph) * 0.07 * dt;
        if (ff.pos.y > 1.9) ff.pos.y = 0.15;
        var fs = (0.4 + g * 0.7) * (0.65 + 0.35 * Math.sin(this.time * 2.8 + ff.ph));
        this.tmpScale.setScalar(fs);
        this.tmpMat.compose(ff.pos, this.tmpQuat.identity(), this.tmpScale);
        this.fireflyInstanced.setMatrixAt(fi, this.tmpMat);
      }
      this.fireflyInstanced.instanceMatrix.needsUpdate = true;

      // 5. 可爱棉花糖乌云随大树越长越高动态抬升，永不穿模！
      var skyLift = g * 0.95;
      this.cloudPos.lerp(this.cloudTarget, Math.min(1, dt * 8.5));
      this.cloudGroup.position.set(this.cloudPos.x, this.cloudPos.y + skyLift + Math.sin(this.time * 2.0) * 0.032, this.cloudPos.z);
      this.rainBurst = Math.max(0, this.rainBurst - dt);
      this.cloudMat.emissiveIntensity = 0.22 + Math.min(1, this.rainBurst) * 0.55;
      if (this.rainBurst > 0.15 && Math.random() < 0.72) this._spawnRainBurst(4, false);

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
        if (rd.pos.y <= 0.14 || rd.life > 1.2) {
          rd.active = false;
          this.tmpScale.set(0, 0, 0);
        } else {
          this.tmpScale.set(1, 1, 1);
        }
        this.tmpMat.compose(rd.pos, this.tmpQuat.identity(), this.tmpScale);
        this.rainInstanced.setMatrixAt(ri, this.tmpMat);
      }
      this.rainInstanced.instanceMatrix.needsUpdate = true;

      // 6. 暖萌小太阳随大树越长越高同步抬升，光束精准斜射照在树冠上！
      this.sunPos.lerp(this.sunTarget, Math.min(1, dt * 8.5));
      this.sunGroup.position.set(this.sunPos.x, this.sunPos.y + skyLift + Math.cos(this.time * 1.8) * 0.032, this.sunPos.z);
      this.sunRaysGroup.rotation.z = this.time * 0.65;
      this.sunBurst = Math.max(0, this.sunBurst - dt);

      var sunBoost = Math.min(1, this.sunBurst);
      this.sunCorona.scale.setScalar(1.25 + sunBoost * 0.45 + Math.sin(this.time * 3.0) * 0.06);
      this.sunLight.position.copy(this.sunGroup.position);
      this.sunLight.intensity = 1.4 + sunBoost * 2.4 + Math.max(0, this.displayBalance) * 1.2;

      var treeTargetY = 0.28 + g * 1.65;
      this.tmpVec.set(0, treeTargetY, 0);
      this.tmpVec2.subVectors(this.tmpVec, this.sunGroup.position);
      var beamLen = this.tmpVec2.length();
      if (beamLen > 0.1) {
        this.sunBeam.position.copy(this.sunGroup.position);
        this.tmpVec2.divideScalar(beamLen);
        this.sunBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.tmpVec2);
        this.sunBeam.scale.set(1 + sunBoost * 0.35, beamLen, 1 + sunBoost * 0.35);
      }
      this.sunBeamMat.opacity = 0.18 + sunBoost * 0.36 + Math.max(0, this.displayBalance) * 0.16;

      if (Math.floor(this.time * 8) !== this._lastHudTick) {
        this._lastHudTick = Math.floor(this.time * 8);
        this._syncHud();
      }
    }
  });
})();
