/**
 * 《全场琴弦弹珠场 · STRINGS OF TIME》双端物理声学引擎
 * - 零预设主旋律：所有乐音 100% 由大屏能量球撞击观众琴弦实时触发！
 * - 弦长决定音高：短弦 = 清脆高音，长弦 = 醇厚低音，严格吸附纯净五声音阶，几百台手机同时接力 100% 和谐绝无杂音
 * - 支持 3 种乐器音色：harp(水晶竖琴) / piano(星空钢琴) / celesta(空灵星铃)
 * - 支持 3 种音乐会调式：bright(D大调星海) / dream(G梦幻里底亚) / night(Bm深邃夜曲)
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function midiToName(midi) {
    return NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
  }

  // 三种绝美和谐调式（各 10 个音高，从低音长弦到高音短弦平滑映射）
  var SCALES = {
    bright: {
      name: 'D大调 · 星海晨光',
      midis: [62, 64, 66, 69, 71, 74, 76, 78, 81, 83], // D4..B5 五声音阶
      padChords: [
        [50, 62, 66, 69],
        [45, 57, 62, 64],
        [47, 59, 62, 66],
        [43, 55, 59, 62]
      ]
    },
    dream: {
      name: 'G调 · 极光梦境',
      midis: [55, 57, 59, 62, 64, 67, 69, 71, 74, 76], // G3..E5
      padChords: [
        [43, 55, 59, 62],
        [48, 60, 64, 67],
        [45, 57, 60, 64],
        [50, 62, 66, 69]
      ]
    },
    night: {
      name: 'Bm · 深空夜曲',
      midis: [59, 62, 64, 66, 69, 71, 74, 76, 78, 81], // B3..A5
      padChords: [
        [47, 59, 62, 66],
        [43, 55, 59, 62],
        [42, 54, 57, 61],
        [45, 57, 61, 64]
      ]
    }
  };

  /** 将归一化弦长 lenNorm (0.0 最短 ~ 1.0 最长) 映射到调式音高 (短弦高音、长弦低音) */
  function lengthToMidi(lenNorm, scaleKey) {
    var sc = SCALES[scaleKey] || SCALES.bright;
    var clamped = Math.max(0, Math.min(1, lenNorm));
    var idx = Math.round((1 - clamped) * (sc.midis.length - 1));
    return sc.midis[idx];
  }

  function createReverb(ctx, dest, wetGain) {
    var dL = ctx.createDelay(1.0);
    var dR = ctx.createDelay(1.0);
    dL.delayTime.value = 0.29;
    dR.delayTime.value = 0.43;

    var fbL = ctx.createGain();
    var fbR = ctx.createGain();
    fbL.gain.value = 0.42;
    fbR.gain.value = 0.39;

    var damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2700;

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

  /** 统一高品质单音合成器（支持竖琴 / 钢琴 / 星铃，连撞次数越多泛音越璀璨） */
  function playPluckVoice(ctx, dest, delaySend, midi, instrument, velocity, combo) {
    var now = ctx.currentTime;
    var freq = mtof(midi);
    var vel = Math.max(0.25, Math.min(1.0, velocity || 0.75));
    var inst = instrument || 'harp';

    if (inst === 'piano') {
      // 星空钢琴：温润基音 + 清晰锤击二次谐波 + 自然衰减
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);
      o2.frequency.setValueAtTime(freq * 2, now);

      var g2 = ctx.createGain();
      g2.gain.value = 0.28;

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(3400, now);
      flt.frequency.exponentialRampToValueAtTime(900, now + 1.4);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.26 * vel, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.65);

      o1.connect(flt);
      o2.connect(g2); g2.connect(flt);
      flt.connect(g);
      g.connect(dest);
      g.connect(delaySend);

      o1.start(now); o1.stop(now + 1.7);
      o2.start(now); o2.stop(now + 1.7);
    } else if (inst === 'celesta') {
      // 空灵星铃：高八度纯净钟铃 + 闪烁三次泛音
      var c1 = ctx.createOscillator();
      var c2 = ctx.createOscillator();
      c1.type = 'sine';
      c2.type = 'sine';
      c1.frequency.setValueAtTime(freq * 2, now);
      c2.frequency.setValueAtTime(freq * 4, now);

      var cg2 = ctx.createGain();
      cg2.gain.value = 0.16;

      var cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, now);
      cg.gain.linearRampToValueAtTime(0.20 * vel, now + 0.006);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

      c1.connect(cg);
      c2.connect(cg2); cg2.connect(cg);
      cg.connect(dest);
      cg.connect(delaySend);

      c1.start(now); c1.stop(now + 1.5);
      c2.start(now); c2.stop(now + 1.5);
    } else {
      // 默认水晶竖琴：双失谐柔和拨弦，温暖且极其耐听
      var fltH = ctx.createBiquadFilter();
      fltH.type = 'lowpass';
      fltH.frequency.setValueAtTime(2800 + (combo || 0) * 320, now);
      fltH.frequency.exponentialRampToValueAtTime(750, now + 1.35);

      var gh = ctx.createGain();
      gh.gain.setValueAtTime(0.0001, now);
      gh.gain.linearRampToValueAtTime(0.25 * vel, now + 0.01);
      gh.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);

      fltH.connect(gh);
      gh.connect(dest);
      gh.connect(delaySend);

      var dets = [-5, 5];
      for (var i = 0; i < dets.length; i++) {
        var oh = ctx.createOscillator();
        oh.type = 'triangle';
        oh.frequency.setValueAtTime(freq, now);
        oh.detune.setValueAtTime(dets[i], now);
        oh.connect(fltH);
        oh.start(now);
        oh.stop(now + 1.6);
      }
    }

    // 连锁弹射 >= 3 次时额外点亮一缕高八度星光泛音！
    if (combo >= 3) {
      var sh = ctx.createOscillator();
      var sg = ctx.createGain();
      sh.type = 'sine';
      sh.frequency.setValueAtTime(freq * 2, now + 0.02);
      sg.gain.setValueAtTime(0.0001, now + 0.02);
      sg.gain.linearRampToValueAtTime(0.09 * vel, now + 0.04);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
      sh.connect(sg);
      sg.connect(delaySend);
      sh.start(now + 0.02);
      sh.stop(now + 0.95);
    }
  }

  /** ==================== 大屏端主音响引擎（极轻环境星海底铺 + 碰撞实时发声） ==================== */
  function createStageAudio() {
    var ctx = null;
    var master = null;
    var bus = null;
    var delaySend = null;
    var muted = false;
    var scaleKey = 'bright';
    var padTimer = null;
    var chordIdx = 0;
    var lastHitAt = 0;

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -13;
        comp.ratio.value = 4;

        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.92;
        comp.connect(master);
        master.connect(ctx.destination);

        bus = ctx.createGain();
        bus.gain.value = 0.88;
        bus.connect(comp);

        delaySend = createReverb(ctx, comp, 0.36);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    /** 极轻柔的深空星海低音呼吸 Pad（仅提供调性空间感，绝不抢占玩家撞出的主旋律） */
    function playAmbientChord() {
      if (!ctx || muted) return;
      var sc = SCALES[scaleKey] || SCALES.bright;
      var chord = sc.padChords[chordIdx % sc.padChords.length];
      chordIdx++;
      var now = ctx.currentTime;
      var dur = 6.2;

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(520, now);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.055, now + 1.6);
      g.gain.setValueAtTime(0.048, now + dur - 1.6);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      flt.connect(g);
      g.connect(bus);
      g.connect(delaySend);

      for (var i = 0; i < chord.length; i++) {
        var o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(mtof(chord[i]), now);
        o.connect(flt);
        o.start(now);
        o.stop(now + dur + 0.1);
      }
    }

    return {
      start: function () {
        if (!init()) return;
        if (!padTimer) {
          playAmbientChord();
          padTimer = setInterval(playAmbientChord, 5800);
        }
      },
      setScale: function (key) {
        if (SCALES[key]) scaleKey = key;
      },
      getScale: function () { return scaleKey; },
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.92, ctx.currentTime, 0.04);
      },
      isMuted: function () { return muted; },
      playCollision: function (midi, instrument, velocity, combo) {
        if (!ctx || muted) return;
        var now = ctx.currentTime;
        if (now - lastHitAt < 0.035) return; // 微秒级防爆音保护
        lastHitAt = now;
        playPluckVoice(ctx, bus, delaySend, midi, instrument, velocity, combo);
      }
    };
  }

  /** ==================== 观众手机端发声器（大屏撞到你的弦时同步在手机响起！） ==================== */
  function createPhoneAudio() {
    var ctx = null;
    var master = null;
    var delaySend = null;
    var muted = false;
    var unlocked = false;

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.92;
        master.connect(ctx.destination);
        delaySend = createReverb(ctx, master, 0.40);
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

    return {
      init: init,
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.92, ctx.currentTime, 0.03);
      },
      isMuted: function () { return muted; },
      playNote: function (midi, instrument, velocity, combo) {
        if (!init() || muted) return;
        playPluckVoice(ctx, master, delaySend, midi, instrument, velocity, combo);
      }
    };
  }

  window.STRING_AUDIO = {
    SCALES: SCALES,
    midiToName: midiToName,
    lengthToMidi: lengthToMidi,
    createStageAudio: createStageAudio,
    createPhoneAudio: createPhoneAudio
  };
})();
