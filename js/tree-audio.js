/**
 * 《音浪星树 v4》动态电影配乐级观众共创交响引擎（零刺耳锯齿 · 强动态起伏 · 无重复乐句）
 * - 32 小节完整六段式作曲结构（约 1 分 20 秒，前摇精炼、高潮昂扬不吵、尾声温柔渐弱）：
 *     A      (小节 0..3,  ~9s) : 初心前奏 · 精炼温暖独奏钢琴（陈述大家丢上去的原始和弦与音符）
 *     A'     (小节 4..7,  ~10s): 流动生长 · 八分流水竖琴 + 圆润低音，音符动机开始变奏发展
 *     B      (小节 8..15, ~19s): 昂扬副歌 · 重组观众和弦序列 + 温暖电影定音鼓 + 圆号质感柔和厚声部 + 高音区抬升
 *     Bridge (小节 16..19,~10s): 星空换气 · 鼓点骤停，晶莹钢片琴跨八度新乐句打破听感疲劳
 *     C      (小节 20..27,~19s): 终极高潮 · 慷慨激昂全编制爆发（澎湃定音鼓 + 双八度强奏钢琴 + 钢片琴 + 宽广温润合唱垫底，绝不刺耳！）
 *     Outro  (小节 28..31,~12s): 温柔落幕 · 编制逐层退去，慢慢温柔回归独奏钢琴收束在悠长主和弦
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function shuffleCopy(arr) {
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  // D 大调纯净五声音阶（任意组合 100% 和谐悦耳）
  var PENTA_MIDIS = [74, 76, 78, 81, 83]; // D5, E5, F#5, A5, B5
  var PENTA_NAMES = ['D5', 'E5', 'F#5', 'A5', 'B5'];

  // 4 种观众可抛射的和弦星团（开放钢琴排列 + 电影感 Add9）
  var CHORD_LIBRARY = [
    { id: 0, code: 'D',  label: 'D 晴空',  color: '#3bf0ff', bass: 50, notes: [62, 66, 69, 74], add9: 76 },
    { id: 1, code: 'A',  label: 'A 星光',  color: '#ffd479', bass: 45, notes: [57, 61, 64, 69], add9: 71 },
    { id: 2, code: 'Bm', label: 'Bm 微光', color: '#a78bfa', bass: 47, notes: [59, 62, 66, 71], add9: 73 },
    { id: 3, code: 'G',  label: 'G 暖风',  color: '#ff4fa3', bass: 43, notes: [55, 59, 62, 67], add9: 69 }
  ];

  // 不同段落专属的鲜明乐句节奏池（彻底杜绝一直重复同一句！）
  var RHYTHM_GENTLE = [
    [0, 3, 6],
    [0, 2, 5],
    [0, 4, 6],
    [0, 2, 4]
  ];
  var RHYTHM_SOARING = [
    [0, 2, 3, 5, 6],     // 昂扬推进切分
    [0, 1, 3, 4, 6, 7],  // 慷慨饱满连奏
    [0, 2, 4, 5, 7],     // 跃动上行副歌
    [0, 3, 4, 6, 7]      // 宏大史诗附点
  ];
  var RHYTHM_BRIDGE = [
    [0, 3, 5],
    [1, 4, 6],
    [0, 2, 6]
  ];

  var ARP_PATTERNS = [
    [0, 1, 2, 3, 2, 1, 2, 3],
    [0, 2, 1, 3, 2, 3, 1, 2],
    [0, 1, 3, 2, 0, 2, 3, 1],
    [0, 2, 3, 1, 2, 3, 2, 1]
  ];

  function createHallReverb(ctx, dest, wetVal) {
    var dL = ctx.createDelay(1.0);
    var dR = ctx.createDelay(1.0);
    dL.delayTime.value = 0.23;
    dR.delayTime.value = 0.345;

    var fbL = ctx.createGain();
    var fbR = ctx.createGain();
    fbL.gain.value = 0.38;
    fbR.gain.value = 0.35;

    var damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;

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

  /** ==================== 舞台大屏：动态电影配乐级观众共创引擎 ==================== */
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

    var bpm = 100;
    var beatDur = 60 / bpm;      // 0.60s
    var stepDur = beatDur * 0.5; // 0.30s，1小节 2.4s，32小节 ≈ 77s + 尾音 ≈ 82s！

    var mode = 'gathering';
    var nextStepTime = 0;
    var gatherSlot = 0;

    var crowdChords = [];
    var crowdNotes = [];
    var displayChord4 = [0, 1, 2, 3];
    var noteSlots = [];
    for (var i = 0; i < 16; i++) noteSlots.push([]);

    // 动态编译出的 32 小节专属交响总谱（每小节都有独立的和弦、变奏旋律与节奏计划！）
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
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 3.5;

        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.94;
        comp.connect(master);
        master.connect(ctx.destination);

        bus = ctx.createGain();
        bus.gain.value = 0.88;
        bus.connect(comp);

        reverbSend = createHallReverb(ctx, comp, 0.34);

        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    // ---------- 音乐厅乐器组（绝无刺耳锯齿波！温暖、饱满、昂扬却清澈） ----------

    /** 1. 音乐厅三角大钢琴（支持温柔/强奏动态音色亮度） */
    function playGrandPiano(midi, t, dur, vol, bright) {
      var freq = mtof(midi);

      var o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);

      var o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * 2, t);
      var g2 = ctx.createGain();
      g2.gain.setValueAtTime(bright ? 0.32 : 0.20, t);
      g2.gain.exponentialRampToValueAtTime(0.02, t + Math.min(0.45, dur));

      var o3 = ctx.createOscillator();
      o3.type = 'sine';
      o3.frequency.setValueAtTime(freq * 3, t);
      var g3 = ctx.createGain();
      g3.gain.setValueAtTime(bright ? 0.09 : 0.04, t);
      g3.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(bright ? 3600 : 2200, t);
      flt.frequency.exponentialRampToValueAtTime(850, t + dur);

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.01);
      env.gain.exponentialRampToValueAtTime(vol * 0.36, t + Math.min(0.50, dur * 0.45));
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

    /** 2. 璀璨钢片琴 / 星光竖琴 (Celesta) */
    function playCelesta(midi, t, dur, vol) {
      var freq = mtof(midi);
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);

      var oHi = ctx.createOscillator();
      oHi.type = 'sine';
      oHi.frequency.setValueAtTime(freq * 2, t);
      var gHi = ctx.createGain();
      gHi.gain.value = 0.16;

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.007);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(env);
      oHi.connect(gHi); gHi.connect(env);
      env.connect(bus);
      env.connect(reverbSend);

      o.start(t); o.stop(t + dur + 0.04);
      oHi.start(t); oHi.stop(t + dur + 0.04);
    }

    /** 3. 温润圆号/电影交响合声（纯正弦+低通三角波，厚实昂扬却绝对不吵！） */
    function playWarmBrassChoir(chordObj, t, dur, vol) {
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(980, t);
      flt.frequency.linearRampToValueAtTime(1450, t + dur * 0.45);
      flt.frequency.exponentialRampToValueAtTime(620, t + dur);

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.28);
      env.gain.setValueAtTime(vol * 0.88, t + dur * 0.68);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(env);
      env.connect(bus);
      env.connect(reverbSend);

      // 只取根音高八度 + 五音 + 三音，极度干净温暖
      var tones = [chordObj.notes[0], chordObj.notes[1], chordObj.notes[2]];
      for (var i = 0; i < tones.length; i++) {
        var o = ctx.createOscillator();
        o.type = i === 0 ? 'triangle' : 'sine';
        o.frequency.setValueAtTime(mtof(tones[i]), t);
        o.detune.setValueAtTime((i - 1) * 4, t);
        o.connect(flt);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }

    /** 4. 浑厚圆润低音（纯正弦+微三角泛音，像钢琴极低音区） */
    function playWarmBass(midi, t, dur, vol) {
      var freq = mtof(midi);
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);

      var oOct = ctx.createOscillator();
      oOct.type = 'triangle';
      oOct.frequency.setValueAtTime(freq * 2, t);
      var gOct = ctx.createGain();
      gOct.gain.value = 0.15;

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.03);
      env.gain.exponentialRampToValueAtTime(vol * 0.42, t + dur * 0.55);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(env);
      oOct.connect(gOct); gOct.connect(env);
      env.connect(bus);
      o.start(t); o.stop(t + dur + 0.05);
      oOct.start(t); oOct.stop(t + dur + 0.05);
    }

    /** 5. 电影感深沉定音鼓（Warm Timpani / Orchestral Kick，澎湃昂扬绝不刺耳） */
    function playTimpani(bassMidi, t, vol) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      var baseHz = Math.max(55, Math.min(110, mtof(bassMidi - 12)));
      o.frequency.setValueAtTime(baseHz * 2.1, t);
      o.frequency.exponentialRampToValueAtTime(baseHz, t + 0.09);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      o.connect(g);
      g.connect(bus);
      g.connect(reverbSend);
      o.start(t);
      o.stop(t + 0.36);
    }

    /** 6. 轻盈交响沙锤/星尘推进律动 */
    function playSoftShaker(t, vol) {
      if (!noiseBuf) return;
      var n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = 5400;
      flt.Q.value = 1.8;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      n.connect(flt); flt.connect(g); g.connect(bus);
      n.start(t); n.stop(t + 0.06);
    }

    function playRolledChord(chordObj, t, dur, vol, bright) {
      playWarmBass(chordObj.bass, t, dur, vol * 1.25);
      for (var i = 0; i < chordObj.notes.length; i++) {
        playGrandPiano(chordObj.notes[i], t + i * 0.026, dur * 0.92, vol * 0.62, bright);
      }
    }

    /** 收集期：安静清澈，只轻弹大家挂在树上的钢琴星音 */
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
     * 核心作曲编排器：
     * - 从观众真实丢上去的和弦与音符池里，为 6 个不同情绪段落分别合成**绝不重复**的和弦进行与变奏乐句！
     */
    function compileCrowdSymphony() {
      var baseChords = crowdChords.length > 0
        ? crowdChords.slice()
        : displayChord4.map(function (id) { return { chordId: id, tag: '树根', color: CHORD_LIBRARY[id].color }; });

      var baseNotes = crowdNotes.length > 0
        ? crowdNotes.slice()
        : [
            { midi: 74, name: 'D5', slot16: 0, tag: '星树', color: '#3bf0ff' },
            { midi: 78, name: 'F#5', slot16: 4, tag: '星树', color: '#ffd479' },
            { midi: 81, name: 'A5', slot16: 8, tag: '星树', color: '#a78bfa' },
            { midi: 83, name: 'B5', slot16: 12, tag: '星树', color: '#ff4fa3' }
          ];

      // 为不同段落准备不同的观众和弦重排组合，彻底告别“从头到尾同一套和弦循环”！
      var chordsA = baseChords;
      var chordsB = shuffleCopy(baseChords);        // 副歌随机重组观众和弦顺序
      var chordsBridge = baseChords.slice().reverse(); // 间奏倒序回望
      var chordsClimax = shuffleCopy(baseChords);   // 终极高潮全新昂扬组合

      // 为不同段落随机打乱/变奏观众的音符序列，确保乐句不断演进！
      var notesA = baseNotes;
      var notesA2 = baseNotes.slice().reverse();
      var notesB = shuffleCopy(baseNotes);
      var notesBridge = shuffleCopy(baseNotes);
      var notesClimax = shuffleCopy(baseNotes);

      symphBars = [];
      for (var b = 0; b < TOTAL_BARS; b++) {
        var sec = b < 4 ? 'A'
          : (b < 8 ? 'A2'
            : (b < 16 ? 'B'
              : (b < 20 ? 'Bridge'
                : (b < 28 ? 'C' : 'Outro'))));

        var chPool = sec === 'A' || sec === 'A2' ? chordsA
          : (sec === 'B' ? chordsB
            : (sec === 'Bridge' ? chordsBridge
              : (sec === 'C' ? chordsClimax : chordsA)));
        var ntPool = sec === 'A' ? notesA
          : (sec === 'A2' ? notesA2
            : (sec === 'B' ? notesB
              : (sec === 'Bridge' ? notesBridge : notesClimax)));

        var chordItem = chPool[b % chPool.length];
        var rhythm = (sec === 'B' || sec === 'C')
          ? pick(RHYTHM_SOARING)
          : (sec === 'Bridge' ? pick(RHYTHM_BRIDGE) : pick(RHYTHM_GENTLE));
        var arp = pick(ARP_PATTERNS);

        // 为这一小节的每个节奏点挑选具体的观众音符，并按段落情绪做自然音高发展（如高潮抬升、级进连音）
        var barNotes = {};
        for (var ri = 0; ri < rhythm.length; ri++) {
          var sub = rhythm[ri];
          var src = ntPool[(b * 3 + ri) % ntPool.length];
          var m = src.midi;
          // 副歌与终极高潮：把低一点的音符柔和推向更昂扬的旋律高音区
          if ((sec === 'B' || sec === 'C') && m < 78 && Math.random() < 0.55) {
            m += 12;
          }
          // 间奏：清透高八度星光变奏
          if (sec === 'Bridge') {
            m += 12;
          }
          barNotes[sub] = { midi: m, slot16: src.slot16, tag: src.tag };
        }

        symphBars.push({
          sec: sec,
          chordItem: chordItem,
          chordObj: CHORD_LIBRARY[chordItem.chordId % CHORD_LIBRARY.length],
          arp: arp,
          barNotes: barNotes,
          useAdd9: Math.random() < 0.42
        });
      }
    }

    function renderSymphonySub(barIdx, sub8, t) {
      var barData = symphBars[barIdx];
      if (!barData) return;

      var sec = barData.sec;
      var chordItem = barData.chordItem;
      var chordObj = barData.chordObj;
      var bar4 = barIdx % 4;
      var isClimax = (sec === 'C');
      var isChorus = (sec === 'B');
      var isOutro = (sec === 'Outro');

      var hasCrowdChords = crowdChords.length > 0;
      var movName = sec === 'A'
        ? (hasCrowdChords ? ('I · 初心前奏（' + chordItem.tag + ' · ' + chordObj.code + ' 和弦）') : 'I · 初心前奏（钢琴温柔陈述）')
        : (sec === 'A2'
          ? (hasCrowdChords ? ('II · 枝叶舒展（流动竖琴变奏 · ' + chordObj.code + '）') : 'II · 枝叶舒展（流动竖琴变奏）')
          : (sec === 'B'
            ? (hasCrowdChords ? ('III · 初次昂扬（重组和弦 · ' + chordObj.code + ' 副歌）') : 'III · 初次昂扬（副歌绽放）')
            : (sec === 'Bridge'
              ? 'IV · 星空换气（钢片琴清透间奏）'
              : (sec === 'C'
                ? 'V · 生命终极绽放（史诗高潮）'
                : 'VI · 星海余韵（温柔渐弱收尾）'))));

      var hTime = t + (Math.random() - 0.5) * 0.012;
      var hVel = 0.92 + Math.random() * 0.16;

      // 1. 和弦与温润电影合声层（前奏极简 -> 副歌厚实 -> 高潮澎湃 -> 尾声慢慢温柔抽离）
      if (sub8 === 0) {
        if (isOutro) {
          var outStep = barIdx - 28; // 0..3
          var outFade = Math.max(0.35, 1 - outStep * 0.22);
          if (barIdx === 31) {
            // 终章尾音：温柔悠长的 D 主和弦 + 星光余音
            var endCh = CHORD_LIBRARY[0];
            playRolledChord(endCh, t, stepDur * 13, 0.17, false);
            playCelesta(endCh.add9 + 12, t + 0.12, stepDur * 11, 0.10);
            playCelesta(86, t + 0.22, stepDur * 12, 0.15);
          } else {
            playRolledChord(chordObj, t, stepDur * 8.2, 0.15 * outFade, false);
          }
        } else if (sec === 'A') {
          playRolledChord(chordObj, t, stepDur * 7.8, 0.14 * hVel, false);
        } else if (sec === 'A2') {
          playRolledChord(chordObj, t, stepDur * 7.8, 0.16 * hVel, false);
          if (barData.useAdd9) playCelesta(chordObj.add9, t + 0.10, stepDur * 4.5, 0.055);
        } else if (isChorus) {
          playRolledChord(chordObj, t, stepDur * 7.8, 0.21 * hVel, true);
          playWarmBrassChoir(chordObj, t, stepDur * 8.2, 0.11);
        } else if (sec === 'Bridge') {
          playRolledChord(chordObj, t, stepDur * 8.2, 0.12, false);
        } else if (isClimax) {
          // 终极高潮：强力宽广滚奏和弦 + 饱满温润交响圆号合声（澎湃绝不刺耳！）
          playRolledChord(chordObj, t, stepDur * 7.8, 0.25 * hVel, true);
          playWarmBrassChoir(chordObj, t, stepDur * 8.4, 0.155);
          if (barData.useAdd9) playCelesta(chordObj.add9 + 12, t + 0.08, stepDur * 4.2, 0.085);
        }
      }

      // 高潮与副歌第 5 个八分音符（半小节重拍）：补强一记昂扬低音八度推进！
      if ((isChorus || isClimax) && sub8 === 4) {
        playWarmBass(chordObj.bass + 12, t, stepDur * 3.8, isClimax ? 0.24 : 0.18);
        playGrandPiano(chordObj.notes[2], t, stepDur * 3.5, isClimax ? 0.14 : 0.10, true);
      }

      // 2. 流动左手竖琴/钢琴伴奏织体（前奏留白 -> A2 展开 -> B/C 高速流动推进 -> Outro 渐退）
      if (sec === 'A2' || isChorus || isClimax) {
        var deg = barData.arp[sub8];
        var arpMidi = chordObj.notes[deg % chordObj.notes.length] + (isClimax && sub8 >= 4 ? 12 : 0);
        var arpVol = (sec === 'A2' ? 0.085 : (isChorus ? 0.105 : 0.125)) * hVel;
        playGrandPiano(arpMidi, hTime, stepDur * 2.5, arpVol, isChorus || isClimax);
        if (isClimax && sub8 % 2 === 1) {
          playCelesta(arpMidi + 12, hTime + 0.01, stepDur * 2.2, 0.068);
        }
      } else if (sec === 'Bridge' && (sub8 === 2 || sub8 === 6)) {
        playCelesta(chordObj.notes[2] + 12, hTime, stepDur * 3.0, 0.08);
      }

      // 3. 电影感定音鼓与沙锤律动（制造与前奏极强的动态起伏反差！）
      if (isClimax) {
        // 终极高潮：澎湃昂扬的四拍定音鼓推进 + 第 7 拍过门滚奏 + 沙锤
        if (sub8 === 0 || sub8 === 4 || (barIdx % 2 === 1 && sub8 === 6)) {
          playTimpani(chordObj.bass, t, sub8 === 0 ? 0.34 : 0.26);
        }
        if (barIdx === 27 && (sub8 === 5 || sub8 === 6 || sub8 === 7)) {
          playTimpani(chordObj.bass, t, 0.22 + (sub8 - 4) * 0.04);
        }
        if (sub8 % 2 === 1) playSoftShaker(t, 0.065);
      } else if (isChorus) {
        // 初次副歌：稳健有力的半小节定音鼓 + 轻盈沙锤
        if (sub8 === 0 || sub8 === 4) playTimpani(chordObj.bass, t, 0.24);
        if (sub8 === 2 || sub8 === 6) playSoftShaker(t, 0.042);
      } else if (sec === 'A2' && barIdx >= 6 && sub8 === 0) {
        // 渐入副歌前轻敲两声远景定音鼓做情绪起跳铺垫！
        playTimpani(chordObj.bass, t, 0.14);
      }

      // 4. 右手主旋律（每小节独特节奏与变奏音符，绝不机械重复！）
      var noteSpec = barData.barNotes[sub8];
      if (noteSpec && !isOutro) {
        var melMidi = noteSpec.midi;
        // 柔和装饰倚音
        if (Math.random() < 0.22 && sub8 > 0) {
          var pIdx = PENTA_MIDIS.indexOf(melMidi > 83 ? melMidi - 12 : melMidi);
          if (pIdx > 0) {
            playGrandPiano(PENTA_MIDIS[pIdx - 1] + (melMidi > 83 ? 12 : 0), Math.max(ctx.currentTime, hTime - 0.042), stepDur * 0.85, 0.11, isClimax);
          }
        }

        if (sec === 'A' || sec === 'A2') {
          playGrandPiano(melMidi, hTime, stepDur * 4.2, 0.22 * hVel, false);
        } else if (isChorus) {
          // 副歌：明亮强奏钢琴 + 高八度柔和星光点缀
          playGrandPiano(melMidi, hTime, stepDur * 4.0, 0.26 * hVel, true);
          playCelesta(melMidi + 12, hTime + 0.012, stepDur * 3.4, 0.11 * hVel);
        } else if (sec === 'Bridge') {
          // 间奏：清澈晶莹钢片琴独白
          playCelesta(melMidi, hTime, stepDur * 4.4, 0.20 * hVel);
        } else if (isClimax) {
          // 终极高潮：双八度慷慨强奏三角钢琴 + 璀璨高八度钢片琴三层齐鸣！
          playGrandPiano(melMidi, hTime, stepDur * 4.2, 0.28 * hVel, true);
          playGrandPiano(melMidi - 12, hTime + 0.008, stepDur * 3.8, 0.17 * hVel, true);
          playCelesta(melMidi + 12, hTime + 0.014, stepDur * 3.8, 0.17 * hVel);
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
              activeChordTag: chordItem.tag,
              hasCrowdNote: true
            });
          }, delayMs);
        }
      } else if (isOutro && barIdx < 31 && (sub8 === 0 || sub8 === 4)) {
        // 尾声慢慢温柔下来：极轻柔稀疏地回放几颗温暖钢琴音符
        var outFadeMel = Math.max(0.38, 1 - (barIdx - 28) * 0.24);
        var oNote = barData.barNotes[Object.keys(barData.barNotes)[0]];
        var oMidi = oNote ? (oNote.midi > 83 ? oNote.midi - 12 : oNote.midi) : 78;
        playGrandPiano(oMidi, hTime, stepDur * 6.5, 0.20 * outFadeMel, false);
        if (callbacks.onScanStep) {
          var dMs = Math.max(0, (t - ctx.currentTime) * 1000);
          setTimeout(function () {
            callbacks.onScanStep({
              mode: 'symphony',
              slot16: (oNote ? oNote.slot16 : 0) % 16,
              bar4: bar4,
              progress: Math.min(1, (barIdx * 8 + sub8) / (TOTAL_BARS * 8)),
              movName: movName,
              bloom: false,
              chord: chordObj,
              hasCrowdNote: true
            });
          }, dMs);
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
          // 尾声最后 3 小节微微放慢速度（Ritardando 渐慢呼吸），温柔落幕！
          var curStepDur = (symphBar >= 29) ? stepDur * (1 + (symphBar - 28) * 0.08) : stepDur;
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
        if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 0.94, ctx.currentTime, 0.04);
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
      o1.type = 'sine';
      o2.type = 'triangle';
      o1.frequency.setValueAtTime(freq, now);
      o2.frequency.setValueAtTime(freq * 2, now);
      var g2 = ctx.createGain();
      g2.gain.value = 0.16;

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.012);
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
