/*
 * Camada de dados compartilhada pelas páginas.
 * Com PARTIDAS_API configurado: lê/grava na planilha Google (Apps Script).
 * Sem ele: usa data/decks.js e guarda listas/partidas só neste navegador.
 */
window.PauperDados = (function () {
  "use strict";
  var API = (window.PARTIDAS_API || "").trim();
  var K = { partidas: "pauper_partidas_local", listas: "pauper_listas_local", mine: "pauper_minhas", nick: "pauper_jogador", senha: "pauper_admin", sessao: "pauper_sessao" };

  function store(k, v) {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null");
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { return null; }
  }
  function session(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v);
    } catch (e) { return null; }
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  /** decks.js → mesmo formato da planilha */
  function decksDoArquivo() {
    var out = [], n = 0;
    (window.PAUPER ? window.PAUPER.arquetipos : []).forEach(function (a) {
      a.decks.forEach(function (d) {
        n++;
        out.push({ id: "f" + n, arquetipo: a.nome, deck: d.nome, cores: d.cores, tier: d.tier, tag: d.tag, ordem: n });
      });
    });
    return out;
  }

  /** linhas de deck → arquétipos agrupados, na ordem em que aparecem */
  function agrupar(decks) {
    var map = {}, arqs = [];
    decks.slice().sort(function (a, b) { return (Number(a.ordem) || 0) - (Number(b.ordem) || 0); }).forEach(function (d) {
      var k = String(d.arquetipo).trim();
      if (!map[k]) { map[k] = { nome: k, decks: [] }; arqs.push(map[k]); }
      map[k].decks.push({ id: String(d.id), nome: String(d.deck), cores: String(d.cores || "C"), tier: String(d.tier || "C").toUpperCase(), tag: String(d.tag || ""), apelidos: String(d.apelidos || "") });
    });
    return arqs;
  }

  function changelogDoArquivo() {
    var out = [];
    ((window.PAUPER && window.PAUPER.changelog) || []).forEach(function (c) { c.itens.forEach(function (t) { out.push({ data: c.data, texto: t }); }); });
    return out;
  }

  function carregar() {
    if (!API) {
      var locais = store(K.listas) || [];
      return Promise.resolve({
        modo: "local", decksNaPlanilha: false, listasResumo: resumoLocal(locais),
        atualizado: window.PAUPER && window.PAUPER.atualizado,
        arquetipos: agrupar(decksDoArquivo()),
        listas: store(K.listas) || [], partidas: store(K.partidas) || [],
        historico: changelogDoArquivo(),
        pendentes: [], sync: ""
      });
    }
    // sem login não há o que carregar: a página fica atrás da tela de entrar
    if (!token()) return new Promise(function () {});
    return enviar({ action: "carregar" })
      .then(function (j) {
        var temDecks = (j.decks || []).length > 0;
        var hist = (j.historico || []).concat(temDecks ? [] : changelogDoArquivo());
        return {
          modo: "planilha", decksNaPlanilha: temDecks,
          atualizado: j.atualizado || (window.PAUPER && window.PAUPER.atualizado),
          arquetipos: agrupar(temDecks ? j.decks : decksDoArquivo()),
          listas: [], listasResumo: j.listasResumo || { porDeck: [], total: 0, d30: 0 }, partidas: j.partidas || [],
          historico: hist,
          pendentes: j.pendentes || [],
          sync: j.sync || ""
        };
      });
  }

  function token(v) {
    try {
      if (v === undefined) { var x = JSON.parse(localStorage.getItem(K.sessao) || "null"); return x && x.token; }
      if (v === null) localStorage.removeItem(K.sessao); else localStorage.setItem(K.sessao, JSON.stringify(v));
    } catch (e) { return null; }
  }
  function sessao() { try { return JSON.parse(localStorage.getItem(K.sessao) || "null"); } catch (e) { return null; } }

  function resumoLocal(listas) {
    var lim = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), por = {}, d30 = 0;
    listas.forEach(function (l) {
      var k = String(l.deck_id || "") || "nome:" + String(l.deck).toLowerCase();
      if (!por[k]) por[k] = { deck_id: String(l.deck_id || ""), deck: l.deck, total: 0, d30: 0 };
      por[k].total++; if (String(l.data) >= lim) { por[k].d30++; d30++; }
    });
    return { porDeck: Object.keys(por).map(function (k) { return por[k]; }), total: listas.length, d30: d30 };
  }

  function enviar(body) {
    if (!body.token && token()) body.token = token();
    if (!API) return local(body);
    // text/plain evita a checagem CORS (preflight), que o Apps Script não responde
    return fetch(API, { method: "POST", body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) {
          // sessão expirada/bloqueada: volta para a tela de login
          if (body.action !== "login" && body.action !== "cadastrar" && /Entre na sua conta|Sessão inválida|sessão expirou|bloqueada|Conta não encontrada/i.test(j.erro || "")) {
            token(null); if (window.Auth && Auth.portao) Auth.portao();
          }
          throw new Error(j.erro || "Falha ao salvar");
        }
        return j;
      });
  }

  function local(b) {
    var p;
    if (b.action === "add") { p = store(K.partidas) || []; p.push(b.partida); store(K.partidas, p); return Promise.resolve({ ok: true }); }
    if (b.action === "delete") { store(K.partidas, (store(K.partidas) || []).filter(function (x) { return x.id !== b.id; })); return Promise.resolve({ ok: true }); }
    if (b.action === "addLista") { p = store(K.listas) || []; var l = Object.assign({ id: uid() }, b.lista); p.push(l); store(K.listas, p); return Promise.resolve({ ok: true, id: l.id }); }
    if (b.action === "deleteLista") { store(K.listas, (store(K.listas) || []).filter(function (x) { return x.id !== b.id; })); return Promise.resolve({ ok: true }); }
    return Promise.reject(new Error("Edição de decks só funciona com a planilha configurada"));
  }

  /* chaves para apagar o que este aparelho criou */
  var mine = store(K.mine) || {};
  function guardarChave(id, chave) { mine[id] = chave; store(K.mine, mine); }
  function chaveDe(id) { return mine[id]; }
  function esquecer(id) { delete mine[id]; store(K.mine, mine); }

  /** GET genérico no Apps Script (ex.: {action:"torneios", mes:"2026-12"}) */
  function consultar(params) {
    if (!API) return Promise.reject(new Error("Configure a planilha (assets/config.js) para usar esta função"));
    return enviar(Object.assign({}, params));
  }

  return {
    temPlanilha: !!API,
    consultar: consultar,
    token: token,
    sessao: sessao,
    carregar: carregar,
    enviar: enviar,
    uid: uid,
    novaChave: function () { return uid() + uid(); },
    guardarChave: guardarChave, chaveDe: chaveDe, esquecer: esquecer,
    nick: function (v) { return v === undefined ? store(K.nick) : store(K.nick, v); },
    senha: function (v) { return session(K.senha, v); },
    decksDoArquivo: decksDoArquivo
  };
})();
