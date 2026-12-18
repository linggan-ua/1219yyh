/**
 * 《音浪星树 v5》电影配乐级观众共创交响引擎（抓耳旋律线 · 竖琴大刮奏 · 高潮华丽升调）
 * - 以观众真实丢上去的和弦与音符为创作种子，通过完整作曲法编织成一首起承转合极强、绝不平淡的音乐会作品（32 小节，~1 分 20 秒）：
 *     I.   初心前奏 (小节 0..3)  : 温柔大钢琴陈述观众种子音符 + 柔和左手呼吸
 *     II.  流动爬坡 (小节 4..7)  : 级进连接音织成完整歌唱旋律 + 流水竖琴 + 第7小节末「上行竖琴大刮奏 + 吊镲渐强」推入副歌！
 *     III. 昂扬副歌 (小节 8..15) : 紧实低音鼓 + 温暖2/4拍军鼓 + 重组观众和弦 + 明亮高音区副歌主旋律！
 *     IV.  星空换气 (小节 16..19): 鼓点骤停，晶莹钢片琴抒情留白 + 第19小节末「华丽大刮奏 + 滚鼓蓄力」准备转调爆发！
 *     V.   升调终极高潮 (小节 20..27): 全曲华丽升全音转调 (D大调 -> E大调, +2半音!)，双八度强奏钢琴 + 钟琴 + 澎湃交响鼓 + 流动十六分琶音！
 *     VI.  星海余韵 (小节 28..31): 下行竖琴抚平情绪，慢慢渐弱渐慢回归独奏钢琴，收束在璀璨温暖的 E 大调主和弦！
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /** 确定性伪随机数生成器（Mulberry32）：保证全场几百台手机拿到同一个 seed 后编译出 100% 完全一致的乐谱！ */
  function createRng(seed) {
    var a = (seed >>> 0) || 12192026;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleCopy(arr, rng) {
    var rand = rng || Math.random;
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  // D 大调纯净五声音阶（观众 5 条星轨）
  var PENTA_MIDIS = [74, 76, 78, 81, 83]; // D5, E5, F#5, A5, B5
  var PENTA_NAMES = ['D5', 'E5', 'F#5', 'A5', 'B5'];

  // D 大调完整自然大调音阶（用于旋律级进经过音与 12 音竖琴大刮奏！）
  var D_MAJOR_SCALE = [62, 64, 66, 67, 69, 71, 73, 74, 76, 78, 79, 81, 83, 85, 86, 88, 90, 93];

  // 4 种观众可抛射的和弦星团 + 内部作曲过渡和弦（F#m7 / Asus4）
  var CHORD_LIBRARY = [
    { id: 0, code: 'D',   label: 'D 晴空',  color: '#3bf0ff', bass: 50, notes: [62, 66, 69, 74], add9: 76 },
    { id: 1, code: 'A',   label: 'A 星光',  color: '#ffd479', bass: 45, notes: [57, 61, 64, 69], add9: 71 },
    { id: 2, code: 'Bm',  label: 'Bm 微光', color: '#a78bfa', bass: 47, notes: [59, 62, 66, 71], add9: 73 },
    { id: 3, code: 'G',   label: 'G 暖风',  color: '#ff4fa3', bass: 43, notes: [55, 59, 62, 67], add9: 69 },
    { id: 4, code: 'F#m', label: 'F#m',     color: '#7ce8ff', bass: 42, notes: [54, 57, 61, 66], add9: 68 }
  ];
  var CHORD_ASUS4 = { id: 5, code: 'Asus4', color: '#ffd479', bass: 45, notes: [57, 62, 64, 69], add9: 71 };

  // 4 套久石让 / 电影交响级黄金 4 小节和声进行（无论怎么组合都 100% 动听推进！）
  var GOLDEN_PROGRESSIONS = [
    [0, 1, 2, 3], // D  -> A  -> Bm  -> G  (经典卡农星海)
    [3, 1, 4, 2], // G  -> A  -> F#m -> Bm (日系治愈 4536 神级进行)
    [2, 3, 0, 1], // Bm -> G  -> D   -> A  (史诗电影 6415 昂扬进行)
    [3, 0, 1, 2]  // G  -> D  -> A   -> Bm (温暖开阔 4156 进行)
  ];

  // 6 套严格打磨、极度抓耳的 4 小节电影感乐句弧线（索引对应 D_MAJOR_SCALE：7=D5,8=E5,9=F#5,10=G5,11=A5,12=B5,13=C#6,14=D6,15=E6,16=F#6）
  // 每套包含 4 个小节，每小节为 [[sub8, scaleIdx, dur], ...]，起承转合极其优美！
  var VERSE_THEMES = [
    [
      [[0, 9, 3.2], [3, 11, 2.2], [5, 12, 3.2]],
      [[0, 11, 3.0], [3, 9, 2.2], [5, 8, 3.4]],
      [[0, 7, 2.8], [3, 8, 2.2], [5, 9, 3.2]],
      [[0, 11, 4.2], [4, 9, 3.4]]
    ],
    [
      [[0, 7, 2.6], [2, 9, 2.2], [4, 11, 3.6]],
      [[0, 12, 2.8], [3, 11, 2.2], [5, 9, 3.4]],
      [[0, 8, 2.6], [2, 9, 2.2], [4, 11, 2.4], [6, 12, 2.4]],
      [[0, 11, 4.4], [5, 8, 3.0]]
    ],
    [
      [[0, 11, 3.2], [3, 9, 2.2], [5, 7, 3.4]],
      [[0, 8, 2.8], [3, 9, 2.2], [5, 11, 3.4]],
      [[0, 12, 3.0], [3, 11, 2.2], [5, 9, 2.4], [7, 11, 1.8]],
      [[0, 9, 4.2], [4, 8, 3.4]]
    ]
  ];

  var CHORUS_THEMES = [
    [
      [[0, 14, 3.2], [3, 13, 1.8], [4, 14, 2.4], [6, 15, 2.2]],
      [[0, 13, 3.0], [3, 11, 2.0], [5, 12, 2.6], [7, 13, 1.8]],
      [[0, 12, 3.2], [3, 11, 1.8], [4, 12, 2.4], [6, 14, 2.2]],
      [[0, 11, 3.4], [4, 12, 2.2], [6, 13, 2.4]]
    ],
    [
      [[0, 12, 2.8], [2, 14, 2.2], [4, 16, 3.2], [7, 15, 1.8]],
      [[0, 14, 2.8], [3, 13, 1.8], [4, 11, 3.2]],
      [[0, 12, 2.6], [2, 11, 2.0], [4, 12, 2.4], [6, 14, 2.4]],
      [[0, 13, 3.6], [4, 11, 2.2], [6, 12, 2.4]]
    ],
    [
      [[0, 14, 3.0], [2, 15, 2.0], [4, 16, 2.6], [6, 14, 2.2]],
      [[0, 15, 2.8], [3, 14, 1.8], [4, 13, 2.6], [6, 11, 2.2]],
      [[0, 12, 2.8], [2, 14, 2.0], [4, 15, 2.6], [6, 14, 2.2]],
      [[0, 13, 3.4], [4, 14, 2.2], [6, 15, 2.4]]
    ]
  ];

  function nearestScaleIdx(midi) {
    var best = 0, bestD = 999;
    for (var i = 0; i < D_MAJOR_SCALE.length; i++) {
      var d = Math.abs(D_MAJOR_SCALE[i] - midi);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function createHallReverb(ctx, dest, wetVal) {
    var dL = ctx.createDelay(1.0);
    var dR = ctx.createDelay(1.0);
    dL.delayTime.value = 0.225;
    dR.delayTime.value = 0.338;

    var fbL = ctx.createGain();
    var fbR = ctx.createGain();
    fbL.gain.value = 0.39;
    fbR.gain.value = 0.36;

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

  /** ==================== 舞台大屏：电影配乐级观众共创交响引擎 ==================== */
  function createStageSymphony(callbacks) {
    callbacks = callbacks || {};
    var ctx = null;
    var master = null;
    var bus = null;
    var reverbSend = null;
    var noiseBuf = null;
    var muted = false;
    var running = false;
    var timer = null;

    var bpm = 104;               // 更有推进感与活力！
    var beatDur = 60 / bpm;      // ~0.577s
    var stepDur = beatDur * 0.5; // ~0.288s，32 小节 ≈ 74s + 尾音 ≈ 80s

    var mode = 'gathering';
    var nextStepTime = 0;
    var gatherSlot = 0;

    var crowdChords = [];
    var crowdNotes = [];
    var displayChord4 = [0, 1, 2, 3];
    var noteSlots = [];
    for (var i = 0; i < 16; i++) noteSlots.push([]);

    var symphBars = [];
    var symphBar = 0;
    var symphSub = 0;
    var TOTAL_BARS = 32;
    var phoneEnsembleMode = !!callbacks.phoneEnsemble; // 手机群奏模式：柔化易错拍的瞬态军鼓，百台手机同放宏大不杂乱！

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -13;
        comp.knee.value = 16;
        comp.ratio.value = 3.8;

        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.96;

        // 全局温暖柔化低通滤波器：彻底切掉刺耳高频毛刺，让大喇叭出来的声音像毛毡三角钢琴般圆润丝滑！
        var warmMasterFlt = ctx.createBiquadFilter();
        warmMasterFlt.type = 'lowpass';
        warmMasterFlt.frequency.value = 1680;
        warmMasterFlt.Q.value = 0.6;

        comp.connect(warmMasterFlt);
        warmMasterFlt.connect(master);
        master.connect(ctx.destination);

        bus = ctx.createGain();
        bus.gain.value = 0.94;
        bus.connect(comp);

        reverbSend = createHallReverb(ctx, comp, 0.34);

        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;

        // 防止手机端一段时间不操作后系统自动挂起 AudioContext，确保另一台手机随时能同步响起！
        try {
          var keepOsc = ctx.createOscillator();
          var keepGain = ctx.createGain();
          keepGain.gain.value = 0.00001;
          keepOsc.connect(keepGain);
          keepGain.connect(ctx.destination);
          keepOsc.start();
        } catch (e) {}
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    // ---------- 高表现力音乐厅乐器组（清脆、通透、饱满、绝不刺耳！） ----------

    /** 1. 极度柔和圆润的音乐厅毛毡钢琴 (Felt Grand Piano：纯正弦主音 + 极克制暖泛音 + 柔和起音) */
    function playGrandPiano(midi, t, dur, vol, bright) {
      // 柔和限制极高刺耳音区，确保大喇叭播出来始终圆润悦耳
      var safeMidi = midi > 84 ? (midi - 12) : midi;
      var freq = mtof(safeMidi);

      var o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);

      var o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2, t);
      var g2 = ctx.createGain();
      g2.gain.setValueAtTime(bright ? 0.16 : 0.10, t);
      g2.gain.exponentialRampToValueAtTime(0.01, t + Math.min(0.42, dur));

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(bright ? 1850 : 1250, t);
      flt.frequency.exponentialRampToValueAtTime(620, t + dur);

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      // 柔和的 22ms 毛毡琴槌起音，彻底消除尖锐“叮”声！
      env.gain.linearRampToValueAtTime(vol, t + 0.022);
      env.gain.exponentialRampToValueAtTime(vol * 0.42, t + Math.min(0.55, dur * 0.45));
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o1.connect(flt);
      o2.connect(g2); g2.connect(flt);
      flt.connect(env);
      env.connect(bus);
      env.connect(reverbSend);

      o1.start(t); o1.stop(t + dur + 0.06);
      o2.start(t); o2.stop(t + dur + 0.06);
    }

    /** 2. 温润柔和的星光竖琴 / 柔音马林巴（彻底去除尖锐金属非谐波，圆润通透！） */
    function playGlockenspiel(midi, t, dur, vol) {
      var safeMidi = midi > 86 ? (midi - 12) : midi;
      var freq = mtof(safeMidi);
      var o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);

      var o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * 2, t);
      var g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.06, t);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol * 0.85, t + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o1.connect(env);
      o2.connect(g2); g2.connect(env);
      env.connect(bus);
      env.connect(reverbSend);

      o1.start(t); o1.stop(t + dur + 0.05);
      o2.start(t); o2.stop(t + 0.22);
    }

    /** 3. 12 音水晶竖琴大刮奏 (Harp Glissando：高潮前最令人起鸡皮疙瘩的电影过门！) */
    function playHarpGlissando(t, ascending, transposeSemi, vol) {
      var count = 12;
      var startIdx = ascending ? 2 : 15;
      for (var i = 0; i < count; i++) {
        var idx = ascending ? (startIdx + i) : (startIdx - i);
        idx = Math.max(0, Math.min(D_MAJOR_SCALE.length - 1, idx));
        var m = D_MAJOR_SCALE[idx] + transposeSemi;
        playGrandPiano(m, t + i * 0.046, 0.95, vol * (0.65 + (i / count) * 0.5), true);
      }
    }

    /** 4. 温暖交响圆号/合唱长音垫底（纯正弦+柔滤波三角，绝对厚实昂扬不刺耳） */
    function playWarmOrchestraPad(chordObj, transposeSemi, t, dur, vol) {
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(880, t);
      flt.frequency.linearRampToValueAtTime(1650, t + dur * 0.45);
      flt.frequency.exponentialRampToValueAtTime(640, t + dur);

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.24);
      env.gain.setValueAtTime(vol * 0.88, t + dur * 0.65);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(env);
      env.connect(bus);
      env.connect(reverbSend);

      var tones = [chordObj.notes[0], chordObj.notes[1], chordObj.notes[2], chordObj.notes[3]];
      for (var i = 0; i < tones.length; i++) {
        var o = ctx.createOscillator();
        o.type = i % 2 === 0 ? 'triangle' : 'sine';
        o.frequency.setValueAtTime(mtof(tones[i] + transposeSemi), t);
        o.detune.setValueAtTime((i - 1.5) * 5, t);
        o.connect(flt);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }

    /** 5. 浑厚有弹性的大钢琴/大提琴低音 */
    function playWarmBass(midi, t, dur, vol) {
      var freq = mtof(midi);
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);

      var o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * 2, t);
      var g2 = ctx.createGain();
      g2.gain.value = 0.20;

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.02);
      env.gain.exponentialRampToValueAtTime(vol * 0.42, t + dur * 0.55);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(env);
      o2.connect(g2); g2.connect(env);
      env.connect(bus);
      o.start(t); o.stop(t + dur + 0.05);
      o2.start(t); o2.stop(t + dur + 0.05);
    }

    /** 6. 紧实有冲击力的电影底鼓 / 定音鼓 */
    function playEpicKick(bassMidi, t, vol) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      var baseHz = Math.max(46, Math.min(82, mtof(bassMidi - 12)));
      o.frequency.setValueAtTime(baseHz * 2.8, t);
      o.frequency.exponentialRampToValueAtTime(baseHz, t + 0.075);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.30);
      o.connect(g);
      g.connect(bus);
      g.connect(reverbSend);
      o.start(t); o.stop(t + 0.32);
    }

    /** 7. 温暖清脆的 2/4 拍交响军鼓（赋予副歌与高潮强烈的律动前进感！） */
    function playWarmSnare(t, vol) {
      // 鼓腔基音
      var o = ctx.createOscillator();
      var og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(215, t);
      o.frequency.exponentialRampToValueAtTime(115, t + 0.06);
      og.gain.setValueAtTime(vol * 0.65, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      o.connect(og); og.connect(bus);
      o.start(t); o.stop(t + 0.12);

      // 柔和响弦沙声
      if (noiseBuf) {
        var n = ctx.createBufferSource();
        n.buffer = noiseBuf;
        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 2600;
        bp.Q.value = 0.9;
        var ng = ctx.createGain();
        ng.gain.setValueAtTime(vol * 0.72, t);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        n.connect(bp); bp.connect(ng); ng.connect(bus); ng.connect(reverbSend);
        n.start(t); n.stop(t + 0.18);
      }
    }

    /** 8. 交响吊镲渐强 (Cymbal Swell：高潮来临前的史诗呼吸感！) */
    function playCymbalSwell(t, dur, peakVol) {
      if (!noiseBuf) return;
      var n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      var hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(3200, t);
      hp.frequency.exponentialRampToValueAtTime(6800, t + dur);
      hp.Q.value = 0.7;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peakVol, t + dur * 0.92);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.45);
      n.connect(hp); hp.connect(g); g.connect(bus); g.connect(reverbSend);
      n.start(t); n.stop(t + dur + 0.5);
    }

    function playRolledChord(chordObj, transposeSemi, t, dur, vol, bright) {
      playWarmBass(chordObj.bass + transposeSemi, t, dur, vol * 1.25);
      for (var i = 0; i < chordObj.notes.length; i++) {
        playGrandPiano(chordObj.notes[i] + transposeSemi, t + i * 0.024, dur * 0.92, vol * 0.62, bright);
      }
    }

    /** 收集期：彻底静默，绝不自动循环重复播放；仅在新音符/和弦落树瞬间轻响确认，等待「合曲演奏」统一启奏！ */
    function renderGatherStep() {
      // 收集阶段不自动发声也不自动扫树
    }

    /**
     * 核心作曲引擎（支持传入全局同步 seed，确保全场所有手机同时编译出 100% 一致的动听乐谱！）
     */
    function compileCrowdSymphony(syncSeed) {
      var seedVal = (typeof syncSeed === 'number' && isFinite(syncSeed))
        ? Math.floor(syncSeed)
        : (crowdNotes.length * 7 + crowdChords.length * 13 + Math.floor(Math.random() * 10000));
      var rng = createRng(seedVal);

      var baseNotes = crowdNotes.length > 0
        ? crowdNotes.slice()
        : [
            { midi: 74, name: 'D5', slot16: 0, tag: '星树', color: '#3bf0ff' },
            { midi: 78, name: 'F#5', slot16: 4, tag: '星树', color: '#ffd479' },
            { midi: 81, name: 'A5', slot16: 8, tag: '星树', color: '#a78bfa' },
            { midi: 83, name: 'B5', slot16: 12, tag: '星树', color: '#ff4fa3' }
          ];

      var seedHash = Math.floor(rng() * 1000);
      var progVerse = GOLDEN_PROGRESSIONS[seedHash % GOLDEN_PROGRESSIONS.length];
      var progChorus = GOLDEN_PROGRESSIONS[(seedHash + 1) % GOLDEN_PROGRESSIONS.length];
      var progBridge = GOLDEN_PROGRESSIONS[(seedHash + 2) % GOLDEN_PROGRESSIONS.length];
      var progClimax = GOLDEN_PROGRESSIONS[(seedHash + 3) % GOLDEN_PROGRESSIONS.length];

      var verseThemeA = VERSE_THEMES[seedHash % VERSE_THEMES.length];
      var verseThemeA2 = VERSE_THEMES[(seedHash + 1) % VERSE_THEMES.length];
      var chorusThemeB = CHORUS_THEMES[seedHash % CHORUS_THEMES.length];
      var chorusThemeC = CHORUS_THEMES[(seedHash + 1) % CHORUS_THEMES.length];

      symphBars = [];
      for (var b = 0; b < TOTAL_BARS; b++) {
        var sec = b < 4 ? 'A'
          : (b < 8 ? 'A2'
            : (b < 16 ? 'B'
              : (b < 20 ? 'Bridge'
                : (b < 28 ? 'C' : 'Outro'))));

        var transpose = (b >= 20) ? 2 : 0;
        var b4 = b % 4;

        var prog = (sec === 'A' || sec === 'A2') ? progVerse
          : (sec === 'B' ? progChorus
            : (sec === 'Bridge' ? progBridge : progClimax));
        var chId = prog[b4];
        var chordObj = CHORD_LIBRARY[chId % CHORD_LIBRARY.length];
        if (b === 7 || b === 15 || b === 19) chordObj = CHORD_ASUS4;

        var phrase;
        if (sec === 'A') phrase = verseThemeA[b4];
        else if (sec === 'A2') phrase = verseThemeA2[b4];
        else if (sec === 'B') phrase = chorusThemeB[b4];
        else if (sec === 'Bridge') {
          phrase = [[0, verseThemeA[b4][0][1] + 5, 4.2], [4, verseThemeA2[b4][0][1] + 4, 3.8]];
        } else if (sec === 'C') {
          phrase = (b < 24) ? chorusThemeC[b4] : chorusThemeB[b4];
        } else {
          phrase = (b < 30) ? [[0, verseThemeA[b4][0][1], 5.6], [4, verseThemeA[b4][verseThemeA[b4].length - 1][1], 5.0]]
            : [[0, 14, 7.5]];
        }

        var barNotes = {};
        for (var pi = 0; pi < phrase.length; pi++) {
          var pt = phrase[pi];
          var sub = pt[0];
          var sIdx = Math.max(4, Math.min(D_MAJOR_SCALE.length - 1, pt[1]));
          var dur = pt[2];
          var crowdSrc = baseNotes[(b * 3 + pi) % baseNotes.length];

          if (pi > 0 && pi < phrase.length - 1 && rng() < 0.30) {
            var cIdx = nearestScaleIdx(crowdSrc.midi);
            if (Math.abs(cIdx - sIdx) <= 2) sIdx = cIdx;
          }

          barNotes[sub] = {
            midi: D_MAJOR_SCALE[sIdx],
            slot16: crowdSrc.slot16,
            dur: dur
          };
        }

        symphBars.push({
          sec: sec,
          transpose: transpose,
          chordItem: { chordId: chId, tag: '星树', color: chordObj.color },
          chordObj: chordObj,
          barNotes: barNotes
        });
      }
    }

    function renderSymphonySub(barIdx, sub8, t) {
      var barData = symphBars[barIdx];
      if (!barData) return;

      var sec = barData.sec;
      var tr = barData.transpose;
      var chordItem = barData.chordItem;
      var chordObj = barData.chordObj;
      var bar4 = barIdx % 4;
      var isChorus = (sec === 'B');
      var isClimax = (sec === 'C');
      var isOutro = (sec === 'Outro');
      var movName = sec === 'A'
        ? 'I · 初心前奏（阳光与雨水初绽）'
        : (sec === 'A2'
          ? 'II · 枝叶舒展（旋律爬坡 · 竖琴涌入）'
          : (sec === 'B'
            ? 'III · 昂扬副歌（光羽初绽）'
            : (sec === 'Bridge'
              ? 'IV · 星空换气（清透钟琴间奏）'
              : (sec === 'C'
                ? 'V · 终极生命绽放（升调史诗高潮）'
                : 'VI · 星海余韵（慢慢温柔收尾）'))));

      var hTime = t + (Math.random() - 0.5) * 0.009;
      var hVel = 0.94 + Math.random() * 0.12;

      // 0. 标志性史诗过门：竖琴大刮奏 + 吊镲渐强！（彻底打破平淡！）
      if ((barIdx === 7 || barIdx === 19) && sub8 === 2) {
        playCymbalSwell(t, stepDur * 6.0, barIdx === 19 ? 0.17 : 0.11);
      }
      if ((barIdx === 7 || barIdx === 19) && sub8 === 4) {
        playHarpGlissando(t, true, barIdx === 19 ? 2 : 0, barIdx === 19 ? 0.16 : 0.13);
      }
      if (barIdx === 28 && sub8 === 0) {
        // 高潮结束转入温柔尾声：一记梦幻下行竖琴抚平全场！
        playHarpGlissando(t, false, tr, 0.13);
      }

      // 1. 和声与圆号合声层
      if (sub8 === 0) {
        if (isOutro) {
          var outFade = Math.max(0.36, 1 - (barIdx - 28) * 0.22);
          if (barIdx === 31) {
            var endCh = CHORD_LIBRARY[0];
            playRolledChord(endCh, tr, t, stepDur * 14, 0.19, false);
            playGlockenspiel(86 + tr, t + 0.18, stepDur * 12, 0.16);
          } else {
            playRolledChord(chordObj, tr, t, stepDur * 8.5, 0.16 * outFade, false);
          }
        } else if (sec === 'A') {
          playRolledChord(chordObj, tr, t, stepDur * 7.8, 0.15 * hVel, false);
        } else if (sec === 'A2') {
          playRolledChord(chordObj, tr, t, stepDur * 7.8, 0.18 * hVel, true);
        } else if (isChorus) {
          playRolledChord(chordObj, tr, t, stepDur * 7.8, 0.23 * hVel, true);
          playWarmOrchestraPad(chordObj, tr, t, stepDur * 8.4, 0.115);
        } else if (sec === 'Bridge') {
          playRolledChord(chordObj, tr, t, stepDur * 8.4, 0.13, false);
        } else if (isClimax) {
          // 升调终极高潮：极其饱满宽广的和声与温润圆号合声！
          playRolledChord(chordObj, tr, t, stepDur * 7.8, 0.27 * hVel, true);
          playWarmOrchestraPad(chordObj, tr, t, stepDur * 8.6, 0.165);
        }
      }

      // 副歌与终极高潮的强劲八分流动低音 + 十六分星光琶音推进！
      if (sec === 'A2' || isChorus || isClimax) {
        var arpSeq = [0, 1, 2, 3, 2, 1, 2, 3];
        var arpMidi = chordObj.notes[arpSeq[sub8]] + tr + (isClimax && sub8 >= 4 ? 12 : 0);
        playGrandPiano(arpMidi, hTime, stepDur * 2.4, (isClimax ? 0.13 : 0.095) * hVel, true);
        // 终极高潮加入半拍十六分星光加花，奔涌感拉满！
        if (isClimax) {
          var sub16Midi = chordObj.notes[(arpSeq[sub8] + 1) % 4] + tr + 12;
          playGlockenspiel(sub16Midi, hTime + stepDur * 0.5, stepDur * 1.6, 0.055);
        }
      }
      if ((isChorus || isClimax) && sub8 === 4) {
        playWarmBass(chordObj.bass + tr + 12, t, stepDur * 3.8, isClimax ? 0.26 : 0.20);
      }

      // 2. 交响打击乐律动（手机群奏模式自动柔化军鼓瞬态，百台手机同时外放宏大不杂乱！）
      var snareScale = phoneEnsembleMode ? 0.35 : 1.0;
      if (isClimax) {
        if (sub8 === 0 || sub8 === 3 || sub8 === 4 || (barIdx % 2 === 1 && sub8 === 6)) {
          playEpicKick(chordObj.bass + tr, t, sub8 === 0 ? 0.36 : 0.26);
        }
        if (sub8 === 2 || sub8 === 6) playWarmSnare(t, 0.22 * snareScale);
        if (barIdx === 27 && sub8 >= 5) playWarmSnare(t, (0.16 + (sub8 - 4) * 0.04) * snareScale);
      } else if (isChorus) {
        if (sub8 === 0 || sub8 === 4) playEpicKick(chordObj.bass + tr, t, 0.26);
        if (sub8 === 2 || sub8 === 6) playWarmSnare(t, 0.16 * snareScale);
      } else if (sec === 'A2' && barIdx >= 6) {
        if (sub8 === 0 || sub8 === 4) playEpicKick(chordObj.bass + tr, t, 0.15);
        if (barIdx === 7 && sub8 >= 4) playWarmSnare(t, (0.08 + (sub8 - 3) * 0.03) * snareScale);
      } else if (barIdx === 19 && sub8 >= 4) {
        playEpicKick(chordObj.bass, t, 0.15 + (sub8 - 3) * 0.04);
        playWarmSnare(t, (0.10 + (sub8 - 3) * 0.035) * snareScale);
      }

      // 3. 抓耳主旋律演奏（完整乐句 + 高潮双八度钟琴三层齐鸣！）
      var noteSpec = barData.barNotes[sub8];
      if (noteSpec) {
        var melMidi = noteSpec.midi + tr;
        var dur = stepDur * (noteSpec.dur || 3.4);

        if (isOutro) {
          var outFadeMel = Math.max(0.36, 1 - (barIdx - 28) * 0.22);
          playGrandPiano(melMidi, hTime, dur, 0.21 * outFadeMel, false);
        } else if (sec === 'A') {
          playGrandPiano(melMidi, hTime, dur, 0.24 * hVel, false);
        } else if (sec === 'A2') {
          playGrandPiano(melMidi, hTime, dur, 0.26 * hVel, true);
        } else if (isChorus) {
          playGrandPiano(melMidi, hTime, dur, 0.29 * hVel, true);
          playGlockenspiel(melMidi + 12, hTime + 0.01, dur * 0.85, 0.13 * hVel);
        } else if (sec === 'Bridge') {
          playGlockenspiel(melMidi, hTime, dur, 0.21 * hVel);
        } else if (isClimax) {
          // 终极升调史诗主奏：强奏双八度大钢琴 + 璀璨高八度钟琴三层爆发！
          playGrandPiano(melMidi, hTime, dur, 0.31 * hVel, true);
          playGrandPiano(melMidi - 12, hTime + 0.008, dur * 0.9, 0.19 * hVel, true);
          playGlockenspiel(melMidi + 12, hTime + 0.012, dur * 0.9, 0.18 * hVel);
        }

        if (callbacks.onScanStep) {
          var delayMs = Math.max(0, (t - ctx.currentTime) * 1000);
          setTimeout(function () {
            callbacks.onScanStep({
              mode: 'symphony',
              slot16: noteSpec.slot16 % 16,
              bar4: bar4,
              progress: Math.min(1, (barIdx * 8 + sub8) / (TOTAL_BARS * 8)),
              movName: movName,
              bloom: isChorus || isClimax,
              chord: chordObj,
              hasCrowdNote: true
            });
          }, delayMs);
        }
      }
    }

    function tick() {
      if (!running || !ctx) return;
      while (nextStepTime < ctx.currentTime + 0.15) {
        if (mode === 'gathering') {
          // 收集期保持安静等待，不自动重复循环播放
          nextStepTime = ctx.currentTime + 0.4;
          break;
        } else if (mode === 'symphony') {
          renderSymphonySub(symphBar, symphSub, nextStepTime);
          // 尾声最后 3 小节自然渐慢（Ritardando），极度温柔动人地落幕！
          var curStepDur = (symphBar >= 29) ? stepDur * (1 + (symphBar - 28) * 0.10) : stepDur;
          symphSub++;
          if (symphSub >= 8) {
            symphSub = 0;
            symphBar++;
            if (symphBar >= TOTAL_BARS) {
              mode = 'finale';
              if (callbacks.onSymphonyComplete) {
                setTimeout(function () { callbacks.onSymphonyComplete(); }, 1800);
              }
              return;
            }
          }
          nextStepTime += curStepDur;
        } else {
          nextStepTime = ctx.currentTime + 0.5;
          break;
        }
      }
    }

    return {
      CHORD_LIBRARY: CHORD_LIBRARY,
      PENTA_MIDIS: PENTA_MIDIS,
      PENTA_NAMES: PENTA_NAMES,
      start: function () {
        if (!init()) return;
        if (running) return;
        running = true;
        nextStepTime = ctx.currentTime + 0.05;
        tick();
        timer = setInterval(tick, 28);
      },
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.95, ctx.currentTime, 0.04);
      },
      isMuted: function () { return muted; },
      getMode: function () { return mode; },
      getChordSlots: function () { return displayChord4; },
      getCrowdChordCodes: function () {
        if (crowdChords.length === 0) {
          return displayChord4.map(function (id) { return CHORD_LIBRARY[id].code; });
        }
        return crowdChords.slice(-8).map(function (c) { return CHORD_LIBRARY[c.chordId].code; });
      },
      getCrowdStats: function () {
        return { notes: crowdNotes.length, chords: crowdChords.length };
      },

      plantNote: function (slot16, laneIdx, tag, color, silent) {
        var idx = ((slot16 % 16) + 16) % 16;
        var midi = PENTA_MIDIS[(laneIdx || 0) % PENTA_MIDIS.length];
        var name = PENTA_NAMES[(laneIdx || 0) % PENTA_NAMES.length];
        var entry = { midi: midi, name: name, slot16: idx, tag: tag, color: color };
        noteSlots[idx].push(entry);
        if (noteSlots[idx].length > 3) noteSlots[idx].shift();
        crowdNotes.push(entry);
        if (crowdNotes.length > 96) crowdNotes.shift();

        if (!silent && !muted) {
          var c = init();
          if (c) playGrandPiano(midi, c.currentTime + 0.005, 1.15, 0.38, true);
        }
        return { slot16: idx, midi: midi, name: name };
      },

      plantChord: function (bar4, chordId, tag, silent) {
        var idx = ((bar4 % 4) + 4) % 4;
        var cId = ((chordId % CHORD_LIBRARY.length) + CHORD_LIBRARY.length) % CHORD_LIBRARY.length;
        displayChord4[idx] = cId;
        var chordObj = CHORD_LIBRARY[cId];
        crowdChords.push({ chordId: cId, tag: tag || '观众', color: chordObj.color });
        if (crowdChords.length > 32) crowdChords.shift();

        if (!silent && !muted) {
          var c = init();
          if (c) {
            for (var i = 0; i < chordObj.notes.length; i++) {
              playGrandPiano(chordObj.notes[i], c.currentTime + 0.005 + i * 0.038, 1.25, 0.24, true);
            }
          }
        }
        return chordObj;
      },

      startSymphony: function (syncSeed) {
        init();
        compileCrowdSymphony(syncSeed);
        mode = 'symphony';
        symphBar = 0;
        symphSub = 0;
        if (ctx) nextStepTime = ctx.currentTime + 0.06;
        if (!running) this.start();
      },

      resetTree: function () {
        mode = 'gathering';
        gatherSlot = 0;
        symphBar = 0;
        symphSub = 0;
        crowdChords = [];
        crowdNotes = [];
        displayChord4 = [0, 1, 2, 3];
        for (var k = 0; k < 16; k++) noteSlots[k] = [];
        if (ctx) nextStepTime = ctx.currentTime + 0.05;
      }
    };
  }

  /** ==================== 观众手机端：纯净水晶钢琴发声器 ==================== */
  function createPhoneAudio() {
    var ctx = null;
    var master = null;
    var reverbSend = null;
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
        reverbSend = createHallReverb(ctx, master, 0.38);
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

    function playCrystalTone(freq, delaySec, vol, dur) {
      var now = ctx.currentTime + delaySec;
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, now);
      o2.frequency.setValueAtTime(freq * 2, now);
      var g2 = ctx.createGain();
      g2.gain.value = 0.22;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      o1.connect(g);
      o2.connect(g2); g2.connect(g);
      g.connect(master);
      g.connect(reverbSend);
      o1.start(now); o1.stop(now + dur + 0.04);
      o2.start(now); o2.stop(now + dur + 0.04);
    }

    return {
      PENTA_NAMES: PENTA_NAMES,
      CHORD_LIBRARY: CHORD_LIBRARY,
      init: init,
      setMuted: function (m) {
        muted = !!m;
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.88, ctx.currentTime, 0.03);
      },
      isMuted: function () { return muted; },
      playNoteThrow: function (laneIdx, bloomMode) {
        if (!init() || muted) return;
        var midi = PENTA_MIDIS[(laneIdx || 0) % PENTA_MIDIS.length];
        playCrystalTone(mtof(midi), 0, 0.28, 1.35);
        if (bloomMode) playCrystalTone(mtof(midi + 12), 0.04, 0.09, 1.0);
      },
      playChordThrow: function (chordId) {
        if (!init() || muted) return;
        var ch = CHORD_LIBRARY[(chordId || 0) % CHORD_LIBRARY.length];
        for (var i = 0; i < ch.notes.length; i++) {
          playCrystalTone(mtof(ch.notes[i] + 12), i * 0.05, 0.14, 1.4);
        }
      }
    };
  }

  window.TREE_AUDIO = {
    PENTA_NAMES: PENTA_NAMES,
    CHORD_LIBRARY: CHORD_LIBRARY,
    createStageSymphony: createStageSymphony,
    createPhoneAudio: createPhoneAudio
  };
})();
