/* Avisos genéricos do Hermes no EscalaMed.
 *
 * Como atualizar
 * ──────────────
 * 1. O recado de boas-vindas está em HERMES_AVISO_BOAS_VINDAS, no começo.
 *    Ele sempre aparece primeiro (enquanto não for marcado como Resolvido).
 * 2. Recados manuais: edite o array HERMES_AVISOS_MANUAIS (ou o apelido
 *    window.HERMES_AVISOS). Campos:
 *      id          — identificador estável, obrigatório.
 *      texto       — o que aparece e o que o Hermes fala, obrigatório.
 *                    Só texto genérico: sem nomes de médicos, pacientes,
 *                    CPF, telefone, e-mail, CRM ou matrícula.
 *      inicio/fim  — opcionais, ISO 8601 (ex.: "2026-12-01T08:00:00-03:00").
 *      prioridade  — número opcional; quanto maior, mais cedo (padrão 0).
 * 3. Recados automáticos (calculados na hora, com a chave anon já usada
 *    pelo app — sem service_role):
 *      • trocas-pendentes — há trocas em "a_revisar" ou "importada".
 *        O texto leva a quantidade; se ela mudar, o aviso volta.
 *      • escala-ausente-YYYY-MM — não há escala do mês atual ou do próximo.
 * 4. "Resolvido ✓" grava em localStorage a chave
 *    escalamed.hermesAvisosResolvidos, com {id, hash} (hash do texto).
 *    O aviso só reaparece se o texto mudar (ex.: mudou a quantidade de
 *    trocas) ou se chegar um aviso novo. Para reexibir tudo no teste:
 *    localStorage.removeItem('escalamed.hermesAvisosResolvidos').
 * 5. Colocação do post-it (prévia): ?lugar=topo|abaixo|hermes
 *    ou localStorage.escalamedHermesPostitLugar.
 */
