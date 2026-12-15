/**
 * 《音浪星树》双端和谐音乐合成引擎（100% Web Audio API 实时合成）
 * - 全场统一锁定在温暖宏大的 D 大调星海卡农进行 (D - A - Bm - F#m - G - D - G - A, 108 BPM)
 * - 大屏端 (createStageAudio)：随全场唤醒度 (0% -> 100%) 无缝解锁 4 层交响编曲：
 *     Stage I   (0-25%) : 沉睡微风（空灵和弦 Pad + 轻柔脉冲）
 *     Stage II  (25-55%): 钢琴初醒（加入水晶钢琴琶音 + 温暖大提琴低音）
 *     Stage III (55-85%): 弦乐织梦（加入宽广弦乐主旋律 + 柔和律动鼓）
 *     Stage IV  (85-100%): 生命绽放（全编制史诗高潮 + 高八度星光主奏）
 * - 手机端 (createPhoneAudio)：零鼓点、零杂音，只发出与大屏当前和弦 100% 和谐的纯净水晶竖琴 / 星铃泛音！
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // D 大调纯净五声音阶（任意多台手机同时触发任意轨道都 100% 和谐悦耳、绝不刺耳！）
  var PENTA_MIDIS = [74, 76, 78, 81, 83]; // D5, E5, F#5, A5, B5
  var PENTA_NAMES = ['D5', 'E5', 'F#5', 'A5', 'B5'];

  // 8 小节循环星海卡农和弦
  var CHORDS = [
    [50, 62, 66, 69], // D
    [45, 57, 61, 64], // A
    [47, 59, 62, 66], // Bm
    [42, 54, 57, 61], // F#m
    [43, 55, 59, 62], // G
    [50, 62, 66, 69], // D
    [43, 55, 59, 62], // G
    [45, 57, 61, 64]  // A
  ];

  // 大屏交响主旋律（每小节 8 个八分音符）
  var MELODY = [
    [78, 0, 0, 0, 76, 0, 74, 0],
    [73, 0, 0, 0, 76, 0, 81, 0],
    [78, 0, 74, 0, 71, 0, 74, 0],
    [73, 0, 69, 0, 73, 0, 76, 0],
    [74, 0, 78, 0, 81, 0, 79, 0],
    [78, 0, 74, 0, 81, 0, 86, 0],
    [83, 0, 79, 0, 74, 0, 79, 0],
    [81, 0, 76, 0, 73, 0, 81, 0]
  ];

  function createReverbDelay(ctx, dest, wetVal) {
    var dL = ctx.createDelay(1.0);
    var dR = ctx.createDelay(1.0);
    dL.delayTime.value = 0.278;
    dR.delayTime.value = 0.416;

    var fbL = ctx.createGain();
    var fbR = ctx.createGain();
    fbL.gain.value = 0.40;
    fbR.gain.value = 0.38;

    var damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2600;

    var wet = ctx.createGain();
    wet.gain.value = wetVal;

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

  /** ==================== 舞台大屏主音响引擎 ==================== */
  function createStageAudio() {
    var ctx = null;
    var master = null;
    var bus = null;
    var delaySend = null;
    var noiseBuf = null;
    var muted = false;
    var running = false;
    var timer = null;
    var energy = 0.08; // 0.0 ~ 1.0 (对应唤醒度 0% ~ 100%)
    var stepIdx = 0;
    var nextTime = 0;
    var bpm = 108;
    var stepDur = (60 / bpm) * 0.5;
    var lastChimeAt = 0;

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;

        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.92;
        comp.connect(master);
        master.connect(ctx.destination);

        bus = ctx.createGain();
        bus.gain.value = 0.85;
        bus.connect(comp);

        delaySend = createReverbDelay(ctx, comp, 0.34);

        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    function synthPad(chord, t, dur, vol) {
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(900 + energy * 1800, t);
      flt.frequency.exponentialRampToValueAtTime(580 + energy * 700, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.35);
      g.gain.setValueAtTime(vol * 0.85, t + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g);
      g.connect(bus);
      g.connect(delaySend);

      for (var i = 1; i < chord.length; i++) {
        var o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(mtof(chord[i]), t);
        o.detune.setValueAtTime((i - 2) * 6, t);
        o.connect(flt);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }

    function synthPiano(freq, t, dur, vol) {
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);
      o2.frequency.setValueAtTime(freq * 2, t);

      var g2 = ctx.createGain();
      g2.gain.value = 0.24;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o1.connect(g);
      o2.connect(g2);
      g2.connect(g);
      g.connect(bus);
      g.connect(delaySend);

      o1.start(t); o1.stop(t + dur + 0.03);
      o2.start(t); o2.stop(t + dur + 0.03);
    }

    function synthBass(freq, t, dur, vol) {
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, t);
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(420 + energy * 520, t);
      flt.frequency.exponentialRampToValueAtTime(140, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(flt); flt.connect(g); g.connect(bus);
      o.start(t); o.stop(t + dur + 0.03);
    }

    function synthLead(freq, t, dur, vol, bloom) {
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(bloom ? 4800 : 2800, t);
      flt.frequency.exponentialRampToValueAtTime(1100, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.04);
      g.gain.setValueAtTime(vol * 0.8, t + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g); g.connect(bus); g.connect(delaySend);

      var dets = bloom ? [-9, 0, 9] : [-6, 6];
      for (var i = 0; i < dets.length; i++) {
        var o = ctx.createOscillator();
        o.type = bloom ? 'sawtooth' : 'triangle';
        o.frequency.setValueAtTime(freq, t);
        o.detune.setValueAtTime(dets[i], t);
        o.connect(flt);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }

    function synthPulseKick(t, vol) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(126, t);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      o.connect(g); g.connect(bus);
      o.start(t); o.stop(t + 0.26);
    }

    function synthHat(t, vol) {
      if (!noiseBuf) return;
      var n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 6500;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      n.connect(flt); flt.connect(g); g.connect(bus);
      n.start(t); n.stop(t + 0.06);
    }

    function renderStep(idx, t) {
      var bar = Math.floor(idx / 8) % CHORDS.length;
      var inBar = idx % 8;
      var chord = CHORDS[bar];
      var e = energy;

      // Stage I (0%+): 温暖星海和弦铺底
      if (inBar === 0) {
        synthPad(chord, t, stepDur * 8.2, 0.08 + e * 0.08);
      }

      // Stage II (25%+): 清透大钢琴琶音 + 温暖大提琴低音
      if (e >= 0.22) {
        var k2 = Math.min(1, (e - 0.22) / 0.25);
        var arpNote = chord[1 + (inBar % 3)] + (inBar >= 4 ? 12 : 0);
        synthPiano(mtof(arpNote), t, stepDur * 2.2, 0.065 * k2 + 0.03);
        if (inBar === 0 || inBar === 4) {
          synthBass(mtof(chord[0]), t, stepDur * 3.6, 0.14 * k2);
        }
      }

      // Stage III (55%+): 交响弦乐主旋律 + 柔和律动鼓
      if (e >= 0.52) {
        var k3 = Math.min(1, (e - 0.52) / 0.25);
        var melMidi = MELODY[bar][inBar];
        if (melMidi > 0) {
          synthLead(mtof(melMidi), t, stepDur * 2.4, 0.13 * k3, e >= 0.85);
        }
        if (inBar % 2 === 0) synthPulseKick(t, 0.22 * k3 + (e >= 0.85 ? 0.10 : 0));
        if (inBar % 2 === 1) synthHat(t, 0.045 * k3);
      }

      // Stage IV (85%+): 生命绽放高八度星光闪烁主奏
      if (e >= 0.85) {
        var melHi = MELODY[bar][inBar];
        if (melHi > 0) {
          synthPiano(mtof(melHi + 12), t, stepDur * 2.6, 0.11);
        }
      }
    }

    function tick() {
      if (!running || !ctx) return;
      while (nextTime < ctx.currentTime + 0.16) {
        renderStep(stepIdx, nextTime);
        stepIdx++;
        nextTime += stepDur;
      }
    }

    return {
      start: function () {
        if (!init()) return;
        if (running) return;
        running = true;
        stepIdx = 0;
        nextTime = ctx.currentTime + 0.06;
        tick();
        timer = setInterval(tick, 32);
      },
      setEnergy: function (val) {
        energy = Math.max(0, Math.min(1, val));
      },
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.92, ctx.currentTime, 0.04);
      },
      isMuted: function () { return muted; },
      /** 观众光弹命中大屏星树时叠加柔和星尘共鸣（带防爆音限流） */
      playImpactChime: function (laneIdx) {
        if (!ctx || muted) return;
        var now = ctx.currentTime;
        if (now - lastChimeAt < 0.07) return;
        lastChimeAt = now;
        var midi = PENTA_MIDIS[(laneIdx || 0) % PENTA_MIDIS.length] + (energy > 0.82 ? 12 : 0);
        synthPiano(mtof(midi), now, 0.75, 0.085);
      }
    };
  }

  /** ==================== 观众手机端纯净星光发声器（零鼓点、绝无杂音） ==================== */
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
        master.gain.value = muted ? 0.0001 : 0.88;
        master.connect(ctx.destination);
        delaySend = createReverbDelay(ctx, master, 0.42);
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
      PENTA_NAMES: PENTA_NAMES,
      init: init,
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.88, ctx.currentTime, 0.03);
      },
      isMuted: function () { return muted; },
      /** 手机向上发射光弹时奏响清澈水晶竖琴/星铃乐音 */
      playShootNote: function (laneIdx, bloomMode) {
        if (!init() || muted) return;
        var now = ctx.currentTime;
        var midi = PENTA_MIDIS[(laneIdx || 0) % PENTA_MIDIS.length];
        var freq = mtof(midi);

        // 主水晶竖琴基音
        var o1 = ctx.createOscillator();
        o1.type = 'triangle';
        o1.frequency.setValueAtTime(freq, now);

        // 空灵泛音
        var o2 = ctx.createOscillator();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(freq * 2, now);
        var g2 = ctx.createGain();
        g2.gain.value = bloomMode ? 0.34 : 0.18;

        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.28, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

        o1.connect(g);
        o2.connect(g2);
        g2.connect(g);
        g.connect(master);
        g.connect(delaySend);

        o1.start(now); o1.stop(now + 1.40);
        o2.start(now); o2.stop(now + 1.40);

        // 100% 绽放状态时附赠一丝高八度星尘余音
        if (bloomMode) {
          var o3 = ctx.createOscillator();
          var g3 = ctx.createGain();
          o3.type = 'sine';
          o3.frequency.setValueAtTime(freq * 3, now + 0.04);
          g3.gain.setValueAtTime(0.0001, now + 0.04);
          g3.gain.linearRampToValueAtTime(0.08, now + 0.06);
          g3.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
          o3.connect(g3); g3.connect(delaySend);
          o3.start(now + 0.04); o3.stop(now + 0.95);
        }
      }
    };
  }

  window.TREE_AUDIO = {
    PENTA_NAMES: PENTA_NAMES,
    createStageAudio: createStageAudio,
    createPhoneAudio: createPhoneAudio
  };
})();
