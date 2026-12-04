/* Avisos genéricos do Hermes no EscalaMed.
 *
 * Como atualizar
 * ──────────────
 * 1. O recado de boas-vindas está em HERMES_AVISO_BOAS_VINDAS, no começo.
 *    Ele sempre aparece primeiro (enquanto não for marcado como Resolvido).
 *    Na área da Direção, o “Oi Bruna!” do começo é omitido (v4.25).
 *    A saudação “Oi Bruna!” permanece na área administrativa (v4.31),
 *    porque quem usa essa área é a Bruna.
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
 *      • escala-ausente-YYYY-MM — o mês atual ou o próximo não tem escala
 *        salva (publicada). Some quando ela salvar, ou se já houver envio
 *        desse mês na fila (recebido/organizando/rascunho_pronto).
 *      • contratos-vencendo-60d — há contratos com vigência acabando
 *        nos próximos 60 dias (campo fim, mesma regra do app).
 *        Só aparece na área administrativa (v4.31; na v4.25 ficou na Direção).
 *      • contratos-vencidos-sem-vigencia — há contratos já vencidos
 *        ou sem data de vigência (fim vazio). Só na área administrativa (v4.31).
 *      • fila-pronta-YYYY-MM — a escala enviada pela fila de importação
 *        foi organizada pelo Hermes (status rascunho_pronto) e espera
 *        a Bruna conferir e salvar. Some sozinho quando ela salva.
 * 4. "Resolvido ✓" grava em localStorage a chave
 *    escalamed.hermesAvisosResolvidos, com {id, hash} (hash do texto).
 *    O aviso só reaparece se o texto mudar (ex.: mudou a quantidade de
 *    trocas) ou se chegar um aviso novo. Para reexibir tudo no teste:
 *    localStorage.removeItem('escalamed.hermesAvisosResolvidos').
 * 5. Os avisos aparecem só no post-it do canto (e no selo, no celular).
 *    Não há folha grande nem texto no painel do Hermes.
 * 6. Colocação do post-it: canto superior direito (padrão). Prévia:
 *    ?lugar=topo|abaixo|hermes ou localStorage.escalamedHermesPostitLugar.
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

  function inDirecao() {
    if (root.EscalaMed && typeof root.EscalaMed.inDirecao === 'function') {
      try { return !!root.EscalaMed.inDirecao(); } catch (e) { /* ignore */ }
    }
    var S = root.EscalaMed && root.EscalaMed.S;
    return !!(S && S.gate === 'direcao');
  }

  function isStaffAdmin() {
    if (inDirecao()) return false;
    var S = root.EscalaMed && root.EscalaMed.S;
    var k = S && S.me && S.me.kind;
    return k === 'master' || k === 'escalista';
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

  /* Escala "salva" = pelo menos um setor publicado no mês (status published).
     Rascunho (draft) não conta: é o que a Bruna ainda não salvou. */
  function temEscala(data, ym) {
    if (!data || !Array.isArray(data.schedules)) return null;
    for (var i = 0; i < data.schedules.length; i++) {
      var sc = data.schedules[i];
      if (sc && sc.month_ref === ym && sc.status === 'published') return true;
    }
    return false;
  }

  /* Envio da fila ainda em andamento para o mês: o aviso de "falta subir" some. */
  var FILA_EM_ANDAMENTO = { recebido: 1, organizando: 1, rascunho_pronto: 1 };
  function filaEmAndamento(data, ym) {
    var fila = data && Array.isArray(data.escalaImportacoes) ? data.escalaImportacoes : [];
    for (var i = 0; i < fila.length; i++) {
      if (fila[i] && fila[i].mes_ref === ym && FILA_EM_ANDAMENTO[fila[i].status]) return true;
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
        if (temEscala(data, ym) === false && !filaEmAndamento(data, ym)) {
          out.push({
            id: 'escala-ausente-' + ym,
            tipo: 'dinamico',
            prioridade: ym === cur ? 70 : 60,
            texto: 'Bruna, falta subir as escalas de ' + nomeMes(ym) + '.'
          });
        }
      });
    }
    /* v4.22/v4.28: fila de importação — arquivo recebido; o sistema organiza e publica */
    var fila = Array.isArray(data.escalaImportacoes) ? data.escalaImportacoes : [];
    var prontos = {};
    fila.forEach(function (x) {
      if (x && x.status === 'rascunho_pronto' && /^\d{4}-\d{2}$/.test(String(x.mes_ref || ''))) prontos[x.mes_ref] = true;
    });
    Object.keys(prontos).sort().forEach(function (ym) {
      out.push({
        id: 'fila-pronta-' + ym,
        tipo: 'dinamico',
        prioridade: 90,
        texto: 'Bruna, a escala de ' + nomeMes(ym) + ' que você enviou está na fila. O sistema vai organizar e publicar.'
      });
    });
    /* Avisos de contratos na área administrativa (v4.31); não aparecem na Direção. */
    if (isStaffAdmin()) {
      var ctr = contarContratos(data, now);
      if (ctr) {
        if (ctr.vencendo > 0) {
          out.push({
            id: 'contratos-vencendo-60d',
            tipo: 'dinamico',
            prioridade: 74,
            texto: ctr.vencendo === 1
              ? 'Há 1 contrato vencendo nos próximos 60 dias. Avise o Bruno, por favor.'
              : 'Há ' + ctr.vencendo + ' contratos vencendo nos próximos 60 dias. Avise o Bruno, por favor.'
          });
        }
        if (ctr.vencidosOuSem > 0) {
          out.push({
            id: 'contratos-vencidos-sem-vigencia',
            tipo: 'dinamico',
            prioridade: 75,
            texto: ctr.vencidosOuSem === 1
              ? 'Há 1 contrato vencido ou sem vigência. Atualize o arquivo Excel de contratos, pegando os dados com o Bruno.'
              : 'Há ' + ctr.vencidosOuSem + ' contratos vencidos ou sem vigência. Atualize o arquivo Excel de contratos, pegando os dados com o Bruno.'
          });
        }
      }
    }
    return out;
  }

  /* Mesma regra do app (ctrStatus / AVISO_DIAS = 60): campo fim em
     S.data.contracts (tabela public.contracts). Não usa a planilha local. */
  var AVISO_DIAS_CONTRATO = 60;
  function diasAteFim(fim, now) {
    if (!fim) return null;
    var s = String(fim).trim();
    if (!s) return null;
    var iso = s.length >= 10 ? s.slice(0, 10) : s;
    var tEnd = Date.parse(iso + 'T23:59:59-03:00');
    if (isNaN(tEnd)) return null;
    var tNow = (now && now.getTime) ? now.getTime() : Date.now();
    return Math.round((tEnd - tNow) / 864e5);
  }
  function contarContratos(data, now) {
    if (!data || !Array.isArray(data.contracts)) return null;
    var vencendo = 0, vencidosOuSem = 0;
    for (var i = 0; i < data.contracts.length; i++) {
      var c = data.contracts[i];
      if (!c) continue;
      var dias = diasAteFim(c.fim, now);
      if (dias == null) vencidosOuSem++;
      else if (dias < 0) vencidosOuSem++;
      else if (dias <= AVISO_DIAS_CONTRATO) vencendo++;
    }
    return { vencendo: vencendo, vencidosOuSem: vencidosOuSem, total: data.contracts.length };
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
    if (bv && inDirecao()) bv.texto = bv.texto.replace(/^Oi Bruna!\s*/, '');
    if (bv && bv.texto && noPrazo(bv, now)) list.push(bv);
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
    syncPapel();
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
    fecharLeitura();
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
        toggleCartao();
        return;
      }
      if (t.classList && t.classList.contains('hermes-postit-tab')) {
        e.preventDefault();
        selectedId = t.getAttribute('data-id');
        renderPostit();
        pulsarLeitura(4500);
        return;
      }
      if (t.id === 'hermesPostitResolvido' || (t.classList && t.classList.contains('hermes-postit-resolvido') && t.closest && t.closest('#hermesPostit'))) {
        e.preventDefault();
        resolverAtual();
        return;
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') fecharCartao();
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
      fecharCartao();
      return;
    }
    selectedId = next[Math.min(idx, next.length - 1)].id;
    renderPostit();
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
    if (!visivel) { syncPapel(); return; }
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
    syncPapel();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function fecharLeitura() {
    /* v4.19: a folha grande ao lado do Hermes foi desligada. */
    var box = $('hermesLeitura');
    if (box) {
      box.classList.remove('is-open', 'is-in');
      box.hidden = true;
    }
    leituraAberta = false;
  }

  function toggleCartao() {
    var postit = $('hermesPostit');
    if (!postit) return;
    if (postit.classList.contains('is-open')) fecharCartao();
    else abrirCartao();
  }
  function abrirCartao() {
    var postit = $('hermesPostit');
    if (postit) {
      postit.classList.add('is-open');
      var fab = $('hermesPostitFab');
      if (fab) fab.setAttribute('aria-expanded', 'true');
    }
  }
  function fecharCartao() {
    var postit = $('hermesPostit');
    if (postit) postit.classList.remove('is-open');
    var fab = $('hermesPostitFab');
    if (fab) fab.setAttribute('aria-expanded', 'false');
  }

  /* Só escolhe o recado no post-it do canto — não abre folha grande. */
  function selecionar(aviso) {
    if (!aviso) return;
    selectedId = aviso.id;
    renderPostit();
    pulsarLeitura(4500);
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

  var lendoForcado = '';
  var lendoAtivoAte = 0;
  var lendoTimer = 0;

  function pulsarLeitura(ms) {
    lendoAtivoAte = Date.now() + (ms || 4200);
    if (lendoTimer) clearTimeout(lendoTimer);
    lendoTimer = setTimeout(function () { lendoTimer = 0; syncPapel(); }, (ms || 4200) + 40);
    syncPapel();
  }

  function setLendo(modo) {
    if (modo === 'ativo' || modo === 2 || modo === '2') lendoForcado = 'ativo';
    else lendoForcado = '';
    syncPapel();
  }

  function modoLendo() {
    if (!pending().length) return '';
    if (lendoForcado === 'ativo') return 'ativo';
    try {
      if (window.HermesAvisos && typeof window.HermesAvisos.playing === 'function' && window.HermesAvisos.playing()) return 'ativo';
    } catch (e) { /* ignore */ }
    if (Date.now() < lendoAtivoAte) return 'ativo';
    return '1';
  }

  function ensurePapel() {
    var visor = $('hermesVisor');
    if (!visor) return null;
    var el = $('hermesPapel');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'hermesPapel';
    el.className = 'hermes-papel';
    el.setAttribute('aria-hidden', 'true');
    el.hidden = true;
    el.innerHTML =
      '<svg class="hermes-papel-svg" viewBox="0 0 60 76" width="60" height="76" focusable="false" aria-hidden="true">' +
        '<rect x="2.2" y="4" width="55.6" height="69.5" rx="3.2" fill="#ffe56a" stroke="#d9b83c" stroke-width="1.15"/>' +
        '<rect x="19" y="0.6" width="22" height="7.2" rx="1.1" fill="#fff6c8" opacity="0.92"/>' +
        '<path d="M10 20.5q8-2.2 20 0t18 1" fill="none" stroke="#6b5420" stroke-width="1.55" stroke-linecap="round"/>' +
        '<path d="M10 30.5q10 1.8 22-1.1t16 0.2" fill="none" stroke="#6b5420" stroke-width="1.55" stroke-linecap="round"/>' +
        '<path d="M10 40.5q6-2 18 1.1t20-1" fill="none" stroke="#6b5420" stroke-width="1.55" stroke-linecap="round"/>' +
        '<path d="M10 50.5q9 1.1 16 0t14 1" fill="none" stroke="#6b5420" stroke-width="1.55" stroke-linecap="round"/>' +
        '<path d="M10 60.5q8-1.1 14 0.2" fill="none" stroke="#6b5420" stroke-width="1.55" stroke-linecap="round"/>' +
      '</svg>' +
      '<span class="hermes-papel-n" id="hermesPapelN"></span>';
    visor.appendChild(el);
    return el;
  }

  function syncPapel() {
    var visor = $('hermesVisor');
    if (!visor) return;
    var el = ensurePapel();
    if (!el) return;
    var n = pending().length;
    var modo = modoLendo();
    var show = n > 0;
    el.hidden = !show;
    var nEl = $('hermesPapelN');
    if (nEl) {
      nEl.textContent = n > 9 ? '9+' : String(n);
      nEl.hidden = !show;
    }
    if (show) {
      visor.setAttribute('data-lendo', modo);
      visor.setAttribute('data-papel-n', String(n));
      visor.classList.add('is-lendo');
      visor.classList.toggle('is-lendo-ativo', modo === 'ativo');
    } else {
      visor.removeAttribute('data-lendo');
      visor.removeAttribute('data-papel-n');
      visor.classList.remove('is-lendo', 'is-lendo-ativo');
    }
  }

  function syncBalloon() {
    /* Avisos ficam só no post-it do canto; não entram no painel do Hermes. */
    var el = $('hermesStatus');
    if (!el) return;
    if (el.dataset.kind === 'aviso') {
      el.hidden = true;
      el.textContent = '';
      el.removeAttribute('data-kind');
      el.removeAttribute('title');
      el.removeAttribute('aria-live');
    }
  }

  function startRotate() {
    if (rotTimer) { clearInterval(rotTimer); rotTimer = 0; }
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
    fecharLeitura();
    syncBalloon();
    syncPapel();
    var shell = $('shell');
    if (shell && window.MutationObserver) {
      new MutationObserver(function () { renderPostit(); syncBalloon(); })
        .observe(shell, { attributes: true, attributeFilter: ['class'] });
    }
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
    abrirLeitura: function () { fecharLeitura(); },
    fecharLeitura: fecharLeitura,
    selecionar: selecionar,
    lendo: modoLendo,
    setLendo: setLendo,
    atual: atual,
    onChange: function (cb) { if (typeof cb === 'function') changeCbs.push(cb); }
  };
})(typeof window !== 'undefined' ? window : this);