(function (root) {
  'use strict';

  var BOAS_VINDAS_TEXTO =
    'Oi Bruna! Agora eu sou o seu assistente virtual, o Hermes. ' +
    'Pra falar comigo, é só clicar aqui embaixo. Sou uma inteligência ' +
    'artificial e estou sempre por aqui com alguns avisos pra você.';

  root.HERMES_AVISO_BOAS_VINDAS = {
    id: 'boas-vindas',
    texto: BOAS_VINDAS_TEXTO,
    prioridade: 1000,
    tipo: 'boas-vindas'
  };

  /* Lista editável — coloque aqui os recados manuais de cada atualização. */
  root.HERMES_AVISOS_MANUAIS = [];
  /* Apelido antigo, para não quebrar quem já editava HERMES_AVISOS. */
  if (!Array.isArray(root.HERMES_AVISOS) || !root.HERMES_AVISOS.length) {
    root.HERMES_AVISOS = root.HERMES_AVISOS_MANUAIS;
  }

  var RESOLVIDOS_KEY = 'escalamed.hermesAvisosResolvidos';
  var LUGAR_KEY = 'escalamedHermesPostitLugar';
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var changeCbs = [];
  var selectedId = null;
  var rotTimer = 0;
  var rotIndex = 0;
  var pollId = 0;
  var lastSig = '';
  var leituraAberta = false;

  function parseWhen(s) {
    if (!s) return null;
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  function hashTexto(texto) {
    var h = 5381;
    var s = String(texto || '');
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
    return (h >>> 0).toString(16);
  }

  function readResolvidos() {
    try {
      var raw = localStorage.getItem(RESOLVIDOS_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (x) { return x && x.id && x.hash; })
        .map(function (x) { return { id: String(x.id), hash: String(x.hash) }; });
    } catch (e) { return []; }
  }

  function writeResolvidos(list) {
    try { localStorage.setItem(RESOLVIDOS_KEY, JSON.stringify(list)); } catch (e) { /* privado/cheio */ }
  }

  function estaResolvido(aviso, list) {
    if (!aviso || !aviso.id) return false;
    var h = hashTexto(aviso.texto);
    var id = String(aviso.id);
    list = list || readResolvidos();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id && list[i].hash === h) return true;
    }
    return false;
  }

  function marcarResolvido(aviso) {
    if (!aviso || !aviso.id) return;
    var list = readResolvidos();
    var id = String(aviso.id);
    var h = hashTexto(aviso.texto);
    var kept = list.filter(function (x) { return !(x.id === id && x.hash === h); });
    kept.push({ id: id, hash: h });
    writeResolvidos(kept);
    emit();
  }

  function dataApp() {
    var S = root.EscalaMed && root.EscalaMed.S;
    return S && S.data ? S.data : null;
  }

  function ymAgora(now) {
    try {
      var fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric', month: '2-digit', day: '2-digit'
      });
      return fmt.format(now || new Date()).slice(0, 7);
    } catch (e) {
      var d = now || new Date();
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }
  }

  function proximoYm(ym) {
    var y = +ym.slice(0, 4);
    var m = +ym.slice(5, 7);
    return m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0');
  }

  function nomeMes(ym) {
    var i = +String(ym || '').slice(5, 7) - 1;
    return MESES[i] || ym;
  }

  function temEscala(data, ym) {
    if (!data || !Array.isArray(data.schedules)) return null;
    var i, s;
    for (i = 0; i < data.schedules.length; i++) {
      if (data.schedules[i] && data.schedules[i].month_ref === ym) return true;
    }
    var shifts = data.shifts || [];
    for (i = 0; i < shifts.length; i++) {
      s = shifts[i];
      if (!s) continue;
      var mes = s._month || String(s.starts_at || s.startsAt || '').slice(0, 7);
      if (mes === ym) return true;
    }
    return false;
  }

  function avisosDinamicos(data, now) {
    var out = [];
    if (!data) return out;
    var wa = data.whatsapp || [];
    var nPend = 0;
    for (var i = 0; i < wa.length; i++) {
      var st = wa[i] && wa[i].status;
      if (st === 'a_revisar' || st === 'importada') nPend++;
    }
    if (nPend > 0) {
      out.push({
        id: 'trocas-pendentes',
        tipo: 'dinamico',
        prioridade: 80,
        texto: nPend === 1
          ? 'Bruna, ainda há 1 troca a ser analisada.'
          : 'Bruna, ainda há ' + nPend + ' trocas a serem analisadas.'
      });
    }
    if (Array.isArray(data.schedules)) {
      var cur = ymAgora(now);
      var nxt = proximoYm(cur);
      [cur, nxt].forEach(function (ym) {
        if (temEscala(data, ym) === false) {
          out.push({
            id: 'escala-ausente-' + ym,
            tipo: 'dinamico',
            prioridade: ym === cur ? 70 : 60,
            texto: 'Bruna, a escala de ' + nomeMes(ym) + ' ainda não foi atualizada.'
          });
        }
      });
    }
    return out;
  }

  function manuais() {
    var a = Array.isArray(root.HERMES_AVISOS_MANUAIS) && root.HERMES_AVISOS_MANUAIS.length
      ? root.HERMES_AVISOS_MANUAIS
      : (Array.isArray(root.HERMES_AVISOS) ? root.HERMES_AVISOS : []);
    return a;
  }

  function noPrazo(a, now) {
    var start = parseWhen(a.inicio || a.dataInicio);
    var end = parseWhen(a.fim || a.dataFim);
    if (start && now < start) return false;
    if (end && now > end) return false;
    return true;
  }

  function normalizar(a, tipo) {
    if (!a || !a.id || a.texto == null) return null;
    var texto = String(a.texto).trim();
    if (!texto) return null;
    return {
      id: String(a.id),
      texto: texto,
      prioridade: Number(a.prioridade) || 0,
      tipo: a.tipo || tipo || 'manual',
      inicio: a.inicio || a.dataInicio || null,
      fim: a.fim || a.dataFim || null
    };
  }

  function todos(now) {
    now = now || new Date();
    var list = [];
    var bv = normalizar(root.HERMES_AVISO_BOAS_VINDAS, 'boas-vindas');
    if (bv && noPrazo(bv, now)) list.push(bv);
    manuais().forEach(function (a) {
      if (a && a.id === 'boas-vindas') return;
      var n = normalizar(a, 'manual');
      if (n && noPrazo(n, now)) list.push(n);
    });
    avisosDinamicos(dataApp(), now).forEach(function (a) {
      var n = normalizar(a, 'dinamico');
      if (n && noPrazo(n, now)) list.push(n);
    });
    list.sort(function (a, b) {
      if (a.tipo === 'boas-vindas' && b.tipo !== 'boas-vindas') return -1;
      if (b.tipo === 'boas-vindas' && a.tipo !== 'boas-vindas') return 1;
      return (b.prioridade || 0) - (a.prioridade || 0);
    });
    return list;
  }

  function pending(now) {
    var res = readResolvidos();
    return todos(now).filter(function (a) { return !estaResolvido(a, res); });
  }

  function emit() {
    renderPostit();
    updateBadge();
    syncBalloon();
    changeCbs.forEach(function (cb) { try { cb(); } catch (e) { /* ignore */ } });
  }

  function lugarAtual() {
    try {
      var q = new URLSearchParams(location.search || '').get('lugar');
      if (q && /^(topo|abaixo|hermes)$/.test(q)) return q;
    } catch (e) { /* ignore */ }
    try {
      var s = localStorage.getItem(LUGAR_KEY);
      if (s && /^(topo|abaixo|hermes)$/.test(s)) return s;
    } catch (e) { /* ignore */ }
    return 'topo';
  }

  function setLugar(lugar) {
    if (!/^(topo|abaixo|hermes)$/.test(lugar)) return;
    try { localStorage.setItem(LUGAR_KEY, lugar); } catch (e) { /* ignore */ }
    renderPostit();
  }

  function $(id) { return document.getElementById(id); }

  function ensureMarkup() {
    var main = document.querySelector('#shell .main') || document.querySelector('.main');
    var postit = $('hermesPostit');
    if (!postit && main) {
      postit = document.createElement('aside');
      postit.id = 'hermesPostit';
      postit.className = 'hermes-postit';
      postit.setAttribute('aria-label', 'Avisos do Hermes');
      postit.hidden = true;
      postit.innerHTML =
        '<button type="button" class="hermes-postit-fab" id="hermesPostitFab" hidden aria-label="Abrir avisos">' +
          '<span class="hermes-postit-fab-n" id="hermesPostitFabN"></span>' +
        '</button>' +
        '<div class="hermes-postit-card" id="hermesPostitCard">' +
          '<div class="hermes-postit-tabs" id="hermesPostitTabs" role="tablist" aria-label="Avisos"></div>' +
          '<div class="hermes-postit-folha" id="hermesPostitFolha">' +
            '<p class="hermes-postit-texto" id="hermesPostitTexto"></p>' +
            '<button type="button" class="hermes-postit-resolvido" id="hermesPostitResolvido">Resolvido ✓</button>' +
          '</div>' +
        '</div>';
      main.appendChild(postit);
    }
    var leitura = $('hermesLeitura');
    if (!leitura) {
      leitura = document.createElement('div');
      leitura.id = 'hermesLeitura';
      leitura.className = 'hermes-leitura';
      leitura.hidden = true;
      leitura.innerHTML =
        '<button type="button" class="hermes-leitura-backdrop" id="hermesLeituraBackdrop" tabindex="-1" aria-label="Fechar aviso"></button>' +
        '<figure class="hermes-leitura-papel" id="hermesLeituraPapel" role="dialog" aria-modal="true" aria-labelledby="hermesLeituraTexto">' +
          '<button type="button" class="hermes-leitura-fechar" id="hermesLeituraFechar" aria-label="Fechar aviso">×</button>' +
          '<svg class="hermes-leitura-fita" viewBox="0 0 80 24" width="80" height="24" aria-hidden="true">' +
            '<rect x="4" y="4" width="72" height="14" rx="1.5" fill="#f7e6a1" fill-opacity=".82" transform="rotate(-8 40 12)"/>' +
          '</svg>' +
          '<p class="hermes-leitura-texto" id="hermesLeituraTexto"></p>' +
          '<button type="button" class="hermes-leitura-resolvido" id="hermesLeituraResolvido">Resolvido ✓</button>' +
        '</figure>';
      var shell = $('shell') || document.body;
      shell.appendChild(leitura);
    }
    return postit;
  }

  function bindOnce() {
    if (bindOnce.ok) return;
    bindOnce.ok = true;
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('button, .hermes-postit-folha, .hermes-leitura-backdrop') : null;
      if (!t) return;
      if (t.id === 'hermesPostitFab' || t.closest && t.closest('#hermesPostitFab')) {
        e.preventDefault();
        var items = pending();
        if (items[0]) abrirLeitura(items[0]);
        return;
      }
      if (t.classList && t.classList.contains('hermes-postit-tab')) {
        e.preventDefault();
        selectedId = t.getAttribute('data-id');
        renderPostit();
        var cur = pending().filter(function (a) { return a.id === selectedId; })[0];
        if (cur) abrirLeitura(cur);
        return;
      }
      if (t.id === 'hermesPostitFolha' || (t.closest && t.closest('#hermesPostitFolha') && !t.classList.contains('hermes-postit-resolvido') && t.id !== 'hermesPostitResolvido')) {
        if (t.id === 'hermesPostitResolvido' || (t.classList && t.classList.contains('hermes-postit-resolvido'))) return;
        var c = atual();
        if (c) abrirLeitura(c);
        return;
      }
      if (t.id === 'hermesPostitResolvido' || (t.classList && t.classList.contains('hermes-postit-resolvido') && t.closest && t.closest('#hermesPostit'))) {
        e.preventDefault();
        resolverAtual();
        return;
      }
      if (t.id === 'hermesLeituraResolvido' || (t.classList && t.classList.contains('hermes-leitura-resolvido'))) {
        e.preventDefault();
        resolverAtual();
        fecharLeitura();
        return;
      }
      if (t.id === 'hermesLeituraFechar' || t.id === 'hermesLeituraBackdrop' || (t.classList && t.classList.contains('hermes-leitura-backdrop'))) {
        e.preventDefault();
        fecharLeitura();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && leituraAberta) fecharLeitura();
    });
  }

  function atual() {
    var items = pending();
    if (!items.length) return null;
    var found = items.filter(function (a) { return a.id === selectedId; })[0];
    return found || items[0];
  }

  function resolverAtual() {
    var a = atual();
    if (!a) return;
    var items = pending();
    var idx = 0;
    for (var i = 0; i < items.length; i++) if (items[i].id === a.id) idx = i;
    marcarResolvido(a);
    var next = pending();
    if (!next.length) {
      selectedId = null;
      fecharLeitura();
      return;
    }
    selectedId = next[Math.min(idx, next.length - 1)].id;
    renderPostit();
    if (leituraAberta) abrirLeitura(atual());
  }

  function placeNode(postit, lugar) {
    var main = document.querySelector('#shell .main') || document.querySelector('.main');
    var hermes = $('hermes');
    postit.classList.remove('hermes-postit-lugar-topo', 'hermes-postit-lugar-abaixo', 'hermes-postit-lugar-hermes');
    postit.classList.add('hermes-postit-lugar-' + lugar);
    if (lugar === 'hermes' && hermes) {
      if (postit.parentNode !== hermes) hermes.appendChild(postit);
    } else if (main) {
      if (postit.parentNode !== main) main.appendChild(postit);
    }
  }

  function renderPostit() {
    var postit = ensureMarkup();
    if (!postit) return;
    bindOnce();
    var items = pending();
    var lugar = lugarAtual();
    placeNode(postit, lugar);
    var n = items.length;
    var fab = $('hermesPostitFab');
    var fabN = $('hermesPostitFabN');
    var tabs = $('hermesPostitTabs');
    var texto = $('hermesPostitTexto');
    var shell = $('shell');
    var visivel = !!(shell && !shell.classList.contains('hidden') && n > 0);
    postit.hidden = !visivel;
    postit.setAttribute('data-count', String(n));
    if (fabN) fabN.textContent = n > 9 ? '9+' : String(n);
    if (fab) {
      fab.hidden = !visivel;
      fab.setAttribute('aria-label', n === 1 ? 'Abrir avisos, 1 aviso' : 'Abrir avisos, ' + n + ' avisos');
    }
    if (!visivel) return;
    var cur = atual();
    selectedId = cur ? cur.id : null;
    if (tabs) {
      tabs.innerHTML = items.map(function (a, i) {
        var on = a.id === selectedId ? ' is-on' : '';
        return '<button type="button" class="hermes-postit-tab' + on + '" role="tab" aria-selected="' +
          (a.id === selectedId ? 'true' : 'false') + '" data-id="' + escapeHtml(a.id) + '" id="hermesTab-' +
          escapeHtml(a.id) + '">' + (i + 1) + '</button>';
      }).join('');
    }
    if (texto && cur) texto.textContent = cur.texto;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function positionLeitura() {
    var papel = $('hermesLeituraPapel');
    var visor = $('hermesVisor');
    if (!papel) return;
    papel.style.left = '';
    papel.style.top = '';
    if (window.matchMedia && window.matchMedia('(max-width:900px)').matches) return;
    if (!visor) return;
    var r = visor.getBoundingClientRect();
    var w = papel.offsetWidth || 300;
    var h = papel.offsetHeight || 220;
    var left = Math.round(r.right - 18);
    var top = Math.round(r.top + r.height / 2 - h / 2 - 10);
    if (left + w > window.innerWidth - 16) left = window.innerWidth - w - 16;
    if (top < 16) top = 16;
    if (top + h > window.innerHeight - 16) top = Math.max(16, window.innerHeight - h - 16);
    papel.style.left = left + 'px';
    papel.style.top = top + 'px';
  }

  function abrirLeitura(aviso) {
    ensureMarkup();
    if (!aviso) return;
    selectedId = aviso.id;
    var box = $('hermesLeitura');
    var p = $('hermesLeituraTexto');
    var papel = $('hermesLeituraPapel');
    if (p) p.textContent = aviso.texto;
    if (box) {
      box.hidden = false;
      box.classList.remove('is-in');
      void box.offsetWidth;
      box.classList.add('is-open', 'is-in');
    }
    if (papel) {
      papel.classList.remove('is-in');
      void papel.offsetWidth;
      papel.classList.add('is-in');
    }
    leituraAberta = true;
    positionLeitura();
    renderPostit();
  }

  function fecharLeitura() {
    var box = $('hermesLeitura');
    if (box) {
      box.classList.remove('is-open', 'is-in');
      box.hidden = true;
    }
    leituraAberta = false;
  }

  function updateBadge() {
    var badge = $('hermesAvisosBadge');
    var btn = $('hermesAvisosBtn');
    var n = pending().length;
    if (!badge || !btn) return;
    if (n > 0) {
      badge.hidden = false;
      badge.textContent = n > 9 ? '9+' : String(n);
      btn.classList.add('has-new');
      btn.setAttribute('aria-label', n === 1 ? 'Ouvir avisos, 1 aviso novo' : 'Ouvir avisos, ' + n + ' avisos novos');
    } else {
      badge.hidden = true;
      badge.textContent = '';
      btn.classList.remove('has-new');
      if (btn.getAttribute('aria-pressed') !== 'true') btn.setAttribute('aria-label', 'Ouvir avisos');
    }
  }

  function syncBalloon(forceText) {
    var el = $('hermesStatus');
    if (!el) return;
    if (forceText != null) return;
    if (leituraAberta) return;
    if (root.HermesAvisos && root.HermesAvisos.playing && root.HermesAvisos.playing()) return;
    var items = pending();
    if (!items.length) {
      if (el.dataset.kind === 'aviso') {
        el.hidden = true;
        el.textContent = '';
        el.removeAttribute('data-kind');
      }
      return;
    }
    if (rotIndex >= items.length) rotIndex = 0;
    var a = items[rotIndex];
    el.hidden = false;
    el.dataset.kind = 'aviso';
    el.textContent = a.texto;
    el.title = a.texto;
    el.setAttribute('aria-live', 'polite');
  }

  function startRotate() {
    if (rotTimer) clearInterval(rotTimer);
    rotTimer = setInterval(function () {
      var items = pending();
      if (items.length > 1) rotIndex = (rotIndex + 1) % items.length;
      syncBalloon();
    }, 7000);
  }

  function sigOf(list) {
    return list.map(function (a) { return a.id + ':' + hashTexto(a.texto); }).join('|');
  }

  function refresh() {
    var sig = sigOf(pending());
    if (sig !== lastSig) {
      lastSig = sig;
      emit();
    } else {
      updateBadge();
      renderPostit();
    }
  }

  function startPoll() {
    if (pollId) clearInterval(pollId);
    pollId = setInterval(function () {
      var d = dataApp();
      if (!d) return;
      refresh();
    }, 1500);
  }

  function boot() {
    ensureMarkup();
    bindOnce();
    refresh();
    startRotate();
    startPoll();
    var shell = $('shell');
    if (shell && window.MutationObserver) {
      new MutationObserver(function () { renderPostit(); syncBalloon(); })
        .observe(shell, { attributes: true, attributeFilter: ['class'] });
    }
    window.addEventListener('resize', function () {
      if (leituraAberta) positionLeitura();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  root.HermesAvisosFonte = {
    welcome: root.HERMES_AVISO_BOAS_VINDAS,
    hash: hashTexto,
    all: todos,
    pending: pending,
    resolve: marcarResolvido,
    resetResolved: function () { writeResolvidos([]); selectedId = null; emit(); },
    resolved: readResolvidos,
    compute: function () { return avisosDinamicos(dataApp(), new Date()); },
    refresh: refresh,
    setLugar: setLugar,
    lugar: lugarAtual,
    abrirLeitura: abrirLeitura,
    fecharLeitura: fecharLeitura,
    lendo: function () { return leituraAberta; },
    atual: atual,
    onChange: function (cb) { if (typeof cb === 'function') changeCbs.push(cb); }
  };
})(typeof window !== 'undefined' ? window : this);
