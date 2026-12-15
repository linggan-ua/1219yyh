/**
 * 《红蓝曲风夺旗战 · 双面交响》双轨实时 Crossfade 音频引擎
 * - 底层是同一套完整动听的 D 大调星海卡农交响曲（116 BPM），永远好听绝不乱响！
 * - 同步实时渲染两套风格迥异的完整编曲总线：
 *     💙 蓝队总线 (blueBus) : 星空古典（清透大钢琴主奏 + 温柔竖琴琶音 + 空灵弦乐铺底）
 *     ❤️ 红队总线 (redBus)  : 赛博电音（燃爆 Supersaw 电音主奏 + 滚动八分贝斯 + 扎实电子鼓组）
 * - 随着大屏战线 redRatio (0.0 蓝胜 ~ 1.0 红胜) 实时推进，两套编曲平滑交叉渐变，
 *   并在反超瞬间触发震撼的「曲风接管」转场音效！
 * - 手机端 (createPhoneAudio) 只发与当前主调 100% 和谐的纯净乐音（蓝=水晶竖琴，红=清脆电音晶音），零杂音！
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // D 大调星海卡农 8 小节循环（结构完整、旋律优美、辨识度高）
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

  // 古典蓝队抒情主旋律
  var MEL_BLUE = [
    [78, 0, 0, 0, 76, 0, 74, 0],
    [73, 0, 0, 0, 76, 0, 81, 0],
    [78, 0, 74, 0, 71, 0, 74, 0],
    [73, 0, 69, 0, 73, 0, 76, 0],
    [74, 0, 78, 0, 81, 0, 79, 0],
    [78, 0, 74, 0, 81, 0, 86, 0],
    [83, 0, 79, 0, 74, 0, 79, 0],
    [81, 0, 76, 0, 73, 0, 81, 0]
  ];

  // 赛博红队动感切分主旋律（同和声同骨架，节奏更燃更律动！）
  var MEL_RED = [
    [78, 0, 74, 78, 81, 0, 79, 78],
    [76, 0, 73, 76, 81, 0, 79, 76],
    [74, 0, 71, 74, 78, 0, 76, 74],
    [73, 0, 69, 73, 76, 0, 74, 73],
    [71, 0, 74, 79, 78, 0, 74, 71],
    [74, 0, 78, 81, 86, 0, 85, 81],
    [79, 0, 74, 79, 83, 0, 81, 79],
    [81, 0, 76, 73, 81, 0, 85, 88]
  ];

  // 手机端 D 大调纯净五声音阶
  var PENTA = [74, 76, 78, 81, 83, 86];

  function createDelay(ctx, dest, wetVal) {
    var dL = ctx.createDelay(1.0);
    var dR = ctx.createDelay(1.0);
    dL.delayTime.value = 0.258;
    dR.delayTime.value = 0.387;

    var fbL = ctx.createGain();
    var fbR = ctx.createGain();
    fbL.gain.value = 0.36;
    fbR.gain.value = 0.34;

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

  /** ==================== 大屏双面交响引擎 ==================== */
  function createStageAudio() {
    var ctx = null;
    var master = null;
    var blueGain = null;
    var redGain = null;
    var blueDelay = null;
    var redDelay = null;
    var sfxBus = null;
    var noiseBuf = null;

    var muted = false;
    var running = false;
    var timer = null;
    var redRatio = 0.5;
    var stepIdx = 0;
    var nextTime = 0;
    var bpm = 116;
    var stepDur = (60 / bpm) * 0.5;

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

        // 蓝队古典总线
        blueGain = ctx.createGain();
        blueGain.gain.value = 0.7;
        blueGain.connect(comp);
        blueDelay = createDelay(ctx, blueGain, 0.36);

        // 红队电音总线
        redGain = ctx.createGain();
        redGain.gain.value = 0.7;
        redGain.connect(comp);
        redDelay = createDelay(ctx, redGain, 0.24);

        // 转场与反超特效总线
        sfxBus = ctx.createGain();
        sfxBus.gain.value = 0.9;
        sfxBus.connect(comp);

        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    /** 根据战线比例实时平滑切换红/蓝两套编曲（放大中段对比度，反超听感极其鲜明！） */
    function setRedRatio(r) {
      redRatio = Math.max(0, Math.min(1, r));
      if (!ctx || !blueGain || !redGain) return;
      // S 曲线增强对比：0.35 以下几乎纯古典，0.65 以上几乎纯电音，中间融合交锋！
      var x = Math.max(0, Math.min(1, (redRatio - 0.22) / 0.56));
      var smooth = x * x * (3 - 2 * x);
      var bVol = Math.cos(smooth * Math.PI * 0.5);
      var rVol = Math.sin(smooth * Math.PI * 0.5);

      var now = ctx.currentTime;
      blueGain.gain.setTargetAtTime(0.06 + bVol * 0.94, now, 0.08);
      redGain.gain.setTargetAtTime(0.04 + rVol * 0.96, now, 0.08);
    }

    // ---- 蓝队古典乐器组 ----
    function playBluePad(chord, t, dur) {
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(1150, t);
      flt.frequency.exponentialRampToValueAtTime(620, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.35);
      g.gain.setValueAtTime(0.095, t + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g); g.connect(blueGain); g.connect(blueDelay);
      for (var i = 0; i < chord.length; i++) {
        var o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(mtof(chord[i]), t);
        o.connect(flt);
        o.start(t); o.stop(t + dur + 0.04);
      }
    }

    function playBluePiano(midi, t, dur, vol) {
      var freq = mtof(midi);
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);
      o2.frequency.setValueAtTime(freq * 2, t);
      var g2 = ctx.createGain();
      g2.gain.value = 0.25;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o1.connect(g); o2.connect(g2); g2.connect(g);
      g.connect(blueGain); g.connect(blueDelay);
      o1.start(t); o1.stop(t + dur + 0.03);
      o2.start(t); o2.stop(t + dur + 0.03);
    }

    // ---- 红队赛博电音乐器组 ----
    function playRedLead(midi, t, dur, vol) {
      var freq = mtof(midi);
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = 2.4;
      flt.frequency.setValueAtTime(5200, t);
      flt.frequency.exponentialRampToValueAtTime(1400, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.setValueAtTime(vol * 0.78, t + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g); g.connect(redGain); g.connect(redDelay);
      var dets = [-10, 0, 10];
      for (var i = 0; i < dets.length; i++) {
        var o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(freq, t);
        o.detune.setValueAtTime(dets[i], t);
        o.connect(flt);
        o.start(t); o.stop(t + dur + 0.04);
      }
    }

    function playRedBass(midi, t, dur) {
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(mtof(midi), t);

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.value = 2.8;
      flt.frequency.setValueAtTime(1100, t);
      flt.frequency.exponentialRampToValueAtTime(210, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(flt); flt.connect(g); g.connect(redGain);
      o.start(t); o.stop(t + dur + 0.02);
    }

    function playRedKick(t) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(155, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.09);
      g.gain.setValueAtTime(0.45, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);
      o.connect(g); g.connect(redGain);
      o.start(t); o.stop(t + 0.22);
    }

    function playRedSnare(t) {
      if (!noiseBuf) return;
      var n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 1150;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      n.connect(flt); flt.connect(g); g.connect(redGain);
      n.start(t); n.stop(t + 0.15);
    }

    function playRedHat(t, vol) {
      if (!noiseBuf) return;
      var n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 7000;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      n.connect(flt); flt.connect(g); g.connect(redGain);
      n.start(t); n.stop(t + 0.05);
    }

    function renderStep(idx, t) {
      var bar = Math.floor(idx / 8) % CHORDS.length;
      var inBar = idx % 8;
      var chord = CHORDS[bar];

      // === 蓝队轨道：星空古典（永远柔美清晰） ===
      if (inBar === 0) playBluePad(chord, t, stepDur * 8.1);
      var arpMidi = chord[1 + (inBar % 3)] + (inBar >= 4 ? 12 : 0);
      playBluePiano(arpMidi, t, stepDur * 1.9, 0.09);
      var melB = MEL_BLUE[bar][inBar];
      if (melB > 0) playBluePiano(melB, t, stepDur * 2.8, 0.20);

      // === 红队轨道：赛博电音（永远燃爆有力） ===
      playRedBass(inBar % 2 === 0 ? chord[0] : chord[0] + 12, t, stepDur * 0.88);
      var melR = MEL_RED[bar][inBar];
      if (melR > 0) playRedLead(melR, t, stepDur * 1.55, 0.16);
      if (inBar % 2 === 0) playRedKick(t);
      if (inBar === 2 || inBar === 6) playRedSnare(t);
      playRedHat(t, inBar % 2 === 1 ? 0.12 : 0.05);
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
        setRedRatio(redRatio);
        if (running) return;
        running = true;
        stepIdx = 0;
        nextTime = ctx.currentTime + 0.05;
        tick();
        timer = setInterval(tick, 30);
      },
      setRedRatio: setRedRatio,
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.94, ctx.currentTime, 0.04);
      },
      isMuted: function () { return muted; },
      /** 阵营反超接管舞台时的震撼转场音效 */
      playTakeover: function (team) {
        if (!ctx || muted) return;
        var now = ctx.currentTime;
        var notes = team === 'red' ? [62, 69, 74, 81] : [74, 78, 81, 86];
        for (var i = 0; i < notes.length; i++) {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = team === 'red' ? 'sawtooth' : 'triangle';
          o.frequency.setValueAtTime(mtof(notes[i]), now + i * 0.045);
          var flt = ctx.createBiquadFilter();
          flt.type = 'lowpass';
          flt.frequency.value = team === 'red' ? 3200 : 2200;
          g.gain.setValueAtTime(0.0001, now + i * 0.045);
          g.gain.linearRampToValueAtTime(0.14, now + i * 0.045 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 0.65);
          o.connect(flt); flt.connect(g); g.connect(sfxBus);
          o.start(now + i * 0.045); o.stop(now + i * 0.045 + 0.7);
        }
      }
    };
  }

  /** ==================== 观众手机端发声器（按红蓝阵营定制音色，绝对和谐零杂音） ==================== */
  function createPhoneAudio() {
    var ctx = null;
    var master = null;
    var delaySend = null;
    var muted = false;
    var unlocked = false;
    var noteCursor = 0;

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.85;
        master.connect(ctx.destination);
        delaySend = createDelay(ctx, master, 0.36);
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
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.85, ctx.currentTime, 0.03);
      },
      isMuted: function () { return muted; },
      /** 充能发声：蓝队=清澈竖琴星音，红队=能量合成晶音，超级脉冲=璀璨双音和弦 */
      playBoost: function (team, isSuper) {
        if (!init() || muted) return;
        var now = ctx.currentTime;
        var midi = PENTA[noteCursor % PENTA.length];
        noteCursor++;
        var freq = mtof(midi);

        var flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(team === 'red' ? 3600 : 2400, now);
        flt.frequency.exponentialRampToValueAtTime(900, now + 0.55);

        var o = ctx.createOscillator();
        o.type = team === 'red' ? 'sawtooth' : 'triangle';
        o.frequency.setValueAtTime(freq, now);

        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(isSuper ? 0.24 : 0.15, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + (isSuper ? 0.95 : 0.52));

        o.connect(flt); flt.connect(g); g.connect(master); g.connect(delaySend);
        o.start(now); o.stop(now + 1.0);

        if (isSuper) {
          var o2 = ctx.createOscillator();
          var g2 = ctx.createGain();
          o2.type = 'sine';
          o2.frequency.setValueAtTime(freq * 1.5, now + 0.03); // 纯五度和声
          g2.gain.setValueAtTime(0.0001, now + 0.03);
          g2.gain.linearRampToValueAtTime(0.18, now + 0.05);
          g2.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
          o2.connect(g2); g2.connect(master); g2.connect(delaySend);
          o2.start(now + 0.03); o2.stop(now + 1.05);
        }
      }
    };
  }

  window.DUEL_AUDIO = {
    createStageAudio: createStageAudio,
    createPhoneAudio: createPhoneAudio
  };
})();
