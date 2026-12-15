/**
 * 《音浪星树》实时联动通信层（零外部依赖，原生 WebSocket MQTT v3.1.1 + 同机 BroadcastChannel）
 * - 支持几百台观众手机扫码后毫秒级直连舞台大屏（默认主通道 broker.emqx.io，自动重连 + 备线切换）
 * - 支持同机双窗口零延迟离线联调（BroadcastChannel 自动去重）
 */
(function () {
  'use strict';

  var BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];

  function encodeUTF8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 128) out.push(c);
      else if (c < 2048) out.push((c >> 6) | 192, (c & 63) | 128);
      else out.push((c >> 12) | 224, ((c >> 6) & 63) | 128, (c & 63) | 128);
    }
    return new Uint8Array(out);
  }

  function decodeUTF8(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }

  function encodeRemLen(len) {
    var out = [];
    do {
      var d = len % 128;
      len = Math.floor(len / 128);
      if (len > 0) d |= 0x80;
      out.push(d);
    } while (len > 0);
    return out;
  }

  function buildPacket(typeByte, payloadBytes) {
    var rem = encodeRemLen(payloadBytes.length);
    var buf = new Uint8Array(1 + rem.length + payloadBytes.length);
    buf[0] = typeByte;
    for (var i = 0; i < rem.length; i++) buf[1 + i] = rem[i];
    buf.set(payloadBytes, 1 + rem.length);
    return buf;
  }

  function packStr(str) {
    var b = encodeUTF8(str);
    var out = new Uint8Array(2 + b.length);
    out[0] = (b.length >> 8) & 0xff;
    out[1] = b.length & 0xff;
    out.set(b, 2);
    return out;
  }

  function concat(arrays) {
    var total = 0;
    for (var i = 0; i < arrays.length; i++) total += arrays[i].length;
    var out = new Uint8Array(total);
    var off = 0;
    for (var j = 0; j < arrays.length; j++) {
      out.set(arrays[j], off);
      off += arrays[j].length;
    }
    return out;
  }

  function createClient(opts) {
    opts = opts || {};
    var room = (opts.room || '1219').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || '1219';
    var clientId = (opts.role || 'u') + '_' + Math.random().toString(36).slice(2, 10);
    var prefix = 'yyh1219_tree/' + room + '/';

    var ws = null;
    var brokerIdx = 0;
    var connected = false;
    var destroyed = false;
    var pingTimer = null;
    var reconnectTimer = null;
    var subList = [];
    var packetId = 1;
    var rxBuf = new Uint8Array(0);
    var seenIds = Object.create(null);

    var bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('yyh1219_tree_' + room);
        bc.onmessage = function (ev) {
          var d = ev.data;
          if (!d || d.sender === clientId) return;
          dispatchMessage(d.topic, d.payload);
        };
      }
    } catch (e) {}

    function setStatus(st) {
      if (opts.onStatus) opts.onStatus(st);
    }

    function dispatchMessage(shortTopic, payload) {
      if (payload && payload._mid) {
        if (seenIds[payload._mid]) return;
        seenIds[payload._mid] = Date.now();
        var ks = Object.keys(seenIds);
        if (ks.length > 260) {
          for (var i = 0; i < 120; i++) delete seenIds[ks[i]];
        }
      }
      if (opts.onMessage) opts.onMessage(shortTopic, payload);
    }

    function sendRaw(bytes) {
      if (ws && ws.readyState === 1) {
        try { ws.send(bytes); } catch (e) {}
      }
    }

    function sendConnect() {
      var proto = packStr('MQTT');
      var hdr = new Uint8Array([0x04, 0x02, 0x00, 0x1e]); // v3.1.1, CleanSession, KeepAlive 30s
      var cid = packStr(clientId);
      sendRaw(buildPacket(0x10, concat([proto, hdr, cid])));
    }

    function sendSubscribe(shortTopic) {
      var pid = (packetId++ & 0xffff) || 1;
      var full = packStr(prefix + shortTopic);
      var body = concat([new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]), full, new Uint8Array([0x00])]);
      sendRaw(buildPacket(0x82, body));
    }

    function sendPublish(shortTopic, obj) {
      var str = JSON.stringify(obj);
      var topicBytes = packStr(prefix + shortTopic);
      var msgBytes = encodeUTF8(str);
      sendRaw(buildPacket(0x30, concat([topicBytes, msgBytes])));
    }

    function handleIncoming(chunk) {
      rxBuf = concat([rxBuf, chunk]);
      while (rxBuf.length >= 2) {
        var type = rxBuf[0] >> 4;
        var flags = rxBuf[0] & 0x0f;
        var mult = 1;
        var remLen = 0;
        var pos = 1;
        var complete = false;

        while (pos < rxBuf.length) {
          var b = rxBuf[pos++];
          remLen += (b & 0x7f) * mult;
          if ((b & 0x80) === 0) { complete = true; break; }
          mult *= 128;
          if (pos > 5) { rxBuf = new Uint8Array(0); return; }
        }
        if (!complete || rxBuf.length < pos + remLen) break;

        var body = rxBuf.subarray(pos, pos + remLen);
        rxBuf = rxBuf.subarray(pos + remLen);

        if (type === 2) {
          // CONNACK
          connected = true;
          setStatus('online');
          for (var i = 0; i < subList.length; i++) sendSubscribe(subList[i]);
          if (opts.onConnect) opts.onConnect();
        } else if (type === 3) {
          // PUBLISH
          if (body.length < 2) continue;
          var tLen = (body[0] << 8) | body[1];
          var topicStr = decodeUTF8(body.subarray(2, 2 + tLen));
          var qos = (flags >> 1) & 0x03;
          var pStart = 2 + tLen + (qos > 0 ? 2 : 0);
          var text = decodeUTF8(body.subarray(pStart));
          var shortTopic = topicStr.indexOf(prefix) === 0 ? topicStr.slice(prefix.length) : topicStr;
          try {
            var parsed = JSON.parse(text);
            dispatchMessage(shortTopic, parsed);
          } catch (e) {}
        }
      }
    }

    function connect() {
      if (destroyed) return;
      if (ws) {
        try { ws.close(); } catch (e) {}
        ws = null;
      }
      connected = false;
      rxBuf = new Uint8Array(0);
      setStatus('connecting');

      var url = BROKERS[brokerIdx % BROKERS.length];
      try {
        ws = new WebSocket(url, 'mqtt');
        ws.binaryType = 'arraybuffer';
      } catch (e) {
        scheduleReconnect();
        return;
      }

      var openTimeout = setTimeout(function () {
        if (!connected && ws) {
          try { ws.close(); } catch (e) {}
        }
      }, 6500);

      ws.onopen = function () {
        sendConnect();
      };

      ws.onmessage = function (ev) {
        if (ev.data instanceof ArrayBuffer) {
          clearTimeout(openTimeout);
          handleIncoming(new Uint8Array(ev.data));
        }
      };

      ws.onerror = function () {};

      ws.onclose = function () {
        clearTimeout(openTimeout);
        connected = false;
        if (!destroyed) {
          setStatus('reconnecting');
          brokerIdx++;
          scheduleReconnect();
        }
      };

      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(function () {
        if (connected) sendRaw(new Uint8Array([0xc0, 0x00]));
      }, 22000);
    }

    function scheduleReconnect() {
      if (destroyed || reconnectTimer) return;
      reconnectTimer = setTimeout(function () {
        reconnectTimer = null;
        connect();
      }, 1800);
    }

    return {
      room: room,
      clientId: clientId,
      subscribe: function (shortTopic) {
        if (subList.indexOf(shortTopic) === -1) subList.push(shortTopic);
        if (connected) sendSubscribe(shortTopic);
      },
      publish: function (shortTopic, payload) {
        var data = Object.assign({}, payload, {
          _mid: clientId + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6)
        });
        if (connected) sendPublish(shortTopic, data);
        if (bc) {
          try { bc.postMessage({ sender: clientId, topic: shortTopic, payload: data }); } catch (e) {}
        }
      },
      connect: connect,
      destroy: function () {
        destroyed = true;
        if (pingTimer) clearInterval(pingTimer);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        if (ws) try { ws.close(); } catch (e) {}
        if (bc) try { bc.close(); } catch (e) {}
      }
    };
  }

  window.TREE_NET = { createClient: createClient };
})();
