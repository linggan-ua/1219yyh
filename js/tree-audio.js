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

  function shuffleCopy(arr) {
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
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
    { id: 0, code: 'D',  label: 'D 晴空',  color: '#3bf0ff', bass: 50, notes: [62, 66, 69, 74], add9: 76 },
    { id: 1, code: 'A',  label: 'A 星光',  color: '#ffd479', bass: 45, notes: [57, 61, 64, 69], add9: 71 },
    { id: 2, code: 'Bm', label: 'Bm 微光', color: '#a78bfa', bass: 47, notes: [59, 62, 66, 71], add9: 73 },
    { id: 3, code: 'G',  label: 'G 暖风',  color: '#ff4fa3', bass: 43, notes: [55, 59, 62, 67], add9: 69 }
  ];
  var CHORD_ASUS4 = { id: 4, code: 'Asus4', color: '#ffd479', bass: 45, notes: [57, 62, 64, 69], add9: 71 };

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
        master.gain.value = muted ? 0.0001 : 0.95;
        comp.connect(master);
        master.connect(ctx.destination);

        bus = ctx.createGain();
        bus.gain.value = 0.88;
        bus.connect(comp);

        reverbSend = createHallReverb(ctx, comp, 0.34);

        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    // ---------- 高表现力音乐厅乐器组（清脆、通透、饱满、绝不刺耳！） ----------

    /** 1. 明亮清脆的音乐厅三角大钢琴（带清晰琴槌起音泛音，告别闷沉正弦感） */
    function playGrandPiano(midi, t, dur, vol, bright) {
      var freq = mtof(midi);

      var o1 = ctx.createOscillator();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(freq, t);

      var o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2, t);
      var g2 = ctx.createGain();
      g2.gain.setValueAtTime(bright ? 0.38 : 0.22, t);
      g2.gain.exponentialRampToValueAtTime(0.02, t + Math.min(0.42, dur));

      // 第 3、4 泛音赋予真实钢琴的清澈击弦颗粒感
      var o3 = ctx.createOscillator();
      o3.type = 'sine';
      o3.frequency.setValueAtTime(freq * 3, t);
      var g3 = ctx.createGain();
      g3.gain.setValueAtTime(bright ? 0.14 : 0.06, t);
      g3.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(bright ? 4800 : 2500, t);
      flt.frequency.exponentialRampToValueAtTime(bright ? 1400 : 880, t + dur);

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.007);
      env.gain.exponentialRampToValueAtTime(vol * 0.38, t + Math.min(0.45, dur * 0.42));
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o1.connect(flt);
      o2.connect(g2); g2.connect(flt);
      o3.connect(g3); g3.connect(flt);
      flt.connect(env);
      env.connect(bus);
      env.connect(reverbSend);

      o1.start(t); o1.stop(t + dur + 0.05);
      o2.start(t); o2.stop(t + dur + 0.05);
      o3.start(t); o3.stop(t + dur + 0.05);
    }

    /** 2. 璀璨钟琴 / 钢片琴（带极高透明泛音，高潮主奏极具史诗星光感） */
    function playGlockenspiel(midi, t, dur, vol) {
      var freq = mtof(midi);
      var o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);

      var o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2.756, t); // 真实钟琴金属非谐波起音，极清脆！
      var g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.11, t);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o1.connect(env);
      o2.connect(g2); g2.connect(env);
      env.connect(bus);
      env.connect(reverbSend);

      o1.start(t); o1.stop(t + dur + 0.04);
      o2.start(t); o2.stop(t + 0.18);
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

    /** 收集期：安静清澈，仅轻弹大家刚挂在树上的音符 */
    function renderGatherStep(slot16, t) {
      var bar4 = Math.floor(slot16 / 4);
      var chordObj = CHORD_LIBRARY[displayChord4[bar4] % CHORD_LIBRARY.length];
      var list = noteSlots[slot16];
      var hasCrowd = list && list.length > 0;

      if (hasCrowd) {
        playGrandPiano(list[list.length - 1].midi, t, beatDur * 1.6, 0.17, false);
      }

      if (callbacks.onScanStep) {
        var delayMs = Math.max(0, (t - ctx.currentTime) * 1000);
        setTimeout(function () {
          callbacks.onScanStep({
            mode: 'gathering',
            slot16: slot16,
            bar4: bar4,
            chord: chordObj,
            hasCrowdNote: hasCrowd
          });
        }, delayMs);
      }
    }

    /**
     * 核心作曲引擎：用观众的真实音符和和弦作为“灵感种子”，谱出真正有问句/答句/爬坡/升调高潮的抓耳旋律！
     */
    function compileCrowdSymphony() {
      var baseChords = crowdChords.length > 0
        ? crowdChords.slice()
        : displayChord4.map(function (id) { return { chordId: id, tag: '星树', color: CHORD_LIBRARY[id].color }; });

      var baseNotes = crowdNotes.length > 0
        ? crowdNotes.slice()
        : [
            { midi: 74, name: 'D5', slot16: 0, tag: '星树', color: '#3bf0ff' },
            { midi: 78, name: 'F#5', slot16: 4, tag: '星树', color: '#ffd479' },
            { midi: 81, name: 'A5', slot16: 8, tag: '星树', color: '#a78bfa' },
            { midi: 83, name: 'B5', slot16: 12, tag: '星树', color: '#ff4fa3' }
          ];

      var chordsChorus = shuffleCopy(baseChords);
      var chordsBridge = baseChords.slice().reverse();
      var chordsClimax = shuffleCopy(baseChords);

      var notesB = shuffleCopy(baseNotes);
      var notesClimax = shuffleCopy(baseNotes);

      symphBars = [];
      for (var b = 0; b < TOTAL_BARS; b++) {
        var sec = b < 4 ? 'A'
          : (b < 8 ? 'A2'
            : (b < 16 ? 'B'
              : (b < 20 ? 'Bridge'
                : (b < 28 ? 'C' : 'Outro'))));

        // 关键史诗设计：小节 20 起（终极高潮 C + 尾声 Outro）全曲华丽升全音转入辉煌的 E 大调 (+2 半音)！！
        var transpose = (b >= 20) ? 2 : 0;

        var chPool = (sec === 'A' || sec === 'A2') ? baseChords
          : (sec === 'B' ? chordsChorus
            : (sec === 'Bridge' ? chordsBridge : chordsClimax));
        var chordItem = chPool[b % chPool.length];
        var chordObj = CHORD_LIBRARY[chordItem.chordId % CHORD_LIBRARY.length];

        // 每到段落过渡收束小节（第 7、15、19 小节），自动注入极具期待感的 Asus4 属挂四过渡和弦！
        if (b === 7 || b === 15 || b === 19) {
          chordObj = CHORD_ASUS4;
        }

        // 用观众真实音符作为“骨架锚点”，再用级进经过音 & 上行爬坡织出真正能哼唱的乐句！
        var ntPool = (sec === 'B') ? notesB : (sec === 'C' ? notesClimax : baseNotes);
        var seedA = ntPool[(b * 2) % ntPool.length];
        var seedB = ntPool[(b * 2 + 1) % ntPool.length];
        var idxA = nearestScaleIdx(seedA.midi);
        var idxB = nearestScaleIdx(seedB.midi);

        // 根据段落塑造截然不同的旋律轮廓（Contour）
        var barNotes = {};
        if (sec === 'A') {
          // 前奏：清晰抒情的 3~4 音问句/答句
          barNotes[0] = { midi: D_MAJOR_SCALE[idxA], slot16: seedA.slot16, dur: 3.4 };
          barNotes[3] = { midi: D_MAJOR_SCALE[Math.min(D_MAJOR_SCALE.length - 1, idxA + 1)], slot16: seedA.slot16, dur: 2.2 };
          barNotes[5] = { midi: D_MAJOR_SCALE[idxB], slot16: seedB.slot16, dur: 3.6 };
        } else if (sec === 'A2') {
          // 爬坡段：阶梯级进上行，把情绪稳步推向副歌！
          var stepDir = (b % 2 === 0) ? 1 : -1;
          barNotes[0] = { midi: D_MAJOR_SCALE[idxA], slot16: seedA.slot16, dur: 2.4 };
          barNotes[2] = { midi: D_MAJOR_SCALE[Math.max(4, Math.min(15, idxA + stepDir))], slot16: seedA.slot16, dur: 2.0 };
          barNotes[4] = { midi: D_MAJOR_SCALE[idxB], slot16: seedB.slot16, dur: 2.2 };
          barNotes[6] = { midi: D_MAJOR_SCALE[Math.max(4, Math.min(16, idxB + 1))], slot16: seedB.slot16, dur: 2.6 };
          if (b === 7) barNotes[7] = { midi: D_MAJOR_SCALE[Math.min(16, idxB + 2)], slot16: seedB.slot16, dur: 1.8 };
        } else if (sec === 'B') {
          // 副歌：高亢切分记忆点 Hook（高音区长音 + 灵动八分切分答句）
          var hiA = Math.min(16, idxA + 2);
          var hiB = Math.min(16, idxB + 2);
          barNotes[0] = { midi: D_MAJOR_SCALE[hiA], slot16: seedA.slot16, dur: 3.4 };
          barNotes[3] = { midi: D_MAJOR_SCALE[Math.max(6, hiA - 1)], slot16: seedA.slot16, dur: 1.6 };
          barNotes[4] = { midi: D_MAJOR_SCALE[hiB], slot16: seedB.slot16, dur: 2.4 };
          barNotes[6] = { midi: D_MAJOR_SCALE[Math.min(16, hiB + 1)], slot16: seedB.slot16, dur: 1.6 };
          barNotes[7] = { midi: D_MAJOR_SCALE[Math.min(16, hiB + 2)], slot16: seedB.slot16, dur: 1.8 };
        } else if (sec === 'Bridge') {
          // 星空换气间奏：空灵高八度错落长音，瞬间耳目一新！
          barNotes[0] = { midi: D_MAJOR_SCALE[Math.min(17, idxA + 4)], slot16: seedA.slot16, dur: 4.0 };
          barNotes[4] = { midi: D_MAJOR_SCALE[Math.min(17, idxB + 3)], slot16: seedB.slot16, dur: 3.8 };
          if (b % 2 === 1) barNotes[6] = { midi: D_MAJOR_SCALE[Math.min(17, idxB + 5)], slot16: seedB.slot16, dur: 2.6 };
        } else if (sec === 'C') {
          // 终极升调高潮：慷慨激昂、饱满连贯的史诗副歌大主题！
          var clA = Math.min(16, idxA + 3);
          var clB = Math.min(16, idxB + 3);
          barNotes[0] = { midi: D_MAJOR_SCALE[clA], slot16: seedA.slot16, dur: 3.2 };
          barNotes[2] = { midi: D_MAJOR_SCALE[Math.min(17, clA + 1)], slot16: seedA.slot16, dur: 1.6 };
          barNotes[3] = { midi: D_MAJOR_SCALE[clA], slot16: seedA.slot16, dur: 1.6 };
          barNotes[4] = { midi: D_MAJOR_SCALE[clB], slot16: seedB.slot16, dur: 2.4 };
          barNotes[6] = { midi: D_MAJOR_SCALE[Math.min(17, clB + 1)], slot16: seedB.slot16, dur: 1.6 };
          barNotes[7] = { midi: D_MAJOR_SCALE[Math.min(17, clB + 2)], slot16: seedB.slot16, dur: 2.0 };
        } else {
          // 温柔尾声：稀疏回望最初的观众音符
          barNotes[0] = { midi: D_MAJOR_SCALE[idxA], slot16: seedA.slot16, dur: 5.5 };
          if (b < 30) barNotes[4] = { midi: D_MAJOR_SCALE[idxB], slot16: seedB.slot16, dur: 5.0 };
        }

        symphBars.push({
          sec: sec,
          transpose: transpose,
          chordItem: chordItem,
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
      var hasCrowdChords = crowdChords.length > 0;

      var movName = sec === 'A'
        ? (hasCrowdChords ? ('I · 初心前奏（' + chordItem.tag + ' · ' + chordObj.code + ' 和弦）') : 'I · 初心前奏（钢琴温柔陈述）')
        : (sec === 'A2'
          ? 'II · 枝叶舒展（旋律爬坡 · 竖琴涌入）'
          : (sec === 'B'
            ? (hasCrowdChords ? ('III · 昂扬副歌（重组和弦 · ' + chordObj.code + '）') : 'III · 昂扬副歌（光羽初绽）')
            : (sec === 'Bridge'
              ? 'IV · 星空换气（清透钟琴间奏）'
              : (sec === 'C'
                ? 'V · 终极生命绽放（升调史诗高潮 · E大调）'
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

      // 2. 交响打击乐律动（制造与前奏极强的昂扬爆发对比，又清澈不吵！）
      if (isClimax) {
        if (sub8 === 0 || sub8 === 3 || sub8 === 4 || (barIdx % 2 === 1 && sub8 === 6)) {
          playEpicKick(chordObj.bass + tr, t, sub8 === 0 ? 0.38 : 0.28);
        }
        if (sub8 === 2 || sub8 === 6) playWarmSnare(t, 0.22);
        if (barIdx === 27 && sub8 >= 5) playWarmSnare(t, 0.16 + (sub8 - 4) * 0.04);
      } else if (isChorus) {
        if (sub8 === 0 || sub8 === 4) playEpicKick(chordObj.bass + tr, t, 0.28);
        if (sub8 === 2 || sub8 === 6) playWarmSnare(t, 0.16);
      } else if (sec === 'A2' && barIdx >= 6) {
        if (sub8 === 0 || sub8 === 4) playEpicKick(chordObj.bass + tr, t, 0.16);
        if (barIdx === 7 && sub8 >= 4) playWarmSnare(t, 0.08 + (sub8 - 3) * 0.03);
      } else if (barIdx === 19 && sub8 >= 4) {
        // 转调前 4 拍滚鼓起跳！
        playEpicKick(chordObj.bass, t, 0.15 + (sub8 - 3) * 0.04);
        playWarmSnare(t, 0.10 + (sub8 - 3) * 0.035);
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
          renderGatherStep(gatherSlot, nextStepTime);
          gatherSlot = (gatherSlot + 1) % 16;
          nextStepTime += beatDur;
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

      plantNote: function (slot16, laneIdx, tag, color) {
        var idx = ((slot16 % 16) + 16) % 16;
        var midi = PENTA_MIDIS[(laneIdx || 0) % PENTA_MIDIS.length];
        var name = PENTA_NAMES[(laneIdx || 0) % PENTA_NAMES.length];
        var entry = { midi: midi, name: name, slot16: idx, tag: tag, color: color };
        noteSlots[idx].push(entry);
        if (noteSlots[idx].length > 3) noteSlots[idx].shift();
        crowdNotes.push(entry);
        if (crowdNotes.length > 96) crowdNotes.shift();

        if (ctx && !muted) playGrandPiano(midi, ctx.currentTime, 0.9, 0.11, false);
        return { slot16: idx, midi: midi, name: name };
      },

      plantChord: function (bar4, chordId, tag) {
        var idx = ((bar4 % 4) + 4) % 4;
        var cId = ((chordId % CHORD_LIBRARY.length) + CHORD_LIBRARY.length) % CHORD_LIBRARY.length;
        displayChord4[idx] = cId;
        var chordObj = CHORD_LIBRARY[cId];
        crowdChords.push({ chordId: cId, tag: tag || '观众', color: chordObj.color });
        if (crowdChords.length > 32) crowdChords.shift();

        if (ctx && !muted) {
          for (var i = 0; i < chordObj.notes.length; i++) {
            playGrandPiano(chordObj.notes[i], ctx.currentTime + i * 0.042, 1.0, 0.085, false);
          }
        }
        return chordObj;
      },

      startSymphony: function () {
        init();
        compileCrowdSymphony();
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
