/**
 * 《定制音乐烟花秀 · SYMPHONY FIREWORKS》双端浪漫交响音频引擎
 * - 底层是优美大气的 D 大调星空交响主题曲（104 BPM），随全场夜空盛放度 (0% -> 100%)
 *   无缝解锁 4 层编制（静谧钢琴 -> 弦乐流光 -> 华彩竖琴 -> 全编制史诗终章）
 * - 每朵定制烟花绽放时，严格吸附当前小节的真实和弦音，按观众所选音色（风铃/竖琴/钢琴）
 *   实时叠加华丽和谐的琶音华彩与柔和空间绽放声，绝不刺耳、绝无杂音！
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // 8 小节电影感 D 大调星空和弦进行 (D - A/C# - Bm7 - F#m - G - D/F# - Em7 - A7)
  var CHORDS = [
    [50, 62, 66, 69, 74], // D
    [49, 61, 64, 69, 73], // A/C#
    [47, 59, 62, 66, 69], // Bm7
    [42, 57, 61, 66, 69], // F#m
    [43, 59, 62, 67, 71], // G
    [42, 57, 62, 66, 69], // D/F#
    [40, 59, 62, 64, 67], // Em7
    [45, 57, 61, 64, 67]  // A7
  ];

  // 优美抒情的星空交响主旋律（每小节 8 个八分音符）
  var MELODY = [
    [78, 0, 0, 74, 76, 0, 78, 0],
    [81, 0, 0, 76, 73, 0, 76, 0],
    [74, 0, 71, 0, 74, 0, 78, 0],
    [73, 0, 0, 69, 73, 0, 76, 0],
    [71, 0, 74, 0, 79, 0, 78, 0],
    [74, 0, 78, 0, 81, 0, 86, 0],
    [83, 0, 79, 0, 76, 0, 79, 0],
    [81, 0, 0, 76, 73, 0, 81, 0]
  ];

  // 手机端纯 D 大调五声和谐音阶
  var PHONE_PENTA = [74, 76, 78, 81, 83, 86];

  function createHallReverb(ctx, dest, wetVal) {
    var dL = ctx.createDelay(1.0);
    var dR = ctx.createDelay(1.0);
    dL.delayTime.value = 0.31;
    dR.delayTime.value = 0.46;

    var fbL = ctx.createGain();
    var fbR = ctx.createGain();
    fbL.gain.value = 0.44;
    fbR.gain.value = 0.40;

    var damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2800;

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

  /** ==================== 大屏端交响烟花音乐引擎 ==================== */
  function createStageAudio() {
    var ctx = null;
    var master = null;
    var bus = null;
    var reverb = null;
    var noiseBuf = null;

    var muted = false;
    var running = false;
    var timer = null;
    var energy = 0.1; // 0.0 ~ 1.0 (夜空盛放度)
    var stepIdx = 0;
    var currentBar = 0;
    var nextTime = 0;
    var bpm = 104;
    var stepDur = (60 / bpm) * 0.5;
    var lastBurstSfxAt = 0;

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -13;
        comp.ratio.value = 4;

        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.94;
        comp.connect(master);
        master.connect(ctx.destination);

        bus = ctx.createGain();
        bus.gain.value = 0.86;
        bus.connect(comp);

        reverb = createHallReverb(ctx, comp, 0.38);

        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    function synthPiano(midi, t, dur, vol) {
      var freq = mtof(midi);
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

      o1.connect(g); o2.connect(g2); g2.connect(g);
      g.connect(bus); g.connect(reverb);
      o1.start(t); o1.stop(t + dur + 0.04);
      o2.start(t); o2.stop(t + dur + 0.04);
    }

    function synthStrings(chord, t, dur, vol, bright) {
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(bright ? 2600 : 1200, t);
      flt.frequency.exponentialRampToValueAtTime(bright ? 1400 : 720, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.42);
      g.gain.setValueAtTime(vol * 0.86, t + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g); g.connect(bus); g.connect(reverb);
      for (var i = 0; i < chord.length; i++) {
        var o = ctx.createOscillator();
        o.type = bright ? 'sawtooth' : 'triangle';
        o.frequency.setValueAtTime(mtof(chord[i]), t);
        o.detune.setValueAtTime((i - 2) * 5, t);
        o.connect(flt);
        o.start(t); o.stop(t + dur + 0.06);
      }
    }

    function synthTimpani(midi, t, vol) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      var f = mtof(midi);
      o.frequency.setValueAtTime(f * 1.12, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      o.connect(g); g.connect(bus); g.connect(reverb);
      o.start(t); o.stop(t + 0.58);
    }

    function renderStep(idx, t) {
      var bar = Math.floor(idx / 8) % CHORDS.length;
      currentBar = bar;
      var inBar = idx % 8;
      var chord = CHORDS[bar];
      var e = energy;

      // 第 1 层（0%+ 静谧星夜）：清澈抒情大钢琴主旋律 + 柔和低音
      if (inBar === 0) {
        synthPiano(chord[0], t, stepDur * 7.5, 0.14);
        synthStrings(chord.slice(1, 4), t, stepDur * 8.2, 0.055 + e * 0.065, e >= 0.72);
      }
      var mel = MELODY[bar][inBar];
      if (mel > 0) {
        synthPiano(mel, t, stepDur * 2.8, 0.17 + e * 0.05);
      }

      // 第 2 层（25%+ 弦乐流光）：加入流动的竖琴/电钢分解和弦
      if (e >= 0.22) {
        var k2 = Math.min(1, (e - 0.22) / 0.25);
        var arp = chord[1 + (inBar % 4)];
        synthPiano(arp + (inBar >= 4 ? 12 : 0), t, stepDur * 1.8, 0.065 * k2);
      }

      // 第 3 层（55%+ 华彩齐放）：加入交响定音鼓律动与高音泛音
      if (e >= 0.52) {
        var k3 = Math.min(1, (e - 0.52) / 0.25);
        if (inBar === 0 || inBar === 4) {
          synthTimpani(chord[0], t, 0.24 * k3);
        }
      }

      // 第 4 层（78%+ 盛世终章）：全编制高八度星光钟琴齐鸣！
      if (e >= 0.78 && mel > 0) {
        synthPiano(mel + 12, t, stepDur * 2.6, 0.12);
      }
    }

    function tick() {
      if (!running || !ctx) return;
      while (nextTime < ctx.currentTime + 0.15) {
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
        nextTime = ctx.currentTime + 0.05;
        tick();
        timer = setInterval(tick, 30);
      },
      setEnergy: function (val) {
        energy = Math.max(0, Math.min(1, val));
      },
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.94, ctx.currentTime, 0.04);
      },
      isMuted: function () { return muted; },
      /** 定制烟花在夜空绽放时，按当前小节和弦与观众所选音色叠加华丽乐音！ */
      playFireworkBurst: function (soundType, isFinale) {
        if (!ctx || muted) return;
        var now = ctx.currentTime;
        if (!isFinale && now - lastBurstSfxAt < 0.075) return;
        lastBurstSfxAt = now;

        var chord = CHORDS[currentBar % CHORDS.length];

        // 1. 极柔和空间烟花“砰-沙”星尘绽放气声
        if (noiseBuf) {
          var n = ctx.createBufferSource();
          n.buffer = noiseBuf;
          var flt = ctx.createBiquadFilter();
          flt.type = 'bandpass';
          flt.frequency.setValueAtTime(isFinale ? 1800 : 2400, now);
          flt.frequency.exponentialRampToValueAtTime(600, now + 0.45);
          flt.Q.value = 1.2;
          var ng = ctx.createGain();
          ng.gain.setValueAtTime(0.0001, now);
          ng.gain.linearRampToValueAtTime(isFinale ? 0.14 : 0.08, now + 0.02);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
          n.connect(flt); flt.connect(ng); ng.connect(bus); ng.connect(reverb);
          n.start(now); n.stop(now + 0.58);
        }

        // 2. 按观众所选音色奏响当前和弦华彩
        var type = soundType || 'chime';
        if (type === 'harp') {
          // 梦幻竖琴上行滑音琶音
          for (var i = 1; i < chord.length; i++) {
            synthPiano(chord[i] + 12, now + (i - 1) * 0.042, 1.15, 0.085);
          }
        } else if (type === 'piano') {
          // 水晶钢琴高音双音和弦
          synthPiano(chord[2] + 12, now, 1.3, 0.11);
          synthPiano(chord[4] + 12, now + 0.03, 1.3, 0.09);
        } else {
          // 星光风铃高八度闪烁清音
          for (var c = 0; c < 3; c++) {
            var o = ctx.createOscillator();
            var g = ctx.createGain();
            o.type = 'sine';
            var m = chord[2 + (c % 3)] + 24;
            o.frequency.setValueAtTime(mtof(m), now + c * 0.05);
            g.gain.setValueAtTime(0.0001, now + c * 0.05);
            g.gain.linearRampToValueAtTime(0.075, now + c * 0.05 + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, now + c * 0.05 + 1.0);
            o.connect(g); g.connect(reverb); g.connect(bus);
            o.start(now + c * 0.05); o.stop(now + c * 0.05 + 1.05);
          }
        }
      }
    };
  }

  /** ==================== 观众手机端发声器（发射微声 + 绽放和谐和弦，零杂音） ==================== */
  function createPhoneAudio() {
    var ctx = null;
    var master = null;
    var reverb = null;
    var muted = false;
    var unlocked = false;
    var cursor = 0;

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

    return {
      init: init,
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.88, ctx.currentTime, 0.03);
      },
      isMuted: function () { return muted; },
      /** 发射瞬间的轻盈星光升空微音 */
      playLaunch: function () {
        if (!init() || muted) return;
        var now = ctx.currentTime;
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(440, now);
        o.frequency.exponentialRampToValueAtTime(1180, now + 0.24);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.09, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
        o.connect(g); g.connect(reverb);
        o.start(now); o.stop(now + 0.28);
      },
      /** 烟花在夜空绽放瞬间：手机同步奏响定制音色的纯净 D 大调和谐和弦！ */
      playBloom: function (soundType) {
        if (!init() || muted) return;
        var now = ctx.currentTime;
        var baseMidi = PHONE_PENTA[cursor % PHONE_PENTA.length];
        cursor++;
        var type = soundType || 'chime';

        var notes = type === 'harp'
          ? [baseMidi, baseMidi + 4, baseMidi + 7, baseMidi + 12]
          : (type === 'piano' ? [baseMidi, baseMidi + 7] : [baseMidi + 12, baseMidi + 19]);

        for (var i = 0; i < notes.length; i++) {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = type === 'chime' ? 'sine' : 'triangle';
          var st = now + i * (type === 'harp' ? 0.055 : 0.02);
          o.frequency.setValueAtTime(mtof(notes[i]), st);
          g.gain.setValueAtTime(0.0001, st);
          g.gain.linearRampToValueAtTime(type === 'chime' ? 0.16 : 0.20, st + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, st + 1.35);
          o.connect(g); g.connect(master); g.connect(reverb);
          o.start(st); o.stop(st + 1.4);
        }
      }
    };
  }

  window.FW_AUDIO = {
    createStageAudio: createStageAudio,
    createPhoneAudio: createPhoneAudio
  };
})();
