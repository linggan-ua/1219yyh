/**
 * 《音浪星树 v2》共创交响实时音频引擎（100% Web Audio API 实时合成）
 * - 核心机制：观众抛射的「旋律音符」与「和弦星团」真正挂在树的 16 拍旋律枝位 & 4 小节和弦根核上！
 * - 共创收集期 (gathering)：
 *     16 拍循环扫描整棵星树，每扫到一颗观众种下的音符果，立刻奏响这颗真实音符（带温暖和弦铺底），
 *     让大家实时听见“曲子正在一音一符地长出来”！
 * - 乐曲诞生盛演期 (symphony)：
 *     集满音符（或导播一键触发）后，以大家亲手种下的 4 组和弦 + 16 拍旋律为核心动机，
 *     由 AI 编曲引擎自动发展演奏一首完整动人的 4 乐章交响曲（约 48 秒）：
 *       Mov I   (小节 0-3) : 初心 · 纯净大钢琴独奏（清晰还原大家种下的旋律与和弦）
 *       Mov II  (小节 4-7) : 生长 · 弦乐长音 + 温暖大提琴 + 竖琴流动琶音加入
 *       Mov III (小节 8-13): 绽放 · 史诗全编制高潮（高八度璀璨变奏 + 交响律动鼓 + 宏大和声）
 *       Mov IV  (小节 14-15): 余韵 · 温柔渐弱星海尾声（温暖大调主和弦收束）
 * - 音乐学 100% 悦耳保证：所有音符锁定 D 大调纯净五声音阶，所有和弦锁定经典卡农和谐池，绝无怪音！
 */
