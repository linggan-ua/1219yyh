/**
 * 《宇宙八音盒 · 16 拍星环共创》双端实时 Web Audio 合成引擎
 * - 100% 玩法决定音乐：绝不偷播预设旋律！
 * - 16 拍（4 小节 × 4 拍）× 4 圈乐器环：
 *     ring 0 (最内圈 · 金) : BASS    — 浑厚低音贝斯/大提琴根音
 *     ring 1 (中内圈 · 紫) : STRINGS — 温暖交响弦乐和声
 *     ring 2 (中外圈 · 青) : PIANO   — 清澈水晶钢琴旋律
 *     ring 3 (最外圈 · 粉) : BELL    — 高八度璀璨星光风铃
 * - 支持三种高级调式实时无缝切换（星海卡农 D Major / 晨曦颂 C Major / 深空秘境 B Minor），任意摆放 100% 和谐悦耳！
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  var RINGS = [
    { id: 0, key: 'bass',    name: '低音贝斯', en: 'BASS',    color: '#ffd479' },
    { id: 1, key: 'strings', name: '交响弦乐', en: 'STRINGS', color: '#a78bfa' },
    { id: 2, key: 'piano',   name: '水晶钢琴', en: 'PIANO',   color: '#3bf0ff' },
    { id: 3, key: 'bell',    name: '星光风铃', en: 'BELL',    color: '#ff4fa3' }
  ];

  // 3 套音乐会级 4 小节和声进行（每 4 拍 1 个和弦，每拍 4 个乐器环精确分配和弦内和谐音高）
  var SCALES = {
    canon: {
      id: 'canon',
      name: '星海卡农 · D大调',
      // 每 4 拍：D -> A -> Bm -> G
      chords: [
        { bass: 50, strings: [62, 66, 69], piano: [74, 78, 81, 76], bell: [86, 81, 88, 90] },
        { bass: 45, strings: [57, 61, 64], piano: [73, 76, 81, 76], bell: [85, 88, 81, 88] },
        { bass: 47, strings: [59, 62, 66], piano: [71, 74, 78, 81], bell: [83, 86, 90, 86] },
        { bass: 43, strings: [55, 59, 62], piano: [74, 79, 83, 78], bell: [86, 91, 88, 86] }
      ]
    },
    dawn: {
      id: 'dawn',
      name: '晨曦颂 · C大调',
      // 每 4 拍：C -> G -> Am -> F
      chords: [
        { bass: 48, strings: [60, 64, 67], piano: [72, 76, 79, 74], bell: [84, 88, 91, 86] },
        { bass: 43, strings: [55, 59, 62], piano: [71, 74, 79, 76], bell: [83, 86, 91, 88] },
        { bass: 45, strings: [57, 60, 64], piano: [72, 76, 81, 79], bell: [84, 88, 93, 91] },
        { bass: 41, strings: [53, 57, 60], piano: [72, 77, 81, 76], bell: [84, 89, 93, 88] }
      ]
    },
    nebula: {
      id: 'nebula',
      name: '深空秘境 · B小调',
      // 每 4 拍：Bm -> G -> D -> F#m
      chords: [
        { bass: 47, strings: [59, 62, 66], piano: [71, 74, 78, 81], bell: [83, 86, 90, 93] },
        { bass: 43, strings: [55, 59, 62], piano: [71, 74, 79, 78], bell: [83, 86, 91, 90] },
        { bass: 50, strings: [62, 66, 69], piano: [74, 78, 81, 76], bell: [86, 90, 93, 88] },
        { bass: 42, strings: [54, 57, 61], piano: [73, 76, 81, 78], bell: [85, 88, 93, 90] }
      ]
    }
  };

  function getNoteMidi(scaleKey, step, ring) {
    var sc = SCALES[scaleKey] || SCALES.canon;
    var bar = Math.floor((step % 16) / 4);
    var inBar = step % 4;
    var ch = sc.chords[bar];
    if (ring === 0) return ch.bass;
    if (ring === 1) return ch.strings[inBar % ch.strings.length];
    if (ring === 2) return ch.piano[inBar % ch.piano.length];
    return ch.bell[inBar % ch.bell.length];
  }

  function createHallReverb(ctx, dest, wetGain) {
    var dL = ctx.createDelay(1.0);
    var dR = ctx.createDelay(1.0);
    dL.delayTime.value = 0.265;
    dR.delayTime.value = 0.398;

    var fbL = ctx.createGain();
    var fbR = ctx.createGain();
    fbL.gain.value = 0.42;
    fbR.gain.value = 0.38;

    var damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2800;

    var wet = ctx.createGain();
    wet.gain.value = wetGain;

    var send = ctx.createGain();
    send.gain.value = 1.0;

    send.connect(damp);
    damp.connect(dL);
    dL.connect(fbL);
    fbL.connect(dR);
    dR.connect(fbR);
    fbR.connect(dL);
    dL.connect(wet);
    dR.connect(wet);
    wet.connect(dest);
    return send;
  }

  /** ==================== 大屏主音响：4 乐器实时演奏引擎 ==================== */
  function createStageSynth() {
    var ctx = null;
    var master = null;
    var bus = null;
    var reverb = null;
    var muted = false;

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 4;

        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.94;
        comp.connect(master);
        master.connect(ctx.destination);

        bus = ctx.createGain();
        bus.gain.value = 0.88;
        bus.connect(comp);

        reverb = createHallReverb(ctx, comp, 0.36);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    /** 极轻的宇宙底拍脉冲（空盘时几乎寂静，仅给全场一个优雅的节拍呼吸参照） */
    function playHeartbeat(isDownbeat) {
      if (!ctx || muted) return;
      var now = ctx.currentTime;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(isDownbeat ? 92 : 68, now);
      o.frequency.exponentialRampToValueAtTime(38, now + 0.08);
      g.gain.setValueAtTime(isDownbeat ? 0.09 : 0.035, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      o.connect(g); g.connect(bus);
      o.start(now); o.stop(now + 0.16);
    }

    /** 实时演奏指定星环上的某个乐器声部（count = 该格被多少位观众共同点亮，决定音量与厚度！） */
    function playRingVoice(scaleKey, step, ring, count, stepSec) {
      if (!ctx || muted || count <= 0) return;
      var now = ctx.currentTime;
      var midi = getNoteMidi(scaleKey, step, ring);
      var freq = mtof(midi);
      // 多人共点同一格时，音色更饱满但对数压缩绝不爆音
      var intensity = Math.min(1.4, 0.72 + Math.log(count + 1) * 0.35);

      if (ring === 0) {
        // 0: BASS 浑厚低音贝斯/大提琴
        var o = ctx.createOscillator();
        var oSub = ctx.createOscillator();
        o.type = 'sawtooth';
        oSub.type = 'sine';
        o.frequency.setValueAtTime(freq, now);
        oSub.frequency.setValueAtTime(freq * 0.5, now);

        var flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.Q.value = 2.4;
        flt.frequency.setValueAtTime(680 * intensity, now);
        flt.frequency.exponentialRampToValueAtTime(160, now + stepSec * 1.8);

        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.24 * intensity, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + stepSec * 2.1);

        o.connect(flt);
        oSub.connect(flt);
        flt.connect(g);
        g.connect(bus);
        o.start(now); o.stop(now + stepSec * 2.2);
        oSub.start(now); oSub.stop(now + stepSec * 2.2);

      } else if (ring === 1) {
        // 1: STRINGS 温暖双失谐交响弦乐长音
        var fltS = ctx.createBiquadFilter();
        fltS.type = 'lowpass';
        fltS.frequency.setValueAtTime(2200, now);
        fltS.frequency.exponentialRampToValueAtTime(900, now + stepSec * 3.0);

        var gS = ctx.createGain();
        var durS = stepSec * 3.2;
        gS.gain.setValueAtTime(0.0001, now);
        gS.gain.linearRampToValueAtTime(0.14 * intensity, now + 0.12);
        gS.gain.setValueAtTime(0.11 * intensity, now + durS * 0.65);
        gS.gain.exponentialRampToValueAtTime(0.0001, now + durS);

        fltS.connect(gS);
        gS.connect(bus);
        gS.connect(reverb);

        var dets = [-8, 0, 8];
        for (var i = 0; i < dets.length; i++) {
          var os = ctx.createOscillator();
          os.type = i === 1 ? 'triangle' : 'sawtooth';
          os.frequency.setValueAtTime(freq, now);
          os.detune.setValueAtTime(dets[i], now);
          os.connect(fltS);
          os.start(now);
          os.stop(now + durS + 0.05);
        }

      } else if (ring === 2) {
        // 2: PIANO 清澈立体声水晶大钢琴
        var op1 = ctx.createOscillator();
        var op2 = ctx.createOscillator();
        op1.type = 'triangle';
        op2.type = 'sine';
        op1.frequency.setValueAtTime(freq, now);
        op2.frequency.setValueAtTime(freq * 2, now);

        var gp2 = ctx.createGain();
        gp2.gain.value = 0.28;

        var gP = ctx.createGain();
        var durP = Math.max(0.7, stepSec * 2.6);
        gP.gain.setValueAtTime(0.0001, now);
        gP.gain.linearRampToValueAtTime(0.22 * intensity, now + 0.008);
        gP.gain.exponentialRampToValueAtTime(0.0001, now + durP);

        op1.connect(gP);
        op2.connect(gp2); gp2.connect(gP);
        gP.connect(bus);
        gP.connect(reverb);

        op1.start(now); op1.stop(now + durP + 0.04);
        op2.start(now); op2.stop(now + durP + 0.04);

      } else {
        // 3: BELL 高八度星光风铃 / 钢片琴
        var ob1 = ctx.createOscillator();
        var ob2 = ctx.createOscillator();
        ob1.type = 'sine';
        ob2.type = 'sine';
        ob1.frequency.setValueAtTime(freq, now);
        ob2.frequency.setValueAtTime(freq * 2.0, now);

        var gb2 = ctx.createGain();
        gb2.gain.value = 0.22;

        var gB = ctx.createGain();
        var durB = Math.max(0.85, stepSec * 3.0);
        gB.gain.setValueAtTime(0.0001, now);
        gB.gain.linearRampToValueAtTime(0.16 * intensity, now + 0.006);
        gB.gain.exponentialRampToValueAtTime(0.0001, now + durB);

        ob1.connect(gB);
        ob2.connect(gb2); gb2.connect(gB);
        gB.connect(bus);
        gB.connect(reverb);

        ob1.start(now); ob1.stop(now + durB + 0.04);
        ob2.start(now); ob2.stop(now + durB + 0.04);
      }
    }

    return {
      init: init,
      playHeartbeat: playHeartbeat,
      playRingVoice: playRingVoice,
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.94, ctx.currentTime, 0.03);
      },
      isMuted: function () { return muted; }
    };
  }

  /** ==================== 观众手机端：个人星石共振发声器（纯净和谐无杂音） ==================== */
  function createPhoneSynth() {
    var ctx = null;
    var master = null;
    var reverb = null;
    var muted = false;
    var unlocked = false;

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.88;
        master.connect(ctx.destination);
        reverb = createHallReverb(ctx, master, 0.42);
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        ctx.resume().catch(function () {});
      }
      if (!unlocked && ctx) {
        try {
          var b = ctx.createBuffer(1, 1, 22050);
          var s = ctx.createBufferSource();
          s.buffer = b;
          s.connect(ctx.destination);
          s.start(0);
          unlocked = true;
        } catch (e) {}
      }
      return ctx;
    }

    /** 指针扫过观众自己的宝石（或刚放下宝石试听）时，手机发出清澈对应的乐器回声 */
    function playGemEcho(scaleKey, step, ring, isPreview) {
      if (!init() || muted) return;
      var now = ctx.currentTime;
      var midi = getNoteMidi(scaleKey, step, ring);
      // 手机扬声器对超低频响应弱，低音环在手机端自动抬高一个八度确保清脆好听
      var freq = mtof(ring === 0 ? midi + 12 : midi);
      var vol = isPreview ? 0.16 : 0.26;
      var dur = ring === 1 ? 1.25 : 0.95;

      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      o1.type = ring === 3 ? 'sine' : 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);
      o2.frequency.setValueAtTime(freq * 2, now);

      var g2 = ctx.createGain();
      g2.gain.value = ring === 3 ? 0.30 : 0.18;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + (ring === 1 ? 0.06 : 0.01));
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      o1.connect(g);
      o2.connect(g2); g2.connect(g);
      g.connect(master);
      g.connect(reverb);

      o1.start(now); o1.stop(now + dur + 0.04);
      o2.start(now); o2.stop(now + dur + 0.04);
    }

    return {
      init: init,
      playGemEcho: playGemEcho,
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.88, ctx.currentTime, 0.03);
      },
      isMuted: function () { return muted; }
    };
  }

  window.ORBIT_AUDIO = {
    RINGS: RINGS,
    SCALES: SCALES,
    getNoteMidi: getNoteMidi,
    createStageSynth: createStageSynth,
    createPhoneSynth: createPhoneSynth
  };
})();
