/* Hermes (site) — utilitários da voz: frases para falar aos pedaços, pré-respostas
   ("hum, deixa eu pensar") e controle de saúde da voz online.
   Sem chaves e sem rede própria: quem chama (hermes.js) é que fala com a Edge Function. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HermesVoice = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ── 1. Quebra do texto em pedaços para falar ───────────────────────────── */
  // Primeiro pedaço curto (a voz começa logo); os seguintes maiores (poucas chamadas à voz online,
  // que tem cota por minuto). Não corta em "Dr.", "Dra.", "n.", iniciais, decimais ou horários.
  var FIRST_LIMIT = 170;
  var NEXT_LIMIT = 420;
  var MAX_CHUNKS = 4;
  var HARD_LIMIT = 1400;      // a Edge Function corta em 1500 caracteres
  var MIN_FIRST = 24;

  function cleanForSpeech(text) {
    return String(text || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/[*_`#>~]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function sentences(text) {
    var out = [];
    var re = /[.!?…]+["')\]]*(?=\s|$)/g;
    var start = 0, m;
    while ((m = re.exec(text))) {
      var end = m.index + m[0].length;
      var piece = text.slice(start, end);
      if (/(?:\b(?:dr|dra|sr|sra|prof|profa|art|av|etc|ex|n|nº|cm|tel)|\b[A-ZÀ-Ú])\.$/i.test(piece.trim()) && end < text.length) continue;
      out.push(piece.trim());
      start = end;
    }
    var rest = text.slice(start).trim();
    if (rest) out.push(rest);
    return out.filter(Boolean);
  }

  function hardSplit(s, limit) {
    var out = [];
    while (s.length > limit) {
      var cut = s.lastIndexOf(', ', limit);
      if (cut < limit * 0.4) cut = s.lastIndexOf(' ', limit);
      if (cut <= 0) cut = s.indexOf(' ', limit);
      if (cut <= 0) break;
      out.push(s.slice(0, cut + 1).trim());
      s = s.slice(cut + 1).trim();
    }
    if (s) out.push(s);
    return out;
  }

  function splitSpeech(raw, opts) {
    opts = opts || {};
    var first = opts.firstLimit || FIRST_LIMIT, next = opts.nextLimit || NEXT_LIMIT;
    var maxChunks = opts.maxChunks || MAX_CHUNKS;
    var text = cleanForSpeech(raw);
    if (!text) return [];
    var parts = [];
    sentences(text).forEach(function (s) {
      hardSplit(s, Math.max(first, next)).forEach(function (p) { parts.push(p); });
    });
    var chunks = [], cur = '';
    parts.forEach(function (p) {
      var limit = chunks.length === 0 ? first : next;
      if (cur && (cur.length + 1 + p.length > limit) && (chunks.length > 0 || cur.length >= MIN_FIRST)) {
        chunks.push(cur); cur = p;
      } else {
        cur = cur ? cur + ' ' + p : p;
      }
    });
    if (cur) chunks.push(cur);
    // Poucas chamadas: o que passar do máximo vai junto no último pedaço (respeitando o teto do servidor).
    while (chunks.length > maxChunks) {
      var tail = chunks.pop();
      if ((chunks[chunks.length - 1] + ' ' + tail).length > HARD_LIMIT) { chunks.push(tail); break; }
      chunks[chunks.length - 1] += ' ' + tail;
    }
    return chunks;
  }

  /* ── 2. Pré-respostas gravadas ──────────────────────────────────────────── */
  var PHRASES = [
    'Hum, deixa eu pensar.', 'Certo, só um instante.', 'Espera um pouquinho.',
    'Deixa eu organizar a ideia.', 'Hum, vamos lá.', 'Um segundo, já te respondo.',
    'Deixa eu pensar nisso.', 'Certo, estou pensando.', 'Vamos por partes.',
    'Só um momentinho.', 'Deixa eu ver.', 'Hum, entendi.',
    'Estou organizando a resposta.', 'Certo, deixa eu ver.', 'Vou pensar um pouquinho.',
    'Espera só um instante.', 'Deixa eu juntar as ideias.', 'Hum, um momento.',
    'Vamos pensar.', 'Estou preparando a resposta.'
  ];

  function createFillers(options) {
    var ctx = options.context, cache = new Map(), bag = [], last = -1;
    var timer = null, source = null, epoch = 0, endTime = 0;
    var random = options.random || Math.random;
    var dir = options.dir || 'assets/pre-respostas/';
    var ext = options.ext || '.mp3';

    function pick() {
      if (!bag.length) {
        bag = PHRASES.map(function (_, i) { return i; });
        for (var i = bag.length - 1; i > 0; i--) {
          var j = Math.floor(random() * (i + 1)); var t = bag[i]; bag[i] = bag[j]; bag[j] = t;
        }
        if (bag[bag.length - 1] === last) { var f = bag[0]; bag[0] = bag[bag.length - 1]; bag[bag.length - 1] = f; }
      }
      last = bag.pop();
      return last;
    }
    function load(index) {
      if (!cache.has(index)) {
        var file = dir + String(index + 1).padStart(2, '0') + ext;
        cache.set(index, Promise.resolve().then(function () { return options.load(file, index); })
          .catch(function () { cache.delete(index); return null; }));
      }
      return cache.get(index);
    }
    function cancel() {
      epoch++; clearTimeout(timer); timer = null;
      if (source) {
        var s = source; source = null;
        s.onended = null;
        try { s.stop(); } catch (e) { /* já parou */ }
        try { s.disconnect(); } catch (e) { /* ignore */ }
        if (options.onEnd) options.onEnd();
      }
      endTime = ctx.currentTime;
    }
    function start() {
      cancel();
      var current = epoch, index = pick();
      var ready = load(index);
      timer = setTimeout(function () {
        timer = null;
        ready.then(function (buffer) {
          if (current !== epoch || !buffer) return;
          if (options.enabled && !options.enabled()) return;
          // Frase longa atrapalharia a resposta de verdade: nunca toca (e nunca corta).
          if (!isFinite(buffer.duration) || buffer.duration <= 0 || buffer.duration > 3.5) return;
          var node = ctx.createBufferSource();
          node.buffer = buffer;
          node.connect(options.destination);
          source = node;
          endTime = ctx.currentTime + buffer.duration;
          node.onended = function () {
            try { node.disconnect(); } catch (e) { /* ignore */ }
            if (source !== node) return;
            source = null; endTime = ctx.currentTime;
            if (options.onEnd) options.onEnd();
          };
          try { node.start(); } catch (e) { source = null; return; }
          if (options.onStart) options.onStart({ index: index, text: PHRASES[index] });
        });
      }, options.delayMs == null ? 700 : options.delayMs);
    }
    // A resposta chegou: se a pré-resposta ainda não tocou, ela não toca mais; se já começou,
    // deixa terminar e devolve o instante em que o áudio fica livre (em segundos do AudioContext).
    function reserveAnswer() {
      epoch++; clearTimeout(timer); timer = null;
      return source ? Math.max(ctx.currentTime, endTime + 0.06) : ctx.currentTime;
    }
    function preload() {
      var p = Promise.resolve();
      for (var i = 0; i < PHRASES.length; i += 2) {
        (function (a) { p = p.then(function () { return Promise.all([load(a), load(a + 1)]); }); })(i);
      }
      return p;
    }
    return { start: start, cancel: cancel, reserveAnswer: reserveAnswer, preload: preload,
      get playing() { return !!source; } };
  }

  /* ── 3. Saúde da voz online ─────────────────────────────────────────────── */
  // Nada de pedir voz enquanto ela está fora: depois de uma falha ela entra em pausa (a fala usa a voz
  // do aparelho) e só volta a ser tentada quando a pausa acaba, ou quando a internet volta.
  function createVoiceHealth(clock) {
    var now = clock || function () { return Date.now(); };
    var until = 0, fails = 0, reason = '';
    function pauseMs(kind, n) {
      if (kind === 'rate') return 60000;                       // cota por minuto do Gemini
      if (kind === 'net') return Math.min(120000, 15000 * Math.pow(2, Math.max(0, n - 1)));
      return Math.min(120000, 30000 * Math.max(1, n));
    }
    return {
      available: function () { return now() >= until; },
      success: function () { fails = 0; until = 0; reason = ''; },
      failure: function (kind) { fails++; reason = kind || 'other'; until = now() + pauseMs(kind, fails); return until; },
      reset: function () { fails = 0; until = 0; reason = ''; },
      get state() { return { available: now() >= until, until: until, fails: fails, reason: reason }; }
    };
  }

  return {
    PHRASES: PHRASES, cleanForSpeech: cleanForSpeech, splitSpeech: splitSpeech,
    createFillers: createFillers, createVoiceHealth: createVoiceHealth
  };
});