(function () {
  'use strict';

  function mtof(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // D 大调纯净五声音阶（5 条手机星轨）
  var PENTA_MIDIS = [74, 76, 78, 81, 83]; // D5, E5, F#5, A5, B5
  var PENTA_NAMES = ['D5', 'E5', 'F#5', 'A5', 'B5'];

  // 4 种观众可抛射的黄金和谐和弦星团
  var CHORD_LIBRARY = [
    { id: 0, code: 'D',  label: 'D 晴空',  color: '#3bf0ff', notes: [50, 62, 66, 69] }, // D Major
    { id: 1, code: 'A',  label: 'A 星光',  color: '#ffd479', notes: [45, 57, 61, 64] }, // A Major
    { id: 2, code: 'Bm', label: 'Bm 微光', color: '#a78bfa', notes: [47, 59, 62, 66] }, // B Minor
    { id: 3, code: 'G',  label: 'G 暖风',  color: '#ff4fa3', notes: [43, 55, 59, 62] }  // G Major
  ];

  // 默认初始和弦骨架（随观众抛射和弦实时改写！）
  var DEFAULT_CHORDS = [0, 1, 2, 3]; // D -> A -> Bm -> G

  function createReverbDelay(ctx, dest, wetVal) {
    var dL = ctx.createDelay(1.0);
    var dR = ctx.createDelay(1.0);
    dL.delayTime.value = 0.285;
    dR.delayTime.value = 0.428;

    var fbL = ctx.createGain();
    var fbR = ctx.createGain();
    fbL.gain.value = 0.42;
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

  /** ==================== 舞台大屏：共创星树与完整交响引擎 ==================== */
  function createStageSymphony(callbacks) {
    callbacks = callbacks || {};
    var ctx = null;
    var master = null;
    var bus = null;
    var delaySend = null;
    var noiseBuf = null;
    var muted = false;
    var running = false;
    var timer = null;

    var bpm = 104;
    var stepDur = (60 / bpm) * 0.5; // 1 个八分音符（每小节 4 拍 = 8 步，16 拍 = 32 步? 为让大屏 16 颗星果清晰对应，每步 = 1 拍四分音符的半拍 -> 16 拍 = 4 小节 × 4 拍！）
    var beatDur = 60 / bpm;         // 1 拍 ≈ 0.577s，16 拍 ≈ 9.23s 一轮扫树，从容优美！

    // 模式：'gathering' (观众持续往树上丢音符/和弦) | 'symphony' (完整4乐章交响盛演) | 'finale' (演出圆满落幕，循环温柔尾韵)
    var mode = 'gathering';
    var nextStepTime = 0;
    var gatherStep = 0;      // 0..15（16 拍树冠槽位）
    var symphBar = 0;        // 0..15（完整交响曲 16 小节，64 拍 ≈ 37s，含优雅收尾 ≈ 42s）
    var symphSub = 0;        // 0..7（每小节 8 个八分音符子步）

    // 树上由观众共同种下的真实乐谱数据：
    // 1) 4 个和弦槽（对应 4 小节的和声进行）
    var chordSlots = DEFAULT_CHORDS.slice();
    // 2) 16 个旋律枝位（每拍可挂多颗星果，主音取最新种下的，辅音转为轻柔和声）
    var noteSlots = [];
    for (var i = 0; i < 16; i++) noteSlots.push([]);

    function init() {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Ctx();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;

        master = ctx.createGain();
        master.gain.value = muted ? 0.0001 : 0.94;
        comp.connect(master);
        master.connect(ctx.destination);

        bus = ctx.createGain();
        bus.gain.value = 0.86;
        bus.connect(comp);

        delaySend = createReverbDelay(ctx, comp, 0.36);

        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      return ctx;
    }

    // ---------- 乐器音色库（电影配乐级温暖音色） ----------
    function playPiano(midi, t, dur, vol) {
      var freq = mtof(midi);
      var o1 = ctx.createOscillator();
      var o2 = ctx.createOscillator();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);
      o2.frequency.setValueAtTime(freq * 2, t);

      var g2 = ctx.createGain();
      g2.gain.value = 0.22;

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(3400, t);
      flt.frequency.exponentialRampToValueAtTime(1100, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o1.connect(flt);
      o2.connect(g2); g2.connect(flt);
      flt.connect(g);
      g.connect(bus);
      g.connect(delaySend);

      o1.start(t); o1.stop(t + dur + 0.04);
      o2.start(t); o2.stop(t + dur + 0.04);
    }

    function playStringsPad(chordMidis, t, dur, vol, bright) {
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(bright ? 2600 : 1250, t);
      flt.frequency.exponentialRampToValueAtTime(bright ? 1100 : 620, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.35);
      g.gain.setValueAtTime(vol * 0.85, t + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g);
      g.connect(bus);
      g.connect(delaySend);

      for (var i = 1; i < chordMidis.length; i++) {
        var o = ctx.createOscillator();
        o.type = bright ? 'sawtooth' : 'triangle';
        o.frequency.setValueAtTime(mtof(chordMidis[i]), t);
        o.detune.setValueAtTime((i - 2) * 7, t);
        o.connect(flt);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }

    function playCelloBass(midi, t, dur, vol) {
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(mtof(midi), t);

      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(520, t);
      flt.frequency.exponentialRampToValueAtTime(160, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.06);
      g.gain.setValueAtTime(vol * 0.8, t + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(flt); flt.connect(g); g.connect(bus);
      o.start(t); o.stop(t + dur + 0.05);
    }

    function playLeadSynth(midi, t, dur, vol, soaring) {
      var freq = mtof(midi);
      var flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(soaring ? 5200 : 3200, t);
      flt.frequency.exponentialRampToValueAtTime(1350, t + dur);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.03);
      g.gain.setValueAtTime(vol * 0.82, t + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      flt.connect(g); g.connect(bus); g.connect(delaySend);

      var dets = soaring ? [-9, 0, 9] : [-6, 6];
      for (var i = 0; i < dets.length; i++) {
        var o = ctx.createOscillator();
        o.type = soaring ? 'sawtooth' : 'triangle';
        o.frequency.setValueAtTime(freq, t);
        o.detune.setValueAtTime(dets[i], t);
        o.connect(flt);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }

    function playKick(t, vol) {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(125, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g); g.connect(bus);
      o.start(t); o.stop(t + 0.27);
    }

    function playShaker(t, vol) {
      if (!noiseBuf) return;
      var n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 6200;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      n.connect(flt); flt.connect(g); g.connect(bus);
      n.start(t); n.stop(t + 0.06);
    }

    /** 辅助：从 16 拍槽位读取观众种下的主旋律音高（若该拍空缺则用和弦柔美连接音自动补全） */
    function getSlotMelodyMidi(slot16, chordObj, fillEmpty) {
      var list = noteSlots[slot16 % 16];
      if (list && list.length > 0) {
        return { midi: list[list.length - 1].midi, fromCrowd: true, extra: list.length > 1 ? list[0].midi : 0 };
      }
      if (!fillEmpty) return { midi: 0, fromCrowd: false, extra: 0 };
      // 智能和声连接音（保底流畅好听）
      var deg = chordObj.notes[1 + (slot16 % 3)] + 12;
      return { midi: deg, fromCrowd: false, extra: 0 };
    }

    /** 1) 共创收集期：16 拍循环扫树，每扫到一颗观众挂上的音符果就立刻清澈奏出！ */
    function renderGatherStep(step16, t) {
      var barIdx = Math.floor(step16 / 4); // 0..3
      var inBar = step16 % 4;
      var chordObj = CHORD_LIBRARY[chordSlots[barIdx] % CHORD_LIBRARY.length];

      // 每小节首拍：铺垫该小节由观众决定的温暖和弦
      if (inBar === 0) {
        playStringsPad(chordObj.notes, t, beatDur * 4.2, 0.095, false);
        playCelloBass(chordObj.notes[0], t, beatDur * 3.8, 0.13);
      }

      // 演奏这一拍树枝上由观众种下的音符！
      var info = getSlotMelodyMidi(step16, chordObj, false);
      if (info.fromCrowd) {
        playPiano(info.midi, t, beatDur * 1.9, 0.24);
        if (info.extra && info.extra !== info.midi) {
          playPiano(info.extra, t + 0.03, beatDur * 1.4, 0.11);
        }
      } else if (inBar === 0 || inBar === 2) {
        // 还没种音符的空枝位，极轻柔地弹一声呼吸时钟提示节拍
        playPiano(chordObj.notes[1 + (inBar % 2)], t, beatDur * 0.9, 0.045);
      }

      if (callbacks.onScanStep) {
        var delayMs = Math.max(0, (t - ctx.currentTime) * 1000);
        setTimeout(function () {
          callbacks.onScanStep({
            mode: 'gathering',
            slot16: step16,
            bar4: barIdx,
            chord: chordObj,
            hasCrowdNote: info.fromCrowd
          });
        }, delayMs);
      }
    }

    /** 2) 乐曲诞生盛演期：把大家种下的 4 和弦 + 16 拍旋律发展成完整 4 乐章交响曲！ */
    function renderSymphonySub(bar16, sub8, t) {
      var bar4 = bar16 % 4;
      var chordObj = CHORD_LIBRARY[chordSlots[bar4] % CHORD_LIBRARY.length];
      var isMov1 = bar16 < 4;                 // I. 初心（钢琴独奏）
      var isMov2 = bar16 >= 4 && bar16 < 8;   // II. 生长（弦乐 + 大提琴 + 竖琴流动）
      var isMov3 = bar16 >= 8 && bar16 < 14;  // III. 绽放（史诗高潮全编制）
      var isMov4 = bar16 >= 14;               // IV. 余韵（温柔星海收束）

      var movName = isMov1 ? '乐章 I · 初心（钢琴奏响共创旋律）'
        : (isMov2 ? '乐章 II · 生长（弦乐与竖琴交织）'
          : (isMov3 ? '乐章 III · 生命绽放（交响高潮变奏）'
            : '乐章 IV · 星海余韵（今晚乐章诞生）'));

      // 1. 和声铺底与大提琴低音
      if (sub8 === 0) {
        if (isMov1) {
          playStringsPad(chordObj.notes, t, stepDur * 8.2, 0.07, false);
        } else if (isMov2) {
          playStringsPad(chordObj.notes, t, stepDur * 8.4, 0.13, false);
          playCelloBass(chordObj.notes[0], t, stepDur * 7.8, 0.18);
        } else if (isMov3) {
          playStringsPad(chordObj.notes, t, stepDur * 8.4, 0.16, true);
          playCelloBass(chordObj.notes[0], t, stepDur * 3.8, 0.22);
        } else {
          // 尾声温暖收束在明亮 D 主和弦或最后和弦
          var endChord = (bar16 === 15) ? CHORD_LIBRARY[0] : chordObj;
          playStringsPad(endChord.notes, t, stepDur * 10.5, 0.12, false);
          playCelloBass(endChord.notes[0], t, stepDur * 9.5, 0.15);
        }
      }
      if (isMov3 && sub8 === 4) {
        playCelloBass(chordObj.notes[0] + 12, t, stepDur * 3.6, 0.18);
      }

      // 2. 流动竖琴伴奏琶音（乐章 II / III 解锁，极大提升电影配乐高级感！）
      if (isMov2 || isMov3) {
        var arpIdx = [1, 2, 3, 2, 1, 3, 2, 3][sub8];
        var arpMidi = chordObj.notes[arpIdx] + (sub8 >= 4 ? 12 : 0);
        playPiano(arpMidi, t, stepDur * 2.2, isMov3 ? 0.085 : 0.065);
      }

      // 3. 演奏大家亲手种在树上的 16 拍核心旋律（偶数子步 = 对应 16 拍枝位）
      if (sub8 % 2 === 0) {
        var slot16 = bar4 * 4 + (sub8 / 2);
        var info = getSlotMelodyMidi(slot16, chordObj, true);

        if (isMov1) {
          // 钢琴清澈独奏大家种下的原汁原味旋律
          playPiano(info.midi, t, stepDur * 3.4, info.fromCrowd ? 0.28 : 0.14);
          if (info.extra) playPiano(info.extra, t + 0.025, stepDur * 2.4, 0.11);
        } else if (isMov2) {
          // 钢琴 + 温暖弦乐主奏双层齐奏
          playPiano(info.midi, t, stepDur * 3.2, 0.20);
          playLeadSynth(info.midi, t, stepDur * 3.6, 0.16, false);
        } else if (isMov3) {
          // 史诗高潮：宽广主奏 + 高八度星光变奏！
          playLeadSynth(info.midi, t, stepDur * 3.5, 0.21, true);
          playPiano(info.midi + 12, t, stepDur * 2.8, 0.15);
          if (info.extra) playPiano(info.extra, t, stepDur * 2.5, 0.10);
        } else if (bar16 === 14 || sub8 === 0) {
          // 尾声温柔回放最后几颗星光音符，并在最终拍优雅收束到 D6
          var finalMidi = (bar16 === 15) ? 86 : info.midi;
          playPiano(finalMidi, t, stepDur * 6.5, 0.22);
        }

        if (callbacks.onScanStep) {
          var delayMs = Math.max(0, (t - ctx.currentTime) * 1000);
          setTimeout(function () {
            callbacks.onScanStep({
              mode: 'symphony',
              slot16: slot16,
              bar4: bar4,
              bar16: bar16,
              progress: Math.min(1, (bar16 * 8 + sub8) / 128),
              movName: movName,
              bloom: isMov3,
              chord: chordObj,
              hasCrowdNote: info.fromCrowd
            });
          }, delayMs);
        }
      }

      // 4. 高潮乐章 III 加入深沉心跳交响鼓与微光沙锤
      if (isMov3) {
        if (sub8 % 2 === 0) playKick(t, 0.28);
        if (sub8 % 2 === 1) playShaker(t, 0.055);
      } else if (isMov2 && (sub8 === 0 || sub8 === 4)) {
        playKick(t, 0.14);
      }
    }

    function tick() {
      if (!running || !ctx) return;
      while (nextStepTime < ctx.currentTime + 0.15) {
        if (mode === 'gathering') {
          renderGatherStep(gatherStep, nextStepTime);
          gatherStep = (gatherStep + 1) % 16;
          nextStepTime += beatDur;
        } else if (mode === 'symphony') {
          renderSymphonySub(symphBar, symphSub, nextStepTime);
          symphSub++;
          if (symphSub >= 8) {
            symphSub = 0;
            symphBar++;
            if (symphBar >= 16) {
              // 整首共创交响曲圆满演奏完毕！
              mode = 'finale';
              if (callbacks.onSymphonyComplete) {
                setTimeout(function () { callbacks.onSymphonyComplete(); }, 650);
              }
              return;
            }
          }
          nextStepTime += stepDur;
        } else {
          // finale 温柔循环等待导播决定重开或再演一遍
          renderGatherStep(gatherStep, nextStepTime);
          gatherStep = (gatherStep + 1) % 16;
          nextStepTime += beatDur;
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
      getChordSlots: function () { return chordSlots; },
      getNoteSlots: function () { return noteSlots; },

      /** 将观众丢上来的旋律音符种到对应节拍枝位 */
      plantNote: function (slot16, laneIdx, tag, color) {
        var idx = ((slot16 % 16) + 16) % 16;
        var midi = PENTA_MIDIS[(laneIdx || 0) % PENTA_MIDIS.length];
        var name = PENTA_NAMES[(laneIdx || 0) % PENTA_NAMES.length];
        var list = noteSlots[idx];
        list.push({ midi: midi, name: name, tag: tag, color: color });
        if (list.length > 3) list.shift();
        // 种上树瞬间给一声极轻柔的水晶确认音
        if (ctx && !muted) playPiano(midi, ctx.currentTime, 0.65, 0.09);
        return { slot16: idx, midi: midi, name: name };
      },

      /** 将观众丢上来的和弦星团种到对应小节树根 */
      plantChord: function (bar4, chordId) {
        var idx = ((bar4 % 4) + 4) % 4;
        var cId = ((chordId % CHORD_LIBRARY.length) + CHORD_LIBRARY.length) % CHORD_LIBRARY.length;
        chordSlots[idx] = cId;
        var chordObj = CHORD_LIBRARY[cId];
        if (ctx && !muted) {
          playStringsPad(chordObj.notes, ctx.currentTime, 1.4, 0.10, false);
        }
        return chordObj;
      },

      /** 启动「完整 4 乐章共创交响曲」正式演奏！ */
      startSymphony: function () {
        init();
        mode = 'symphony';
        symphBar = 0;
        symphSub = 0;
        if (ctx) nextStepTime = ctx.currentTime + 0.06;
        if (!running) this.start();
      },

      /** 清空树上乐谱，重新开启新一轮全场共创 */
      resetTree: function () {
        mode = 'gathering';
        gatherStep = 0;
        symphBar = 0;
        symphSub = 0;
        chordSlots = DEFAULT_CHORDS.slice();
        for (var k = 0; k < 16; k++) noteSlots[k] = [];
        if (ctx) nextStepTime = ctx.currentTime + 0.05;
      }
    };
  }

  /** ==================== 观众手机端：纯净星光发声器（零鼓点、绝无杂音） ==================== */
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
      g.gain.linearRampToValueAtTime(vol, now + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      o1.connect(g);
      o2.connect(g2); g2.connect(g);
      g.connect(master);
      g.connect(delaySend);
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
      /** 丢出一颗单音旋律星果 */
      playNoteThrow: function (laneIdx, bloomMode) {
        if (!init() || muted) return;
        var midi = PENTA_MIDIS[(laneIdx || 0) % PENTA_MIDIS.length];
        playCrystalTone(mtof(midi), 0, 0.28, 1.35);
        if (bloomMode) playCrystalTone(mtof(midi + 12), 0.04, 0.10, 1.0);
      },
      /** 抛射一组柔和分解和弦星团（竖琴扫弦效果，极好听！） */
      playChordThrow: function (chordId) {
        if (!init() || muted) return;
        var ch = CHORD_LIBRARY[(chordId || 0) % CHORD_LIBRARY.length];
        for (var i = 1; i < ch.notes.length; i++) {
          playCrystalTone(mtof(ch.notes[i] + 12), (i - 1) * 0.055, 0.16, 1.5);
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
