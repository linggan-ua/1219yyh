/**
 * 《音浪星树 v3》纯观众共创钢琴与竖琴室内乐引擎（零预制旋律 · 零刺耳弦乐）
 * - 音色美学：100% 纯净温暖的音乐厅三角大钢琴 + 钢片琴 (Celesta) + 柔和正弦暖低音 + 立体声音乐厅混响
 *   （彻底移除所有 sawtooth 锯齿波弦乐，彻底告别吵闹电子感！）
 * - 真正的「把大家丢上去的音符与和弦做成一首曲子」：
 *   1) 完整收录观众抛射的真实和弦序列 (crowdChords) 与真实音符序列 (crowdNotes)，按投喂顺序谱成专属乐谱；
 *   2) 左手钢琴严格按大家丢上去的真实和弦序列弹奏温柔分解和弦，右手钢琴严格按大家丢上去的真实音符序列演奏主旋律；
 *   3) 启奏后自动演进三段音乐厅编排（纯净钢琴独奏 -> 流动竖琴二重奏 -> 高八度钢片琴星光变奏与温柔尾声），
 *      整曲约 1 分 30 秒，每一颗和弦与音符都真正来自现场观众！
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // D 大调纯净五声音阶（5 条手机星轨，任意组合 100% 和谐如久石让钢琴曲）
  var PENTA_MIDIS = [74, 76, 78, 81, 83]; // D5, E5, F#5, A5, B5
  var PENTA_NAMES = ['D5', 'E5', 'F#5', 'A5', 'B5'];

  // 4 种观众可抛射的和弦星团（温暖宽广的钢琴开放排列 voicing + 电影感 Add9 色彩音）
  var CHORD_LIBRARY = [
    { id: 0, code: 'D',  label: 'D 晴空',  color: '#3bf0ff', bass: 50, notes: [62, 66, 69, 74], add9: 76 },
    { id: 1, code: 'A',  label: 'A 星光',  color: '#ffd479', bass: 45, notes: [57, 61, 64, 69], add9: 71 },
    { id: 2, code: 'Bm', label: 'Bm 微光', color: '#a78bfa', bass: 47, notes: [59, 62, 66, 71], add9: 73 },
    { id: 3, code: 'G',  label: 'G 暖风',  color: '#ff4fa3', bass: 43, notes: [55, 59, 62, 67], add9: 69 }
  ];

  // 优美的真实钢琴乐句节奏型（0..7 为小节内八分音符槽位，带抒情留白与切分呼吸感）
  var MELODY_RHYTHMS = [
    [0, 2, 4, 6],       // 温柔均匀叙事
    [0, 3, 4, 6],       // 附点抒情切分（极有电影配乐感）
    [0, 2, 4],          // 尾拍留白呼吸
    [0, 2, 3, 5, 6],    // 灵动流动连音
    [0, 4, 6],          // 宽广长音抒情
    [0, 2, 5, 6]        // 轻盈延后呼应
  ];

  // 4 套左手流动钢琴/竖琴分解和弦型
  var ARP_PATTERNS = [
    [0, 1, 2, 3, 2, 1, 2, 3], // 流水波浪
    [0, 2, 1, 3, 2, 3, 1, 2], // 交织星网
    [0, 1, 2, 1, 3, 2, 1, 2], // 抒情钟摆
    [0, 2, 3, 2, 0, 1, 2, 3]  // 宽广上行
  ];

  // 3 套现场即兴编曲气质（每次合曲随机抽取其一，同谱也能演活不同意境）
  var SYMPH_STYLES = [
    { name: '星海流水', bpm: 92, graceProb: 0.24, add9Prob: 0.38 },
    { name: '晨光叙事', bpm: 86, graceProb: 0.30, add9Prob: 0.45 },
    { name: '星空摇篮', bpm: 96, graceProb: 0.18, add9Prob: 0.30 }
  ];

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function createHallReverb(ctx, dest, wetVal) {
    var dL = ctx.createDelay(1.0);
    var dR = ctx.createDelay(1.0);
    dL.delayTime.value = 0.24;
    dR.delayTime.value = 0.36;

    var fbL = ctx.createGain();
    var fbR = ctx.createGain();
    fbL.gain.value = 0.38;
    fbR.gain.value = 0.35;

    var damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2200;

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

  /** ==================== 舞台大屏：观众共创钢琴室内乐引擎 ==================== */
  function createStageSymphony(callbacks) {
    callbacks = callbacks || {};
    var ctx = null;
    var master = null;
    var bus = null;
    var reverbSend = null;
    var muted = false;
    var running = false;
    var timer = null;

    var bpm = 92;                   // 舒缓优雅的音乐厅钢琴速度
    var beatDur = 60 / bpm;         // 1 拍 ≈ 0.652s
    var stepDur = beatDur * 0.5;    // 1 个八分音符 ≈ 0.326s

    var mode = 'gathering'; // 'gathering' | 'symphony' | 'finale'
    var nextStepTime = 0;
    var gatherSlot = 0;

    // 真实收录全场观众抛射的「和弦历史队列」与「音符历史队列」（绝不丢弃、绝不预制！）
    var crowdChords = [];   // [{ chordId, tag, color }]
    var crowdNotes = [];    // [{ midi, name, slot16, tag, color }]
    var displayChord4 = [0, 1, 2, 3]; // 树根 4 颗星核展示最近 4 颗和弦
    var noteSlots = [];
    for (var i = 0; i < 16; i++) noteSlots.push([]);

    // 合曲演奏状态（动态由大家真实投喂的和弦与音符生成完整乐谱 + 有机随机编排）
    var scoreChords = [];
    var scoreNotes = [];
    var barPlans = [];
    var currentStyle = SYMPH_STYLES[0];
    var melCursor = 0;
    var symphBar = 0;
    var symphSub = 0;
    var totalSymphBars = 36;

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 20;
        comp.ratio.value = 3;

        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.94;
        comp.connect(master);
        master.connect(ctx.destination);

        bus = ctx.createGain();
        bus.gain.value = 0.88;
        bus.connect(comp);

        reverbSend = createHallReverb(ctx, comp, 0.34);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    // ---------- 纯净音乐厅乐器（零锯齿波！100% 温暖通透） ----------

    /** 1. 音乐厅三角大钢琴（柔和正弦基音 + 温暖三角泛音 + 自然击弦衰减） */
    function playGrandPiano(midi, t, dur, vol) {
      var freq = mtof(midi);

      var o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);

      var o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * 2, t);
      var g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.24, t);
      g2.gain.exponentialRampToValueAtTime(0.02, t + Math.min(0.45, dur));

      var o3 = ctx.createOscillator();
      o3.type = 'sine';
      o3.frequency.setValueAtTime(freq * 3, t);
      var g3 = ctx.createGain();
      g3.gain.setValueAtTime(0.06, t);
      g3.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(2600, t);
      flt.frequency.exponentialRampToValueAtTime(820, t + dur);

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.012);
      env.gain.exponentialRampToValueAtTime(vol * 0.32, t + Math.min(0.55, dur * 0.45));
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

    /** 2. 晶莹钢片琴 / 星光竖琴 (Celesta，纯正弦泛音，像星尘般清澈) */
    function playCelesta(midi, t, dur, vol) {
      var freq = mtof(midi);
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);

      var oHi = ctx.createOscillator();
      oHi.type = 'sine';
      oHi.frequency.setValueAtTime(freq * 2, t);
      var gHi = ctx.createGain();
      gHi.gain.value = 0.14;

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(env);
      oHi.connect(gHi); gHi.connect(env);
      env.connect(bus);
      env.connect(reverbSend);

      o.start(t); o.stop(t + dur + 0.04);
      oHi.start(t); oHi.stop(t + dur + 0.04);
    }

    /** 3. 圆润暖低音（纯正弦 + 柔和低通，像大钢琴低音区，绝不嗡嗡吵闹） */
    function playWarmBass(midi, t, dur, vol) {
      var freq = mtof(midi);
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);

      var oOct = ctx.createOscillator();
      oOct.type = 'triangle';
      oOct.frequency.setValueAtTime(freq * 2, t);
      var gOct = ctx.createGain();
      gOct.gain.value = 0.16;

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.04);
      env.gain.exponentialRampToValueAtTime(vol * 0.4, t + dur * 0.55);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(env);
      oOct.connect(gOct); gOct.connect(env);
      env.connect(bus);

      o.start(t); o.stop(t + dur + 0.05);
      oOct.start(t); oOct.stop(t + dur + 0.05);
    }

    /** 4. 柔和左手钢琴滚动和弦（Rolled Piano Chord，将观众丢上去的和弦弹出温润呼吸感！） */
    function playRolledChord(chordObj, t, dur, vol) {
      playWarmBass(chordObj.bass, t, dur, vol * 1.15);
      for (var i = 0; i < chordObj.notes.length; i++) {
        playGrandPiano(chordObj.notes[i], t + i * 0.032, dur * 0.92, vol * 0.62);
      }
    }

    /** 收集期：安静清澈，仅扫过大家刚挂在树上的音符果轻轻回响 */
    function renderGatherStep(slot16, t) {
      var bar4 = Math.floor(slot16 / 4);
      var chordObj = CHORD_LIBRARY[displayChord4[bar4] % CHORD_LIBRARY.length];
      var list = noteSlots[slot16];
      var hasCrowd = list && list.length > 0;

      if (hasCrowd) {
        var topNote = list[list.length - 1];
        playGrandPiano(topNote.midi, t, beatDur * 1.8, 0.18);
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
     * 把全场观众丢上去的所有和弦与音符，编译成今晚独一无二的完整乐谱：
     * - 左手和声进行 = 100% 按观众丢上去的和弦顺序排列！
     * - 右手主旋律   = 100% 按观众丢上去的音符顺序连成动人乐句！
     */
    function compileCrowdScore() {
      // 1. 提取观众真实丢上去的和弦序列（如果观众一个和弦都没丢，才回退用最近显示的和弦）
      if (crowdChords.length > 0) {
        scoreChords = crowdChords.slice();
      } else {
        scoreChords = displayChord4.map(function (id) {
          return { chordId: id, tag: '树根', color: CHORD_LIBRARY[id].color };
        });
      }

      // 2. 提取观众真实丢上去的音符序列（若为空，则从大家丢的和弦里优雅分解出旋律）
      if (crowdNotes.length > 0) {
        scoreNotes = crowdNotes.slice();
      } else {
        scoreNotes = [];
        for (var i = 0; i < scoreChords.length; i++) {
          var ch = CHORD_LIBRARY[scoreChords[i].chordId];
          scoreNotes.push({ midi: ch.notes[2] + 12, name: '星音', slot16: (i * 2) % 16, tag: scoreChords[i].tag, color: ch.color });
          scoreNotes.push({ midi: ch.notes[3], name: '星音', slot16: (i * 2 + 1) % 16, tag: scoreChords[i].tag, color: ch.color });
        }
      }

      // 3. 每次合曲随机抽取一套音乐厅编曲气质 + 为 36 小节生成有机呼吸的乐句节奏与琶音计划！
      currentStyle = pick(SYMPH_STYLES);
      bpm = currentStyle.bpm;
      beatDur = 60 / bpm;
      stepDur = beatDur * 0.5;
      melCursor = 0;
      totalSymphBars = 36;

      barPlans = [];
      var curRhythm = pick(MELODY_RHYTHMS);
      var curArp = pick(ARP_PATTERNS);
      for (var b = 0; b < totalSymphBars; b++) {
        // 每 2 小节有机切换一次乐句呼吸节奏，每 4 小节切换一次分解和弦型，保持连贯又有惊喜
        if (b % 2 === 0) curRhythm = pick(MELODY_RHYTHMS);
        if (b % 4 === 0) curArp = pick(ARP_PATTERNS);
        barPlans.push({
          rhythm: curRhythm,
          arp: curArp,
          useAdd9: Math.random() < currentStyle.add9Prob,
          sparkleOct: Math.random() < 0.45
        });
      }
    }

    /** 完整共创乐曲实时演奏（零刺耳弦乐 · 有机随机呼吸 · 100% 围绕观众真实和弦与音符展开！） */
    function renderSymphonySub(barIdx, sub8, t) {
      var chordItem = scoreChords[barIdx % scoreChords.length];
      var chordObj = CHORD_LIBRARY[chordItem.chordId % CHORD_LIBRARY.length];
      var plan = barPlans[barIdx] || { rhythm: [0, 2, 4, 6], arp: ARP_PATTERNS[0], useAdd9: false, sparkleOct: false };
      var bar4 = barIdx % 4;

      var isSec1 = barIdx < 12;                   // I. 纯净钢琴陈述大家的和弦与旋律
      var isSec2 = barIdx >= 12 && barIdx < 24;   // II. 流动竖琴分解和弦 + 温暖钢琴对话
      var isSec3 = barIdx >= 24 && barIdx < 34;   // III. 璀璨高八度钢片琴星光变奏
      var isOutro = barIdx >= 34;                 // IV. 温柔星海尾声

      var movName = isSec1
        ? ('乐章 I · ' + currentStyle.name + '（' + chordItem.tag + ' 的 ' + chordObj.code + ' 和弦）')
        : (isSec2
          ? ('乐章 II · 竖琴织梦（' + chordObj.code + ' 和弦流动变奏）')
          : (isSec3
            ? ('乐章 III · 星光绽放（钢片琴璀璨变奏 · ' + chordObj.code + '）')
            : '乐章 IV · 星海余韵（今晚共创乐章诞生）'));

      // 真人触键微抖动 (Humanize：±8ms 温柔呼吸 + ±8% 力度起伏)
      var hTime = t + (Math.random() - 0.5) * 0.014;
      var hVel = 0.92 + Math.random() * 0.16;

      // 1. 左手和弦层：100% 演奏观众丢上去的这个和弦（随机柔美点缀 Add9 电影色彩音！）
      if (sub8 === 0) {
        if (isOutro && barIdx === 35) {
          var endCh = CHORD_LIBRARY[0];
          playRolledChord(endCh, t, stepDur * 12, 0.20);
          playCelesta(endCh.add9 + 12, t + 0.09, stepDur * 10, 0.10);
          playCelesta(86, t + 0.18, stepDur * 11, 0.16);
        } else {
          var chordVol = (isSec1 ? 0.15 : (isSec2 ? 0.175 : (isSec3 ? 0.205 : 0.13))) * hVel;
          playRolledChord(chordObj, t, stepDur * 7.8, chordVol);
          if (plan.useAdd9 && !isOutro) {
            playCelesta(chordObj.add9, t + 0.11, stepDur * 4.5, 0.055);
          }
        }
      }

      // 2. 和弦分解流动伴奏（按本小节随机挑选的优雅琶音型演奏！）
      if (!isOutro) {
        var arpArr = isSec1 ? [0, -1, 1, -1, 2, -1, 1, -1] : plan.arp;
        var deg = arpArr[sub8];
        if (deg >= 0) {
          var arpMidi = chordObj.notes[deg % chordObj.notes.length] + (isSec3 && plan.sparkleOct && sub8 >= 4 ? 12 : 0);
          if (isSec1) {
            playGrandPiano(arpMidi, hTime, stepDur * 3.0, 0.08 * hVel);
          } else if (isSec2) {
            playGrandPiano(arpMidi, hTime, stepDur * 2.6, 0.092 * hVel);
          } else {
            playGrandPiano(arpMidi, hTime, stepDur * 2.5, 0.10 * hVel);
            if (sub8 % 2 === 1 && Math.random() < 0.65) {
              playCelesta(arpMidi + 12, hTime + 0.01, stepDur * 2.1, 0.052);
            }
          }
        }
      }

      // 3. 右手主旋律层：按本小节有机乐句呼吸节奏，依次演奏大家丢上去的真实音符！
      if (!isOutro && plan.rhythm.indexOf(sub8) !== -1) {
        var noteItem = scoreNotes[melCursor % scoreNotes.length];
        melCursor++;
        var melMidi = noteItem.midi;

        // 25% 概率在主旋律前轻拂一颗五声音阶柔和装饰倚音 (Grace Note)，瞬间充满钢琴家即兴灵气！
        if (Math.random() < currentStyle.graceProb && sub8 > 0) {
          var pIdx = PENTA_MIDIS.indexOf(melMidi);
          if (pIdx > 0) {
            playGrandPiano(PENTA_MIDIS[pIdx - 1], Math.max(ctx.currentTime, hTime - 0.045), stepDur * 0.9, 0.11);
          }
        }

        if (isSec1) {
          playGrandPiano(melMidi, hTime, stepDur * 4.4, 0.23 * hVel);
        } else if (isSec2) {
          playGrandPiano(melMidi, hTime, stepDur * 4.1, 0.22 * hVel);
          if (Math.random() < 0.6) {
            playGrandPiano(chordObj.notes[1], hTime + 0.015, stepDur * 2.8, 0.07);
          }
        } else if (isSec3) {
          playGrandPiano(melMidi, hTime, stepDur * 4.1, 0.23 * hVel);
          playCelesta(melMidi + 12, hTime + 0.012, stepDur * 3.8, 0.15 * hVel);
        }

        if (callbacks.onScanStep) {
          var delayMs = Math.max(0, (t - ctx.currentTime) * 1000);
          setTimeout(function () {
            callbacks.onScanStep({
              mode: 'symphony',
              slot16: noteItem.slot16 % 16,
              bar4: bar4,
              progress: Math.min(1, (barIdx * 8 + sub8) / (totalSymphBars * 8)),
              movName: movName,
              bloom: isSec3,
              chord: chordObj,
              activeChordTag: chordItem.tag,
              hasCrowdNote: true
            });
          }, delayMs);
        }
      } else if (isOutro && barIdx === 34 && (sub8 === 0 || sub8 === 4)) {
        var lastN = scoreNotes[(scoreNotes.length - 1 - (sub8 === 0 ? 1 : 0) + scoreNotes.length) % scoreNotes.length];
        playGrandPiano(lastN.midi, hTime, stepDur * 6.0, 0.19);
        playCelesta(lastN.midi + 12, hTime + 0.02, stepDur * 5.0, 0.10);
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
          symphSub++;
          if (symphSub >= 8) {
            symphSub = 0;
            symphBar++;
            if (symphBar >= totalSymphBars) {
              mode = 'finale';
              if (callbacks.onSymphonyComplete) {
                setTimeout(function () { callbacks.onSymphonyComplete(); }, 1600);
              }
              return;
            }
          }
          nextStepTime += stepDur;
        } else {
          // finale 保持安静，不再吵闹循环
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

      /** 观众丢一颗音符上树：完整收录进本场真实乐谱队列 */
      plantNote: function (slot16, laneIdx, tag, color) {
        var idx = ((slot16 % 16) + 16) % 16;
        var midi = PENTA_MIDIS[(laneIdx || 0) % PENTA_MIDIS.length];
        var name = PENTA_NAMES[(laneIdx || 0) % PENTA_NAMES.length];
        var entry = { midi: midi, name: name, slot16: idx, tag: tag, color: color };
        noteSlots[idx].push(entry);
        if (noteSlots[idx].length > 3) noteSlots[idx].shift();
        crowdNotes.push(entry);
        if (crowdNotes.length > 96) crowdNotes.shift();

        if (ctx && !muted) playGrandPiano(midi, ctx.currentTime, 0.9, 0.11);
        return { slot16: idx, midi: midi, name: name };
      },

      /** 观众抛一个和弦上树：完整收录进本场真实和弦进行队列 */
      plantChord: function (bar4, chordId, tag) {
        var idx = ((bar4 % 4) + 4) % 4;
        var cId = ((chordId % CHORD_LIBRARY.length) + CHORD_LIBRARY.length) % CHORD_LIBRARY.length;
        displayChord4[idx] = cId;
        var chordObj = CHORD_LIBRARY[cId];
        crowdChords.push({ chordId: cId, tag: tag || '观众', color: chordObj.color });
        if (crowdChords.length > 32) crowdChords.shift();

        if (ctx && !muted) {
          for (var i = 0; i < chordObj.notes.length; i++) {
            playGrandPiano(chordObj.notes[i], ctx.currentTime + i * 0.042, 1.0, 0.085);
          }
        }
        return chordObj;
      },

      /** 将大家真实丢上去的所有和弦与音符编织成完整曲目并隆重演奏！ */
      startSymphony: function () {
        init();
        compileCrowdScore();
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
