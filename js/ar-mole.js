/**
 * 方案 #32：AR 打地鼠（音符地鼠版 · 星光街机音乐机关台）
 * - 黄金倾角 6 洞鎏金紫晶街机机关台 + 3D 星光魔法锤实时挥击动画
 * - 3 类盲盒级萌系音符地鼠：普通糖果音符鼠 / 24K 黄金皇冠鼠（三倍分+和弦） / 霓虹耳机 DJ 鼠（触发全员狂暴齐冒头 Fever！）
 * - 敲中瞬间 Q 弹压扁 + 头顶旋转眩晕小星星 + 奏响连贯木琴八音盒旋律；现场舞台一响重鼓立即触发「全员齐冒头」！
 */
(function () {
  'use strict';

  var THREE = AFRAME.THREE;
  var HOLE_COORDS = [
    [-0.82, 0.24], [0.0, 0.24], [0.82, 0.24],
    [-0.82, -0.46], [0.0, -0.46], [0.82, -0.46]
  ];
  var CANDY_COLS = [0xff7eb8, 0x72f6ff, 0x7ef9c0, 0xc084fc, 0xffa94d, 0xff85a2];

  AFRAME.registerComponent('ar-whack-a-mole', {
    init: function () {
      var FX = window.CONCERT_FX;
      var root = this.el.object3D;
      this.time = 0;
      this.score = 0;
      this.combo = 0;
      this.lastHitAt = 0;
      this.feverLeft = 0;
      this.spawnTimer = 0;
      this.holes = [];
      this.fxList = [];

      // 整体微向观众倾斜 32°，6 个洞口远近清晰、毫无遮挡
      this.boardRoot = new THREE.Group();
      this.boardRoot.position.set(0, -0.08, 0.16);
      this.boardRoot.rotation.x = 0.56;
      root.add(this.boardRoot);

      this._buildArcadeBoard(FX);
      this._buildMallet(FX);

      this.fxGroup = new THREE.Group();
      this.boardRoot.add(this.fxGroup);
      this.starGeo = new THREE.OctahedronGeometry(0.052, 0);

      // 开场立即冒出 2 只地鼠欢迎玩家
      this._popHole(1, 'normal');
      this._popHole(4, 'crown');

      this._bindPointer();
      this._bindMic();
      this._bindButtons();
    },

    _buildArcadeBoard: function (FX) {
      var env = FX.studioEnvMap();
      var deckMat = new THREE.MeshStandardMaterial({
        color: 0x311b6b, emissive: 0x130733, emissiveIntensity: 0.35,
        roughness: 0.28, metalness: 0.32, envMap: env
      });
      var sideMat = new THREE.MeshStandardMaterial({
        color: 0x1f0f47, roughness: 0.38, metalness: 0.4, envMap: env
      });
      var goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd56b, emissive: 0x5c3800, emissiveIntensity: 0.24,
        roughness: 0.16, metalness: 0.88, envMap: env
      });

      // 街机底座箱体（顶面设在 y=0，方便裁剪地鼠升降）
      var cabinet = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.42, 1.56), sideMat);
      cabinet.position.set(0, -0.22, -0.08);
      this.boardRoot.add(cabinet);

      var topPlate = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.04, 1.46), deckMat);
      topPlate.position.set(0, -0.02, -0.08);
      this.boardRoot.add(topPlate);

      // 四角金色星光灯柱 + 后排霓虹皇冠背板
      var corners = [[-1.16, -0.76], [1.16, -0.76], [-1.16, 0.60], [1.16, 0.60]];
      for (var c = 0; c < corners.length; c++) {
        var post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.18, 14), goldMat);
        post.position.set(corners[c][0], 0.07, corners[c][1]);
        var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffe89e }));
        lamp.position.set(corners[c][0], 0.19, corners[c][1]);
        this.boardRoot.add(post);
        this.boardRoot.add(lamp);
      }

      var arch = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.032, 10, 40, Math.PI), goldMat);
      arch.position.set(0, 0.05, -0.78);
      this.boardRoot.add(arch);

      // 创建 6 个鎏金星光洞口与藏在洞里的地鼠
      for (var i = 0; i < HOLE_COORDS.length; i++) {
        var hx = HOLE_COORDS[i][0];
        var hz = -HOLE_COORDS[i][1] - 0.08;
        this.holes.push(this._createHoleAndMole(i, hx, hz, goldMat, env, FX));
      }
    },

    _createHoleAndMole: function (idx, x, z, goldMat, env, FX) {
      var holeGroup = new THREE.Group();
      holeGroup.position.set(x, 0, z);
      this.boardRoot.add(holeGroup);

      // 鎏金洞圈 + 深邃黑紫洞底 + 打击闪光圈
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.034, 12, 32), goldMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.015;
      holeGroup.add(rim);

      var well = new THREE.Mesh(
        new THREE.CircleGeometry(0.245, 28),
        new THREE.MeshBasicMaterial({ color: 0x090318 })
      );
      well.rotation.x = -Math.PI / 2;
      well.position.y = 0.006;
      holeGroup.add(well);

      var flashMat = new THREE.MeshBasicMaterial({
        color: 0xffe066, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      var flashRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.38, 32), flashMat);
      flashRing.rotation.x = -Math.PI / 2;
      flashRing.position.y = 0.03;
      holeGroup.add(flashRing);

      // 萌系音符地鼠主体
      var mole = new THREE.Group();
      mole.position.y = -0.34;
      mole.visible = false;
      holeGroup.add(mole);

      var bodyMat = new THREE.MeshStandardMaterial({
        color: CANDY_COLS[idx], roughness: 0.2, metalness: 0.22, envMap: env
      });
      var creamMat = new THREE.MeshStandardMaterial({
        color: 0xfff3e0, roughness: 0.35, metalness: 0.05, envMap: env
      });

      // 圆滚滚地鼠胶囊头身
      var torso = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 0.22, 22), bodyMat);
      torso.position.y = 0.11;
      mole.add(torso);
      var dome = new THREE.Mesh(new THREE.SphereGeometry(0.165, 22, 16), bodyMat);
      dome.position.y = 0.22;
      mole.add(dome);

      // 小圆耳
      for (var s = -1; s <= 1; s += 2) {
        var ear = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), bodyMat);
        ear.scale.set(1, 1, 0.55);
        ear.position.set(s * 0.145, 0.33, 0);
        mole.add(ear);
      }

      // 灵动大眼 + 粉腮红 + 奶油小嘴鼻
      var eyeL = FX.makeCuteEye(0.028); eyeL.position.set(-0.065, 0.245, 0.148);
      var eyeR = FX.makeCuteEye(0.028); eyeR.position.set(0.065, 0.245, 0.148);
      mole.add(eyeL); mole.add(eyeR);

      var snout = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), creamMat);
      snout.scale.set(1.25, 0.85, 0.7); snout.position.set(0, 0.195, 0.16);
      var nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5c8a }));
      nose.position.set(0, 0.205, 0.192);
      mole.add(snout); mole.add(nose);

      // 头顶发光音符呆毛
      var noteHat = FX.make3DNote(CANDY_COLS[idx], 0.58);
      noteHat.position.set(0.02, 0.44, 0);
      mole.add(noteHat);

      // 黄金皇冠配件（仅 crown 模式显示）
      var crown = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.09, 5), goldMat);
      crown.position.set(0, 0.40, 0);
      crown.visible = false;
      mole.add(crown);

      // DJ 发光耳机配件（仅 dj 模式显示）
      var djBand = new THREE.Group();
      var arc = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.018, 8, 22, Math.PI), new THREE.MeshBasicMaterial({ color: 0x72f6ff }));
      arc.position.y = 0.23;
      var cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.04, 12), new THREE.MeshBasicMaterial({ color: 0x72f6ff }));
      cup1.rotation.z = Math.PI / 2; cup1.position.set(-0.175, 0.23, 0);
      var cup2 = cup1.clone(); cup2.position.x = 0.175;
      djBand.add(arc); djBand.add(cup1); djBand.add(cup2);
      djBand.visible = false;
      mole.add(djBand);

      // 被敲中时的旋转眩晕星环
      var dizzyRing = new THREE.Group();
      dizzyRing.position.y = 0.42;
      dizzyRing.visible = false;
      for (var d = 0; d < 3; d++) {
        var da = (d / 3) * Math.PI * 2;
        var st = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
        st.position.set(Math.cos(da) * 0.13, 0, Math.sin(da) * 0.13);
        dizzyRing.add(st);
      }
      mole.add(dizzyRing);

      return {
        index: idx,
        x: x,
        z: z,
        holeGroup: holeGroup,
        mole: mole,
        bodyMat: bodyMat,
        crown: crown,
        djBand: djBand,
        noteHat: noteHat,
        dizzyRing: dizzyRing,
        flashMat: flashMat,
        flash: 0,
        state: 'hidden', // 'hidden' | 'up' | 'bonked'
        kind: 'normal',  // 'normal' | 'crown' | 'dj'
        y: -0.34,
        stayTimer: 0,
        bonkTimer: 0
      };
    },

    /** 3D 星光魔法锤（点击哪个洞就瞬移过去挥锤砸下！） */
    _buildMallet: function (FX) {
      var env = FX.studioEnvMap();
      this.malletPivot = new THREE.Group();
      this.malletPivot.visible = false;
      this.boardRoot.add(this.malletPivot);

      var handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.028, 0.48, 12),
        new THREE.MeshStandardMaterial({ color: 0xffd56b, roughness: 0.2, metalness: 0.82, envMap: env })
      );
      handle.rotation.z = -Math.PI / 2;
      handle.position.set(0.22, 0, 0);
      this.malletPivot.add(handle);

      var head = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.26, 18),
        new THREE.MeshStandardMaterial({
          color: 0xff6b9d, emissive: 0x701238, emissiveIntensity: 0.3, roughness: 0.2, metalness: 0.25, envMap: env
        })
      );
      head.position.set(0, 0, 0);
      this.malletPivot.add(head);

      var starCap = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.075, 0),
        new THREE.MeshBasicMaterial({ color: 0xffe484 })
      );
      starCap.position.set(0, -0.135, 0);
      this.malletPivot.add(starCap);

      this.malletAnim = 0;
    },

    _bindButtons: function () {
      var self = this;
      var btnFever = document.getElementById('btn-mole-fever');
      if (btnFever) {
        btnFever.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          self.startFever('🔥 狂欢全冒头 FEVER 开启！');
        });
      }
      var btnWave = document.getElementById('btn-mole-wave');
      if (btnWave) {
        btnWave.addEventListener('click', function () {
          window.CONCERT_AUDIO.ensureContext();
          self.popAllWave();
        });
      }
    },

    _bindMic: function () {
      var self = this;
      window.CONCERT_MIC.onBeat(function () {
        if (!window.CONCERT_AR.isActive()) return;
        self.popAllWave();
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

    _popHole: function (idx, forceKind) {
      var h = this.holes[idx];
      if (!h || h.state !== 'hidden') return;
      var r = Math.random();
      var kind = forceKind || (r < 0.22 ? 'crown' : (r < 0.36 ? 'dj' : 'normal'));
      h.kind = kind;
      h.state = 'up';
      h.mole.visible = true;
      h.mole.scale.set(1, 1, 1);
      h.dizzyRing.visible = false;
      h.y = -0.32;
      h.stayTimer = this.feverLeft > 0 ? 1.65 : 2.35; // 对 3 岁+ 小朋友足够友好从容

      if (kind === 'crown') {
        h.bodyMat.color.setHex(0xffd43b);
        h.bodyMat.metalness = 0.85;
        h.crown.visible = true;
        h.djBand.visible = false;
        h.noteHat.visible = false;
      } else if (kind === 'dj') {
        h.bodyMat.color.setHex(0x9b5de5);
        h.bodyMat.metalness = 0.3;
        h.crown.visible = false;
        h.djBand.visible = true;
        h.noteHat.visible = false;
      } else {
        h.bodyMat.color.setHex(CANDY_COLS[idx]);
        h.bodyMat.metalness = 0.22;
        h.crown.visible = false;
        h.djBand.visible = false;
        h.noteHat.visible = true;
      }
    },

    popAllWave: function () {
      for (var i = 0; i < this.holes.length; i++) {
        if (this.holes[i].state === 'hidden') {
          this._popHole(i, i === 1 ? 'crown' : 'normal');
        }
      }
    },

    startFever: function (msg) {
      this.feverLeft = 5.5;
      window.CONCERT_AUDIO.playCelebration('marimba');
      window.CONCERT_AR.showToast(msg || '🎧 DJ 地鼠狂欢时间！全员加速冒头');
      this.popAllWave();
    },

    handleTap: function (clientX, clientY) {
      var FX = window.CONCERT_FX;
      this.boardRoot.updateMatrixWorld(true);
      var wPos = new THREE.Vector3();
      var bestIdx = -1;
      var bestD = 74;

      for (var i = 0; i < this.holes.length; i++) {
        var h = this.holes[i];
        wPos.set(0, 0.16, 0);
        h.holeGroup.localToWorld(wPos);
        var sc = FX.worldToScreen(wPos);
        if (!sc.visible) continue;
        var d = Math.hypot(clientX - sc.x, clientY - sc.y);
        if (d < bestD) { bestD = d; bestIdx = i; }
      }

      if (bestIdx >= 0) {
        this.swingMalletAt(bestIdx, clientX, clientY);
      }
    },

    swingMalletAt: function (idx, sx, sy) {
      var FX = window.CONCERT_FX;
      var h = this.holes[idx];
      this.malletPivot.visible = true;
      this.malletPivot.position.set(h.x + 0.06, 0.34, h.z);
      this.malletAnim = 1.0;
      h.flash = 1.0;

      if (h.state === 'up') {
        h.state = 'bonked';
        h.bonkTimer = 0.42;
        h.dizzyRing.visible = true;

        var now = performance.now();
        this.combo = (now - this.lastHitAt < 2200) ? (this.combo + 1) : 1;
        this.lastHitAt = now;

        var pts = h.kind === 'crown' ? 30 : 10;
        this.score += pts;
        var scEl = document.getElementById('hud-score');
        if (scEl) scEl.textContent = '🔨 ' + this.score;

        var fill = document.getElementById('energy-fill');
        var prog = Math.min(100, (this.score % 120) / 1.2);
        if (fill) fill.style.width = (this.feverLeft > 0 ? 100 : prog) + '%';

        if (h.kind === 'crown') {
          window.CONCERT_AUDIO.playCelebration('celesta');
          FX.popupText(sx, sy, '👑 皇冠暴击 +30! COMBO x' + this.combo, '#ffe066');
          this._spawnStars(h.x, 0.25, h.z, 0xffe066, 12);
        } else if (h.kind === 'dj') {
          window.CONCERT_AUDIO.playMelodyStep('marimba', 1.0);
          this.startFever('🎧 敲中 DJ 鼠！5 秒狂欢齐冒头开启');
          FX.popupText(sx, sy, '🎧 FEVER 狂欢!', '#72f6ff');
          this._spawnStars(h.x, 0.25, h.z, 0x72f6ff, 12);
        } else {
          window.CONCERT_AUDIO.playMelodyStep('marimba', 0.94);
          var label = this.combo >= 3 ? ('+' + pts + ' ♪ COMBO x' + this.combo + '!') : ('+' + pts + ' ♪');
          FX.popupText(sx, sy, label, '#ff85c0');
          this._spawnStars(h.x, 0.24, h.z, CANDY_COLS[idx], 8);
        }
      } else {
        // 敲到空洞也有清脆软萌木鱼声，零挫败感
        window.CONCERT_AUDIO.playDrum('tom', 0.35);
      }
    },

    _spawnStars: function (x, y, z, hex, count) {
      for (var i = 0; i < count; i++) {
        if (this.fxList.length > 80) break;
        var mat = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffffff : hex, transparent: true, opacity: 0.95 });
        var m = new THREE.Mesh(this.starGeo, mat);
        m.position.set(x, y, z);
        var a = Math.random() * Math.PI * 2;
        var spd = 0.5 + Math.random() * 1.0;
        this.fxGroup.add(m);
        this.fxList.push({
          mesh: m, mat: mat,
          vx: Math.cos(a) * spd,
          vy: 0.6 + Math.random() * 0.8,
          vz: Math.sin(a) * spd,
          life: 0, maxLife: 0.6 + Math.random() * 0.3
        });
      }
    },

    tick: function (t, dtMs) {
      var dt = Math.min(0.05, (dtMs || 16) / 1000);
      this.time += dt;
      var micE = window.CONCERT_MIC.smoothEnergy || 0;

      if (this.feverLeft > 0) {
        this.feverLeft = Math.max(0, this.feverLeft - dt);
        var lbl = document.getElementById('mole-energy-label');
        if (lbl) lbl.textContent = this.feverLeft > 0 ? ('🔥 FEVER ' + this.feverLeft.toFixed(1) + 's') : '🌟 狂欢蓄能';
      }

      // 自动随机冒头节奏
      var interval = this.feverLeft > 0 ? 0.34 : Math.max(0.45, 0.92 - micE * 0.4);
      this.spawnTimer += dt;
      if (this.spawnTimer >= interval) {
        this.spawnTimer = 0;
        var hidden = [];
        for (var i = 0; i < this.holes.length; i++) {
          if (this.holes[i].state === 'hidden') hidden.push(i);
        }
        if (hidden.length) {
          var pick = hidden[Math.floor(Math.random() * hidden.length)];
          this._popHole(pick);
        }
      }

      // 魔法星锤挥击回弹
      if (this.malletAnim > 0.01) {
        this.malletAnim = Math.max(0, this.malletAnim - dt * 4.5);
        var swing = Math.sin(this.malletAnim * Math.PI);
        this.malletPivot.rotation.z = swing * 0.85 - 0.25;
        this.malletPivot.position.y = 0.24 + (1 - swing) * 0.14;
        if (this.malletAnim <= 0.02) this.malletPivot.visible = false;
      }

      // 更新 6 只音符地鼠升降与 Q 弹形变
      for (var k = 0; k < this.holes.length; k++) {
        var h = this.holes[k];
        h.flash *= Math.exp(-dt * 8);
        h.flashMat.opacity = h.flash * 0.85;

        if (h.state === 'up') {
          h.y += (0.02 - h.y) * Math.min(1, dt * 14);
          h.mole.position.y = h.y;
          h.mole.rotation.y = Math.sin(this.time * 4.5 + k) * 0.24;
          var breathe = 1 + Math.sin(this.time * 8 + k) * 0.04;
          h.mole.scale.set(1 / breathe, breathe, 1 / breathe);
          h.stayTimer -= dt;
          if (h.stayTimer <= 0) {
            h.state = 'sinking';
          }
        } else if (h.state === 'sinking') {
          h.y += (-0.36 - h.y) * Math.min(1, dt * 10);
          h.mole.position.y = h.y;
          if (h.y < -0.31) {
            h.state = 'hidden';
            h.mole.visible = false;
          }
        } else if (h.state === 'bonked') {
          // 被锤中 Q 弹压扁 + 眩晕小星星飞转
          h.mole.scale.set(1.38, 0.46, 1.38);
          h.mole.position.y = 0.0;
          h.dizzyRing.rotation.y += dt * 14;
          h.bonkTimer -= dt;
          if (h.bonkTimer <= 0) {
            h.state = 'sinking';
          }
        }
      }

      // 粒子更新
      for (var p = this.fxList.length - 1; p >= 0; p--) {
        var pt = this.fxList[p];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          this.fxGroup.remove(pt.mesh);
          pt.mat.dispose();
          this.fxList.splice(p, 1);
          continue;
        }
        var pr = pt.life / pt.maxLife;
        pt.vy -= 2.2 * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.mesh.rotation.z += dt * 6;
        pt.mesh.scale.setScalar(1 - pr * 0.7);
        pt.mat.opacity = 1 - pr;
      }
    }
  });
})();
