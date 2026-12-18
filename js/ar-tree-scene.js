/**
 * 3D AR 生命之树核心引擎（A-Frame / Three.js 低开销 60fps 优化版）
 * - 精细 3D 程序化生命之树：
 *     星池水光底座 + 3D 发光小草嫩芽 + 盘绕树根 + 4 级有机分形树干 + InstancedMesh 240 片立体微风树叶（单次 Draw Call）+ 垂落时光光丝 + 16 颗悬浮星音晶果
 * - 3D 空间天气与精准打光：
 *     1) 上方 3D 蓬松乌云：按「雨水」时乌云平滑飞往树冠上方随机 3D 新位置，并向 3D 树冠倾泻 3D 雨滴粒子（InstancedMesh）；
 *     2) 上方 3D 炽热太阳：按「阳光」时太阳平滑飞往树冠上方随机 3D 新位置，自带真实 3D PointLight + 体积光束圆锥精准照射到 3D 树干与树叶上！
 * - 水光平衡竞争机制：
 *     - 水太多 (balance < -0.30)：树体发白发蔫、树叶下垂、慢慢萎缩变小；
 *     - 阳光太多 (balance > +0.30)：树体焦灼发黑、慢慢萎缩变小；
 *     - 水光均衡 (-0.30 ~ +0.30)：树体化作璀璨「星海蓝」，持续加速长大；
 *     - 长至 100% 参天大树：由蓝蜕变为「神圣璀璨金色」，底部按钮自动消失，全场所有手机自动同步合奏！
 * - 全场声音实时同步：任何人按雨水或阳光，全场所有手机同步移位乌云/太阳、同步出声！
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var UP_VEC = new THREE.Vector3(0, 1, 0);

  // 4 种生态颜色状态目标
  var COL_WHITE_WILT_TRUNK = new THREE.Color(0xcfd8e3);
  var COL_WHITE_WILT_LEAF  = new THREE.Color(0xeaf2f8);
  var COL_BLACK_BURN_TRUNK = new THREE.Color(0x1f191a);
  var COL_BLACK_BURN_LEAF  = new THREE.Color(0x2c2426);
  var COL_BLUE_HEALTH_TRUNK = new THREE.Color(0x28b8ff);
  var COL_BLUE_HEALTH_LEAF  = new THREE.Color(0x42e8ff);
  var COL_GOLD_BLOOM_TRUNK  = new THREE.Color(0xffc95e);
  var COL_GOLD_BLOOM_LEAF   = new THREE.Color(0xffe694);

  var COL_EMISSIVE_WILT = new THREE.Color(0x7c8a99);
  var COL_EMISSIVE_BURN = new THREE.Color(0x120806);
  var COL_EMISSIVE_BLUE = new THREE.Color(0x0d78cc);
  var COL_EMISSIVE_GOLD = new THREE.Color(0xd98a1c);

  AFRAME.registerComponent('ar-life-tree', {
    init: function () {
      var self = this;
      this.root = this.el.object3D;
      this.time = 0;

      // 生态与成长核心状态
      this.balance = 0.0;        // -1.0 (水太多发白) .. 0.0 (均衡蓝树) .. +1.0 (阳光太多发黑)
      this.displayBalance = 0.0;
      this.growth = 0.0;         // 0.0 (嫩芽小草) -> 1.0 (参天大树 -> 变金色自动合奏)
      this.displayGrowth = 0.0;
      this.balancedStreak = 0;   // 持续保持蓝色均衡秒数（越久长得越快！）
      this.goldBlend = 0.0;      // 0 = 蓝树, 1 = 璀璨金树
      this.goldenTriggered = false;
      this.composingPhase = false;
      this.symphProgress = 0;
      this.currentMovName = '';
      this.activeFruitIdx = 0;

      // 天气 3D 目标位置（全场同步一致！）
      this.cloudPos = new THREE.Vector3(-0.62, 1.85, 0.12);
      this.cloudTarget = this.cloudPos.clone();
      this.rainBurst = 0; // >0 时乌云倾泻 3D 雨滴

      this.sunPos = new THREE.Vector3(0.66, 1.92, 0.16);
      this.sunTarget = this.sunPos.clone();
      this.sunBurst = 0;  // >0 时太阳投射强烈 3D 体积光束

      this.tmpVec = new THREE.Vector3();
      this.tmpVec2 = new THREE.Vector3();
      this.tmpQuat = new THREE.Quaternion();
      this.tmpMat = new THREE.Matrix4();
      this.tmpScale = new THREE.Vector3();
      this.tmpCol = new THREE.Color();
      this.tmpCol2 = new THREE.Color();

      this._buildLighting();
      this._buildStarPoolAndSprout();
      this._build3DTree();
      this._build3DCloudAndRain();
      this._build3DSunAndBeam();
      this._initAudioAndNetwork();
      this._bindControls();
    },

    /** 3D 场景基础光 + 跟随太阳移动的真实 3D 动态点光源 + 树冠核心蓝/金点光 */
    _buildLighting: function () {
      this.sunLight = new THREE.PointLight(0xffe29a, 1.4, 8.0, 1.6);
      this.sunLight.position.copy(this.sunPos);
      this.root.add(this.sunLight);

      this.treeCoreLight = new THREE.PointLight(0x3bf0ff, 1.1, 4.5, 1.8);
      this.treeCoreLight.position.set(0, 0.9, 0.2);
      this.root.add(this.treeCoreLight);
    },

    /** 3D 星池水光底座 + 初始发光小草嫩芽 */
    _buildStarPoolAndSprout: function () {
      // 发光星池底座圆环
      var poolGeo = new THREE.CircleGeometry(0.95, 32);
      this.poolMat = new THREE.MeshBasicMaterial({
        color: 0x38e8d4, transparent: true, opacity: 0.24,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var pool = new THREE.Mesh(poolGeo, this.poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.y = 0.005;
      this.root.add(pool);

      var ringGeo = new THREE.RingGeometry(0.62, 0.67, 36);
      this.poolRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
        color: 0x67f5ff, transparent: true, opacity: 0.45,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      }));
      this.poolRing.rotation.x = -Math.PI / 2;
      this.poolRing.position.y = 0.012;
      this.root.add(this.poolRing);

      // 初始 3D 晶莹嫩芽小草
      this.sproutGroup = new THREE.Group();
      this.sproutMat = new THREE.MeshStandardMaterial({
        color: 0x4ef7c8, emissive: 0x16a388, emissiveIntensity: 0.55,
        roughness: 0.3, metalness: 0.15, side: THREE.DoubleSide
      });

      var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.24, 8), this.sproutMat);
      stem.position.y = 0.12;
      this.sproutGroup.add(stem);

      // 左右舒展立体嫩叶
      var leafGeo = new THREE.OctahedronGeometry(0.08, 0);
      leafGeo.scale(1.35, 0.25, 0.55);
      var leafL = new THREE.Mesh(leafGeo, this.sproutMat);
      leafL.position.set(-0.08, 0.23, 0);
      leafL.rotation.z = 0.42;
      var leafR = new THREE.Mesh(leafGeo, this.sproutMat);
      leafR.position.set(0.08, 0.23, 0);
      leafR.rotation.z = -0.42;
      this.sproutGroup.add(leafL);
      this.sproutGroup.add(leafR);

      // 周围小草簇
      for (var i = 0; i < 6; i++) {
        var ang = (i / 6) * Math.PI * 2;
        var blade = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.14 + (i % 2) * 0.05, 5), this.sproutMat);
        blade.position.set(Math.cos(ang) * 0.11, 0.06, Math.sin(ang) * 0.11);
        blade.rotation.z = -Math.cos(ang) * 0.35;
        blade.rotation.x = Math.sin(ang) * 0.35;
        this.sproutGroup.add(blade);
      }
      this.root.add(this.sproutGroup);
    },

    /** 精细低开销 3D 生命之树（多级分形树干 + InstancedMesh 240 片立体叶 + 垂落光丝 + 16 颗悬浮星音果） */
    _build3DTree: function () {
      this.treeGroup = new THREE.Group();
      this.root.add(this.treeGroup);

      this.trunkMat = new THREE.MeshStandardMaterial({
        color: COL_BLUE_HEALTH_TRUNK.clone(),
        emissive: COL_EMISSIVE_BLUE.clone(),
        emissiveIntensity: 0.48,
        roughness: 0.38,
        metalness: 0.22
      });

      this.branchItems = [];
      var tips = [];

      // 1. 盘绕 3D 树根
      for (var r = 0; r < 6; r++) {
        var rAng = (r / 6) * Math.PI * 2 + 0.25;
        var rLen = 0.42;
        var rGeo = new THREE.CylinderGeometry(0.016, 0.048, rLen, 6);
        rGeo.translate(0, rLen * 0.5, 0);
        var rMesh = new THREE.Mesh(rGeo, this.trunkMat);
        rMesh.position.set(Math.cos(rAng) * 0.04, 0.04, Math.sin(rAng) * 0.04);
        var rDir = new THREE.Vector3(Math.cos(rAng) * 0.92, -0.12, Math.sin(rAng) * 0.92).normalize();
        rMesh.quaternion.setFromUnitVectors(UP_VEC, rDir);
        this.treeGroup.add(rMesh);
        this.branchItems.push({ mesh: rMesh, depth: 0.2 });
      }

      // 2. 递归 3D 空间分形枝干（带真实三维全方位展开！）
      var segGeoUnit = new THREE.CylinderGeometry(0.68, 1.0, 1.0, 7);
      segGeoUnit.translate(0, 0.5, 0);

      var self = this;
      function growBranch(origin, dir, len, radius, depth, maxDepth, seed) {
        var mesh = new THREE.Mesh(segGeoUnit, self.trunkMat);
        mesh.position.copy(origin);
        mesh.quaternion.setFromUnitVectors(UP_VEC, dir);
        self.treeGroup.add(mesh);

        var endPos = origin.clone().addScaledVector(dir, len);
        self.branchItems.push({
          mesh: mesh,
          depth: depth,
          baseRad: radius,
          baseLen: len,
          origin: origin.clone(),
          dir: dir.clone()
        });

        if (depth >= maxDepth - 1) {
          tips.push(endPos.clone());
        }
        if (depth >= maxDepth) return;

        var childCount = depth === 0 ? 3 : 2;
        for (var c = 0; c < childCount; c++) {
          var az = (c / childCount) * Math.PI * 2 + seed * 1.37 + depth * 0.9;
          var spread = 0.42 + depth * 0.09;
          var newDir = dir.clone();
          newDir.x += Math.cos(az) * spread;
          newDir.z += Math.sin(az) * spread;
          newDir.y = Math.max(0.28, newDir.y * 0.86);
          newDir.normalize();
          growBranch(endPos, newDir, len * 0.72, radius * 0.66, depth + 1, maxDepth, seed * 2.1 + c + 1.1);
        }
      }

      growBranch(new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(0, 1, 0), 0.56, 0.078, 0, 3, 1.7);

      // 3. 240 片 3D 立体树叶（单次 InstancedMesh Draw Call，极度流畅！）
      var leafCount = 240;
      var leafGeo = new THREE.OctahedronGeometry(0.068, 0);
      leafGeo.scale(1.25, 0.32, 0.75);
      this.leafMat = new THREE.MeshStandardMaterial({
        color: COL_BLUE_HEALTH_LEAF.clone(),
        emissive: COL_EMISSIVE_BLUE.clone(),
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.15,
        transparent: true,
        opacity: 0.92
      });
      this.leafInstanced = new THREE.InstancedMesh(leafGeo, this.leafMat, leafCount);
      this.leafInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.treeGroup.add(this.leafInstanced);

      this.leafData = [];
      for (var li = 0; li < leafCount; li++) {
        var tp = tips[li % tips.length] || new THREE.Vector3(0, 1.2, 0);
        var phi = Math.acos(1 - 2 * ((li * 0.618033) % 1));
        var theta = li * 2.39996;
        var rad = 0.08 + ((li % 13) / 13) * 0.34;
        var pos = new THREE.Vector3(
          tp.x + Math.sin(phi) * Math.cos(theta) * rad,
          tp.y + Math.cos(phi) * rad * 0.78,
          tp.z + Math.sin(phi) * Math.sin(theta) * rad
        );
        this.leafData.push({
          basePos: pos,
          rotX: (li * 0.7) % Math.PI,
          rotY: (li * 1.1) % (Math.PI * 2),
          rotZ: (li * 0.5) % Math.PI,
          scale: 0.72 + (li % 5) * 0.18,
          revealAt: 0.18 + (li / leafCount) * 0.72,
          phase: li * 0.37
        });
      }

      // 4. 16 条 3D 垂落时光光丝
      this.willowMat = new THREE.MeshBasicMaterial({
        color: 0x67f5ff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      var willowGeo = new THREE.CylinderGeometry(0.003, 0.005, 0.42, 4);
      willowGeo.translate(0, -0.21, 0);
      this.willows = [];
      for (var w = 0; w < 16; w++) {
        var wa = (w / 16) * Math.PI * 2;
        var wr = 0.48 + (w % 3) * 0.14;
        var wm = new THREE.Mesh(willowGeo, this.willowMat);
        wm.position.set(Math.cos(wa) * wr, 1.18 + (w % 2) * 0.16, Math.sin(wa) * wr);
        this.treeGroup.add(wm);
        this.willows.push({ mesh: wm, ph: w * 0.6 });
      }

      // 5. 16 颗环绕树冠的 3D 悬浮星音晶果（合奏时逐颗脉冲爆亮！）
      this.fruits = [];
      var fruitGeo = new THREE.OctahedronGeometry(0.055, 0);
      for (var f = 0; f < 16; f++) {
        var fa = (f / 16) * Math.PI * 2;
        var fr = 0.56 + (f % 2) * 0.15;
        var fm = new THREE.MeshBasicMaterial({
          color: 0x3bf0ff, transparent: true, opacity: 0.85,
          blending: THREE.AdditiveBlending
        });
        var fMesh = new THREE.Mesh(fruitGeo, fm);
        fMesh.position.set(Math.cos(fa) * fr, 1.05 + Math.sin(f * 1.5) * 0.24, Math.sin(fa) * fr);
        fMesh.visible = false;
        this.treeGroup.add(fMesh);
        this.fruits.push({ mesh: fMesh, mat: fm, basePos: fMesh.position.clone(), pulse: 0, planted: false });
      }
    },

    /** 3D 蓬松乌云 + InstancedMesh 90 颗 3D 立体雨滴 */
    _build3DCloudAndRain: function () {
      this.cloudGroup = new THREE.Group();
      this.cloudGroup.position.copy(this.cloudPos);
      this.root.add(this.cloudGroup);

      this.cloudMat = new THREE.MeshStandardMaterial({
        color: 0x475569, emissive: 0x1e3a5f, emissiveIntensity: 0.35,
        roughness: 0.85, metalness: 0.05, transparent: true, opacity: 0.92
      });
      var puffCoords = [
        [0, 0.03, 0, 0.22],
        [-0.20, -0.02, 0.04, 0.16],
        [0.21, -0.01, -0.03, 0.17],
        [-0.08, 0.11, -0.04, 0.15],
        [0.10, 0.10, 0.05, 0.14],
        [0.02, -0.04, 0.12, 0.13],
        [-0.02, -0.04, -0.12, 0.13]
      ];
      var puffGeo = new THREE.SphereGeometry(1, 12, 10);
      for (var i = 0; i < puffCoords.length; i++) {
        var pc = puffCoords[i];
        var m = new THREE.Mesh(puffGeo, this.cloudMat);
        m.position.set(pc[0], pc[1], pc[2]);
        m.scale.setScalar(pc[3]);
        this.cloudGroup.add(m);
      }

      // 3D 立体雨滴粒子（单次 Draw Call）
      var rainCount = 90;
      var rainGeo = new THREE.ConeGeometry(0.012, 0.085, 5);
      rainGeo.rotateX(Math.PI); // 尖端朝上/水滴感
      this.rainMat = new THREE.MeshBasicMaterial({
        color: 0x7ef9ff, transparent: true, opacity: 0.88,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.rainInstanced = new THREE.InstancedMesh(rainGeo, this.rainMat, rainCount);
      this.rainInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(this.rainInstanced);

      this.rainDrops = [];
      for (var k = 0; k < rainCount; k++) {
        this.rainDrops.push({
          pos: new THREE.Vector3(0, -10, 0),
          vel: new THREE.Vector3(0, -2.4, 0),
          active: false,
          life: 0
        });
      }
      this.rainCursor = 0;
    },

    /** 3D 立体太阳 + 真实 3D 体积光锥（精准斜射照在树冠上！） */
    _build3DSunAndBeam: function () {
      this.sunGroup = new THREE.Group();
      this.sunGroup.position.copy(this.sunPos);
      this.root.add(this.sunGroup);

      // 太阳炽白暖金核
      var sunCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 18, 14),
        new THREE.MeshBasicMaterial({ color: 0xfff5c2 })
      );
      this.sunGroup.add(sunCore);

      // 太阳外层日冕光晕
      this.sunCorona = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 16, 12),
        new THREE.MeshBasicMaterial({
          color: 0xffb830, transparent: true, opacity: 0.42,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      this.sunGroup.add(this.sunCorona);

      // 8 道 3D 旋转阳光芒刺
      this.sunRaysGroup = new THREE.Group();
      var rayGeo = new THREE.ConeGeometry(0.022, 0.18, 4);
      rayGeo.translate(0, 0.25, 0);
      var rayMat = new THREE.MeshBasicMaterial({
        color: 0xffe082, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      for (var i = 0; i < 8; i++) {
        var rm = new THREE.Mesh(rayGeo, rayMat);
        rm.rotation.z = (i / 8) * Math.PI * 2;
        this.sunRaysGroup.add(rm);
      }
      this.sunGroup.add(this.sunRaysGroup);

      // 3D 体积阳光光束圆锥：从太阳精准斜射向 3D 生命之树！
      var beamGeo = new THREE.CylinderGeometry(0.11, 0.68, 1.0, 16, 1, true);
      beamGeo.translate(0, -0.5, 0);
      this.sunBeamMat = new THREE.MeshBasicMaterial({
        color: 0xffdc7a, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      this.sunBeam = new THREE.Mesh(beamGeo, this.sunBeamMat);
      this.root.add(this.sunBeam);
    },

    /** 发射一批 3D 雨滴从当前乌云精准落向树冠 */
    _spawnRainBurst: function (count) {
      for (var i = 0; i < count; i++) {
        var d = this.rainDrops[this.rainCursor % this.rainDrops.length];
        this.rainCursor++;
        d.active = true;
        d.life = 0;
        d.pos.set(
          this.cloudPos.x + (Math.random() - 0.5) * 0.42,
          this.cloudPos.y - 0.12 - Math.random() * 0.14,
          this.cloudPos.z + (Math.random() - 0.5) * 0.32
        );
        // 微微朝向树干中心飘落，确保雨滴真实打到树冠上
        d.vel.set(
          (-this.cloudPos.x) * 0.28 + (Math.random() - 0.5) * 0.2,
          -2.1 - Math.random() * 0.9,
          (-this.cloudPos.z) * 0.28 + (Math.random() - 0.5) * 0.2
        );
      }
    },

    /** 初始化实时音频引擎与全场同步网络 */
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

      this.audio = window.TREE_AUDIO.createStageSymphony({
        phoneEnsemble: true,
        onScanStep: function (info) {
          self.activeFruitIdx = info.slot16 % self.fruits.length;
          self.fruits[self.activeFruitIdx].pulse = 1.0;
          if (info.mode === 'symphony') {
            self.symphProgress = info.progress || 0;
            self.currentMovName = info.movName || '生命之歌合奏中';
          }
          self._syncHud();
        },
        onSymphonyComplete: function () {
          var fin = document.getElementById('ar-finale');
          if (fin) fin.classList.add('show');
          self._syncHud();
        }
      });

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
            if (data.uid === self.uid) return; // 本地已立即触发
            self._applyWeatherAction(data, false);
          } else if (topic === 'cmd') {
            if (data.action === 'symphony') {
              self._triggerGoldenSymphony(data.seed || 1219);
            } else if (data.action === 'reset') {
              self._resetRound();
            }
          }
        }
      });
      this.net.subscribe('weather');
      this.net.subscribe('cmd');
      this.net.connect();
    },

    /**
     * 核心联动动作：无论是自己点还是全场任意其他观众点，
     * 所有手机同步移动 3D 乌云/太阳、同步更新水光平衡、并且**全场所有手机同步发出声音**！
     */
    _applyWeatherAction: function (data, isLocal) {
      if (this.goldenTriggered || this.composingPhase || this.audio.getMode() === 'symphony') return;

      var now = performance.now();
      var allowSound = isLocal || (now - this.lastRemoteSoundAt >= 68);
      if (!isLocal && allowSound) this.lastRemoteSoundAt = now;

      if (data.type === 'rain') {
        // 乌云飞往新位置并倾泻 3D 雨水！
        if (typeof data.tx === 'number') this.cloudTarget.set(data.tx, data.ty, data.tz);
        this.rainBurst = 1.65;
        this._spawnRainBurst(26);
        this.balance = Math.max(-1.0, this.balance - 0.14);

        var slotIdx = (typeof data.slotIdx === 'number') ? (data.slotIdx % 16) : Math.floor(Math.random() * 16);
        this.audio.plantNote(slotIdx, data.lane || 0, data.tag || '观众', '#3bf0ff', !allowSound);
        this.fruits[slotIdx].planted = true;
        this.fruits[slotIdx].pulse = 1.0;
        this.fruits[slotIdx].mesh.visible = true;
      } else {
        // 太阳飞往新位置并向 3D 树投射强光束！
        if (typeof data.tx === 'number') this.sunTarget.set(data.tx, data.ty, data.tz);
        this.sunBurst = 1.65;
        this.balance = Math.min(1.0, this.balance + 0.14);

        var barIdx = this.chordCursor++ % 4;
        this.audio.plantChord(barIdx, data.chordId || 0, data.tag || '观众', !allowSound);
      }

      // 处于蓝色均衡区间内，每次操作额外推高一点点成长反馈
      if (Math.abs(this.balance) <= 0.32) {
        this.growth = Math.min(1.0, this.growth + 0.018);
      }

      this._syncHud();
    },

    _sendUserAction: function (type) {
      if (!window.AR_TREE_SPACE.started) return;
      if (this.goldenTriggered || this.composingPhase || this.audio.getMode() === 'symphony') return;

      this.audio.start();
      if (navigator.vibrate) { try { navigator.vibrate(14); } catch (e) {} }

      // 随机生成乌云或太阳在树冠上方的全新 3D 空间坐标（全场共享同一目标点！）
      var tx = (Math.random() - 0.5) * 1.75;
      var ty = 1.62 + Math.random() * 0.48;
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

      var btnRain = document.getElementById('btn-rain');
      if (btnRain) {
        btnRain.addEventListener('pointerdown', function (ev) {
          ev.stopPropagation();
          self._sendUserAction('rain');
          btnRain.classList.add('fired');
          setTimeout(function () { btnRain.classList.remove('fired'); }, 180);
        });
      }
      var btnSun = document.getElementById('btn-sun');
      if (btnSun) {
        btnSun.addEventListener('pointerdown', function (ev) {
          ev.stopPropagation();
          self._sendUserAction('sun');
          btnSun.classList.add('fired');
          setTimeout(function () { btnSun.classList.remove('fired'); }, 180);
        });
      }

      var btnCloseFin = document.getElementById('btn-finale-close');
      if (btnCloseFin) {
        btnCloseFin.addEventListener('click', function () {
          document.getElementById('ar-finale').classList.remove('show');
        });
      }

      // 导播控台 (?host=1)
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
        var pctLeft = 50 + this.displayBalance * 46;
        balDot.style.left = pctLeft.toFixed(1) + '%';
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
        if (this.balance < -0.30) {
          phaseEl.textContent = '雨水太多，树发白变蔫了 · 快补点阳光！';
          phaseEl.className = 'ar-phase wilt';
        } else if (this.balance > 0.30) {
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

      // 1. 更新 AR.js 稳锚姿态滤波
      window.AR_TREE_SPACE.updatePoseFilter(dt);

      // 2. 更新「水光平衡竞争与加速生长」核心逻辑
      this.displayBalance += (this.balance - this.displayBalance) * Math.min(1, dt * 5.0);

      if (!this.goldenTriggered && window.AR_TREE_SPACE.started) {
        if (Math.abs(this.balance) <= 0.30) {
          // 蓝色均衡态：越保持均衡，树长得越快！
          if (this.growth > 0.005 || this.rainBurst > 0 || this.sunBurst > 0) {
            this.balancedStreak = Math.min(12, this.balancedStreak + dt);
            var speed = 0.022 + this.balancedStreak * 0.0042;
            this.growth = Math.min(1.0, this.growth + speed * dt);
          }
        } else {
          // 水太多（发白发蔫）或阳光太多（发黑）：连击清零，树缓慢萎缩变小！
          this.balancedStreak = 0;
          this.growth = Math.max(0.0, this.growth - 0.022 * dt);
        }

        // 长成 100% 参天大树 -> 从蓝色蜕变为璀璨金色 -> 自动触发全场手机同步合奏！
        if (this.growth >= 1.0 && !this.goldenTriggered) {
          // 使用 10 秒时间桶生成全场一致种子，即便多台手机同时触达 100% 也编译出完全同一首曲子！
          var autoSeed = Math.floor(Date.now() / 10000);
          this.net.publish('cmd', { action: 'symphony', seed: autoSeed });
          this._triggerGoldenSymphony(autoSeed);
        }
      }

      this.displayGrowth += (this.growth - this.displayGrowth) * Math.min(1, dt * 1.8);
      var g = this.displayGrowth;

      if (this.goldenTriggered) {
        this.goldBlend = Math.min(1.0, this.goldBlend + dt * 0.75);
      } else {
        this.goldBlend = Math.max(0.0, this.goldBlend - dt * 1.2);
      }

      // 3. 根据水光状态平滑过渡 3D 树干 & 3D 树叶颜色（发白发蔫 <-> 星海蓝 <-> 焦黑 <-> 璀璨金）
      var bVal = this.displayBalance;
      var trunkCol = this.tmpCol.copy(COL_BLUE_HEALTH_TRUNK);
      var leafCol = this.tmpCol2.copy(COL_BLUE_HEALTH_LEAF);
      var emCol = COL_EMISSIVE_BLUE.clone();
      var wiltDroop = 0;

      if (bVal < -0.25) {
        var wk = Math.min(1, (-bVal - 0.25) / 0.55);
        trunkCol.lerp(COL_WHITE_WILT_TRUNK, wk);
        leafCol.lerp(COL_WHITE_WILT_LEAF, wk);
        emCol.lerp(COL_EMISSIVE_WILT, wk);
        wiltDroop = wk * 0.28;
      } else if (bVal > 0.25) {
        var bk = Math.min(1, (bVal - 0.25) / 0.55);
        trunkCol.lerp(COL_BLACK_BURN_TRUNK, bk);
        leafCol.lerp(COL_BLACK_BURN_LEAF, bk);
        emCol.lerp(COL_EMISSIVE_BURN, bk);
        wiltDroop = bk * 0.16;
      }

      if (this.goldBlend > 0.001) {
        trunkCol.lerp(COL_GOLD_BLOOM_TRUNK, this.goldBlend);
        leafCol.lerp(COL_GOLD_BLOOM_LEAF, this.goldBlend);
        emCol.lerp(COL_EMISSIVE_GOLD, this.goldBlend);
        wiltDroop *= (1 - this.goldBlend);
      }

      this.trunkMat.color.copy(trunkCol);
      this.trunkMat.emissive.copy(emCol);
      this.leafMat.color.copy(leafCol);
      this.leafMat.emissive.copy(emCol);
      this.sproutMat.color.copy(leafCol);
      this.sproutMat.emissive.copy(emCol);
      this.poolMat.color.copy(leafCol);
      this.treeCoreLight.color.copy(leafCol);
      this.treeCoreLight.intensity = 0.8 + g * 1.1 + this.goldBlend * 0.8;

      // 4. 更新星池、小草与 3D 枝干真实抽条生长
      this.poolRing.rotation.z = this.time * 0.35;
      var sproutS = g < 0.35 ? (0.95 + g * 1.2) : Math.max(0.45, 1.37 - (g - 0.35) * 1.2);
      this.sproutGroup.scale.setScalar(sproutS);
      this.sproutGroup.rotation.z = Math.sin(this.time * 2.2) * 0.06;

      var depthLevel = g * 4.6;
      for (var bi = 0; bi < this.branchItems.length; bi++) {
        var bItem = this.branchItems[bi];
        var prog = Math.max(0, Math.min(1, depthLevel - bItem.depth));
        if (prog <= 0.01) {
          bItem.mesh.visible = false;
        } else {
          bItem.mesh.visible = true;
          if (bItem.baseRad) {
            var thick = bItem.baseRad * (0.35 + prog * 0.65);
            bItem.mesh.scale.set(thick, bItem.baseLen * prog, thick);
          } else {
            bItem.mesh.scale.setScalar(prog);
          }
        }
      }

      // 5. 更新 240 片 3D 树叶 InstancedMesh（含微风摇曳与发蔫下垂！）
      for (var li = 0; li < this.leafData.length; li++) {
        var ld = this.leafData[li];
        var lProg = Math.max(0, Math.min(1, (g - ld.revealAt) / 0.16));
        if (lProg <= 0.01) {
          this.tmpScale.set(0, 0, 0);
        } else {
          var s = ld.scale * lProg * (1 + this.goldBlend * 0.22);
          this.tmpScale.set(s, s, s);
        }
        var sway = Math.sin(this.time * 2.1 + ld.phase) * 0.025;
        this.tmpVec.set(
          ld.basePos.x + sway,
          ld.basePos.y - wiltDroop * 0.18 + Math.cos(this.time * 1.8 + ld.phase) * 0.015,
          ld.basePos.z + sway * 0.7
        );
        this.tmpQuat.setFromEuler(new THREE.Euler(ld.rotX + wiltDroop, ld.rotY + sway * 2, ld.rotZ));
        this.tmpMat.compose(this.tmpVec, this.tmpQuat, this.tmpScale);
        this.leafInstanced.setMatrixAt(li, this.tmpMat);
      }
      this.leafInstanced.instanceMatrix.needsUpdate = true;

      // 6. 更新垂落时光光丝与悬浮星音晶果
      var wVis = Math.max(0, Math.min(1, (g - 0.55) / 0.35));
      this.willowMat.opacity = wVis * (0.45 + this.goldBlend * 0.35);
      this.willowMat.color.copy(this.goldBlend > 0.3 ? COL_GOLD_BLOOM_LEAF : COL_BLUE_HEALTH_LEAF);
      for (var wi = 0; wi < this.willows.length; wi++) {
        this.willows[wi].mesh.visible = wVis > 0.02;
        this.willows[wi].mesh.scale.y = wVis;
        this.willows[wi].mesh.rotation.z = Math.sin(this.time * 1.8 + this.willows[wi].ph) * 0.08;
      }

      for (var fi = 0; fi < this.fruits.length; fi++) {
        var fr = this.fruits[fi];
        fr.pulse = Math.max(0, fr.pulse - dt * 2.2);
        if (fr.planted && g > 0.25) {
          fr.mesh.visible = true;
          fr.mesh.position.y = fr.basePos.y * (0.45 + g * 0.55) + Math.sin(this.time * 2.4 + fi) * 0.03;
          fr.mesh.rotation.y += dt * 1.6;
          var fs = 0.75 + fr.pulse * 0.95;
          fr.mesh.scale.setScalar(fs);
          fr.mat.color.copy(this.goldBlend > 0.3 ? COL_GOLD_BLOOM_LEAF : COL_BLUE_HEALTH_LEAF);
        } else {
          fr.mesh.visible = false;
        }
      }

      // 7. 更新 3D 乌云位置与 3D 立体雨滴倾泻
      this.cloudPos.lerp(this.cloudTarget, Math.min(1, dt * 3.8));
      this.cloudGroup.position.copy(this.cloudPos);
      this.cloudGroup.position.y += Math.sin(this.time * 1.9) * 0.035;
      this.rainBurst = Math.max(0, this.rainBurst - dt);
      this.cloudMat.emissiveIntensity = 0.28 + Math.min(1, this.rainBurst) * 0.65;
      if (this.rainBurst > 0.15 && Math.random() < 0.65) {
        this._spawnRainBurst(4);
      }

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

      // 8. 更新 3D 太阳位置、真实 3D PointLight 与精准打向树冠的 3D 体积光锥！
      this.sunPos.lerp(this.sunTarget, Math.min(1, dt * 3.8));
      this.sunGroup.position.copy(this.sunPos);
      this.sunGroup.position.y += Math.cos(this.time * 1.7) * 0.035;
      this.sunRaysGroup.rotation.z = this.time * 0.7;
      this.sunBurst = Math.max(0, this.sunBurst - dt);

      var sunBoost = Math.min(1, this.sunBurst);
      this.sunCorona.scale.setScalar(1.0 + sunBoost * 0.35 + Math.sin(this.time * 3.2) * 0.06);
      this.sunLight.position.copy(this.sunGroup.position);
      this.sunLight.intensity = 1.2 + sunBoost * 2.4 + Math.max(0, this.displayBalance) * 1.4;

      // 让 3D 体积阳光光锥从太阳精准斜射对准 3D 树的树冠中心！
      var treeTargetY = 0.25 + g * 0.85;
      this.tmpVec.set(0, treeTargetY, 0);
      this.tmpVec2.subVectors(this.tmpVec, this.sunGroup.position);
      var beamLen = this.tmpVec2.length();
      if (beamLen > 0.1) {
        this.sunBeam.position.copy(this.sunGroup.position);
        this.tmpVec2.divideScalar(beamLen);
        this.sunBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.tmpVec2);
        this.sunBeam.scale.set(1 + sunBoost * 0.35, beamLen, 1 + sunBoost * 0.35);
      }
      this.sunBeamMat.opacity = 0.10 + sunBoost * 0.28 + Math.max(0, this.displayBalance) * 0.15;

      // 每 ~0.15s 刷新一次 HUD 平衡指示点
      if (Math.floor(this.time * 8) !== this._lastHudTick) {
        this._lastHudTick = Math.floor(this.time * 8);
        this._syncHud();
      }
    }
  });
})();
