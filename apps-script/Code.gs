/**
 * Backend do site Decks Pauper (GitHub Pages + Google Sheets).
 *
 * Abas criadas automaticamente nesta planilha:
 *   Decks      – classificação dos decks (editável pelo site com senha de admin)
 *   Listas     – listas de deck enviadas pelos jogadores
 *   Partidas   – registro de partidas
 *   Historico  – log automático das mudanças nos decks
 *   Eventos    – eventos do mtgtop8 já processados pela sincronização
 *   Pendentes  – listas do mtgtop8 cujo arquétipo ainda não tem deck associado
 *   Usuarios   – contas do site (senha guardada só como hash; a 1ª conta vira admin)
 *   TorEventos, TorInscritos, TorMesas – torneios organizados pelo site (estilo Companion)
 *   Ligas      – ligas com várias etapas (cada etapa é um torneio do site) e ranking geral
 *
 * SINCRONIZAÇÃO AUTOMÁTICA: rode uma vez a função instalarSincronizacao
 *
 * SENHA DE ADMIN: Configurações do projeto (engrenagem) > Propriedades do script >
 *   Adicionar propriedade:  ADMIN_SENHA  =  sua senha
 *
 * Implantar: Implantar > Gerenciar implantações > lápis > Versão: Nova versão
 *   (Executar como: Eu • Quem pode acessar: Qualquer pessoa)
 */

var ABAS = {
  Decks: ['id', 'arquetipo', 'deck', 'cores', 'tier', 'tag', 'ordem', 'atualizado_em', 'apelidos'],
  Listas: ['id', 'deck_id', 'deck', 'jogador', 'titulo', 'lista', 'link', 'data', 'registrado_em', 'chave', 'origem', 'usuario_id'],
  Pendentes: ['id', 'arquetipo_top8', 'jogador', 'titulo', 'lista', 'link', 'data'],
  Eventos: ['id', 'nome', 'data', 'listas', 'salvas', 'pendentes', 'processado_em', 'obs'],
  Partidas: ['id', 'data', 'jogador', 'deck', 'oponente', 'resultado', 'placar', 'evento', 'registrado_em', 'chave', 'usuario_id'],
  Usuarios: ['id', 'nick', 'hash', 'sal', 'papel', 'status', 'criado_em', 'ultimo_login'],
  TorEventos: ['id', 'nome', 'data', 'status', 'rodadas', 'top', 'tempo', 'rodada', 'fase', 'inicio_rodada', 'criador_id', 'criador', 'criado_em', 'exportado', 'local'],
  TorInscritos: ['id', 'torneio_id', 'usuario_id', 'nick', 'deck', 'drop', 'criado_em', 'lista'],
  Ligas: ['id', 'nome', 'etapas', 'torneios', 'criador_id', 'criador', 'criado_em'],
  TorMesas: ['id', 'torneio_id', 'rodada', 'fase', 'mesa', 'j1', 'j2', 'v1', 'v2', 'e', 'status', 'reportado_por', 'atualizado_em'],
  Historico: ['data', 'texto']
};
var OCULTAS = { chave: true, registrado_em: true, atualizado_em: true, hash: true, sal: true };
var TIERS = { '1': 'Tier 1', '2': 'Tier 2', 'C': 'Competitive', 'R': 'Rogue' };
var TZ = 'America/Sao_Paulo';

/* ---------------- utilidades ---------------- */
function aba_(nome) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    sh.appendRow(ABAS[nome]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, ABAS[nome].length).setFontWeight('bold');
    var iChave = ABAS[nome].indexOf('chave');
    if (iChave > -1) sh.hideColumns(iChave + 1);
  } else if (!COLS_OK[nome]) {
    // versões novas do script podem acrescentar colunas no fim
    var cab = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0];
    ABAS[nome].forEach(function (c) {
      if (cab.indexOf(c) < 0) { sh.getRange(1, cab.length + 1).setValue(c).setFontWeight('bold'); cab.push(c); }
    });
  }
  COLS_OK[nome] = true;
  return sh;
}
var COLS_OK = {};
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function txt_(v, max) { return String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max); }
function linha_(v, max) { return txt_(v, max).replace(/\s+/g, ' '); }
function seguro_(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; } // evita fórmulas injetadas
function hojeISO_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function dataISO_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var s = String(v || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : hojeISO_();
}
function ler_(nome) {
  var vals = aba_(nome).getDataRange().getValues();
  var cab = vals.shift();
  return vals.filter(function (l) { return l.join('') !== ''; }).map(function (l) {
    var o = {};
    cab.forEach(function (c, i) { o[c] = c === 'data' ? dataISO_(l[i]) : l[i]; });
    if (o.id !== undefined) o.id = String(o.id);
    return o;
  });
}
function publico_(o) { var r = {}; for (var k in o) if (!OCULTAS[k]) r[k] = o[k]; return r; }
function linhaDoId_(sh, id) {
  var ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (var r = ids.length - 1; r >= 1; r--) if (String(ids[r][0]) === String(id)) return r + 1;
  return -1;
}
/** Exige administrador: usuário logado com papel admin (ou a senha antiga ADMIN_SENHA). */
function admin_(b) {
  b = b || {};
  if (b.token) {
    var u = usuarioDoToken_(b.token);
    if (u.papel !== 'admin') throw new Error('Só administradores podem fazer isso');
    return u;
  }
  var certa = PropertiesService.getScriptProperties().getProperty('ADMIN_SENHA');
  if (certa && b.senha && String(b.senha) === certa) return { id: 'admin', nick: 'admin', papel: 'admin' };
  throw new Error('Entre com uma conta de administrador');
}
function log_(texto) { aba_('Historico').appendRow([hojeISO_(), texto]); }
function marcaAtualizacao_() { PropertiesService.getScriptProperties().setProperty('ATUALIZADO', hojeISO_()); }
function cores_(v) { return String(v || '').toUpperCase().replace(/[^WUBRGCX]/g, '').split('').filter(function (c, i, a) { return a.indexOf(c) === i; }).join('') || 'C'; }
function deckLimpo_(d) {
  var tier = String(d.tier || 'C').toUpperCase();
  if (!TIERS[tier]) throw new Error('Tier inválido');
  var o = {
    arquetipo: seguro_(linha_(d.arquetipo, 50)),
    deck: seguro_(linha_(d.deck, 50)),
    cores: cores_(d.cores),
    tier: tier,
    tag: seguro_(linha_(d.tag, 30)) || 'Midrange',
    apelidos: seguro_(linha_(d.apelidos, 300))
  };
  if (!o.arquetipo || !o.deck) throw new Error('Informe o nome do deck e o arquétipo');
  return o;
}

/* ---------------- GET ---------------- */
/** Leitura aberta foi desligada: tudo exige login (veja a ação "carregar"). */
function doGet(e) {
  return json_({ ok: false, erro: 'Entre na sua conta para ver o site', login: true });
}

/** Contagem de listas por deck: total e últimos 30 dias. */
function resumoListas_() {
  var lim = Utilities.formatDate(new Date(Date.now() - 30 * 864e5), TZ, 'yyyy-MM-dd');
  var por = {}, total = 0, d30 = 0;
  ler_('Listas').forEach(function (l) {
    var k = String(l.deck_id || '') || 'nome:' + norm_(l.deck);
    if (!por[k]) por[k] = { deck_id: String(l.deck_id || ''), deck: l.deck, total: 0, d30: 0 };
    por[k].total++; total++;
    if (String(l.data) >= lim) { por[k].d30++; d30++; }
  });
  return { porDeck: Object.keys(por).map(function (k) { return por[k]; }), total: total, d30: d30 };
}

function dadosDoSite_() {
  var props = PropertiesService.getScriptProperties();
  return {
    atualizado: props.getProperty('ATUALIZADO') || '',
    decks: ler_('Decks').map(publico_),
    // listas: só as contagens por deck (o texto vem sob demanda em "listasDeck")
    listasResumo: resumoListas_(),
    partidas: ler_('Partidas').map(publico_),
    historico: ler_('Historico').slice(-150),
    pendentes: resumoPendentes_(),
    sync: props.getProperty('ULTIMA_SYNC') || ''
  };
}

/* ---------------- POST ---------------- */
// ações que não seguram a trava geral (leituras; a busca do mtgtop8 trava só ao gravar)
var SO_LEITURA = { carregar: 1, torneios: 1, torneio: 1, eu: 1, login: 1, torListar: 1, torVer: 1, sync: 1, ligaListar: 1, ligaVer: 1 };
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var b = JSON.parse(e.postData.contents);
    if (!SO_LEITURA[b.action]) {
      if (!lock.tryLock(30000)) throw new Error('A planilha está ocupada agora. Tente de novo em alguns segundos.');
    }
    var f = ACOES[b.action];
    if (!f) return json_({ ok: false, erro: 'Ação desconhecida' });
    var r = f(b) || {};
    r.ok = true;
    return json_(r);
  } catch (err) {
    return json_({ ok: false, erro: String(err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (e) { /* não estava travado */ }
  }
}

/** Trava a planilha só durante uma gravação curta (usado pela busca do mtgtop8). */
function comTrava_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('A planilha está ocupada agora. Tente de novo em alguns segundos.');
  try { return fn(); } finally { lock.releaseLock(); }
}

/** Impede duas buscas do mtgtop8 ao mesmo tempo, sem travar o resto do site. */
function buscaOcupada_() {
  var p = PropertiesService.getScriptProperties(), ini = Number(p.getProperty('SYNC_RODANDO') || 0);
  return ini && Date.now() - ini < 7 * 60000;
}
function marcaBusca_(on) {
  var p = PropertiesService.getScriptProperties();
  if (on) p.setProperty('SYNC_RODANDO', String(Date.now())); else p.deleteProperty('SYNC_RODANDO');
}

var ACOES = {
  /* ----- admin ----- */
  checkSenha: function (b) { admin_(b); },

  importDecks: function (b) {
    admin_(b);
    var sh = aba_('Decks');
    if (sh.getLastRow() > 1) throw new Error('A aba Decks já tem dados');
    var agora = new Date();
    var linhas = (b.decks || []).map(function (d, i) {
      var o = deckLimpo_(d);
      return [Utilities.getUuid().slice(0, 8), o.arquetipo, o.deck, o.cores, o.tier, o.tag, i + 1, agora, o.apelidos];
    });
    if (linhas.length) sh.getRange(2, 1, linhas.length, linhas[0].length).setValues(linhas);
    log_('Lista inicial importada: ' + linhas.length + ' decks.');
    marcaAtualizacao_();
    return { importados: linhas.length };
  },

  saveDeck: function (b) {
    admin_(b);
    var sh = aba_('Decks');
    var o = deckLimpo_(b.deck || {});
    var id = String((b.deck && b.deck.id) || '');
    var r = id ? linhaDoId_(sh, id) : -1;
    if (r > 0) {
      var antes = sh.getRange(r, 1, 1, ABAS.Decks.length).getValues()[0];
      var mud = [];
      if (antes[2] !== o.deck) mud.push('renomeado de ' + antes[2]);
      if (String(antes[4]) !== o.tier) mud.push((TIERS[antes[4]] || antes[4]) + ' → ' + TIERS[o.tier]);
      if (antes[1] !== o.arquetipo) mud.push('arquétipo ' + antes[1] + ' → ' + o.arquetipo);
      if (antes[5] !== o.tag) mud.push('estilo ' + antes[5] + ' → ' + o.tag);
      if (antes[3] !== o.cores) mud.push('cores ' + antes[3] + ' → ' + o.cores);
      sh.getRange(r, 2, 1, 5).setValues([[o.arquetipo, o.deck, o.cores, o.tier, o.tag]]);
      sh.getRange(r, 8, 1, 2).setValues([[new Date(), o.apelidos]]);
      if (mud.length) log_(o.deck + ': ' + mud.join('; ') + '.');
    } else {
      id = Utilities.getUuid().slice(0, 8);
      sh.appendRow([id, o.arquetipo, o.deck, o.cores, o.tier, o.tag, sh.getLastRow(), new Date(), o.apelidos]);
      log_('Novo deck: ' + o.deck + ' (' + o.arquetipo + ', ' + TIERS[o.tier] + ').');
    }
    marcaAtualizacao_();
    return { id: id };
  },

  /**
   * Aplica uma lista revisada (data/decks.js) na aba Decks:
   * atualiza os decks pelo nome, renomeia (b.renomear = {antigo: novo}) e cria os novos.
   * Decks que estão só na planilha ficam como estão (são informados em "fora").
   */
  atualizarDecks: function (b) {
    admin_(b);
    var sh = aba_('Decks'), vals = sh.getDataRange().getValues(), cab = vals[0];
    var iD = cab.indexOf('deck'), porNome = {};
    for (var r = 1; r < vals.length; r++) porNome[norm_(vals[r][iD])] = r + 1;
    var ren = b.renomear || {}, res = { atualizados: 0, novos: 0, iguais: 0, fora: [] }, vistos = {}, agora = new Date();
    var ordem = sh.getLastRow();
    (b.decks || []).forEach(function (d, i) {
      var o = deckLimpo_(d);
      var antigo = Object.keys(ren).filter(function (k) { return norm_(ren[k]) === norm_(o.deck); })[0];
      var r = porNome[norm_(o.deck)] || (antigo ? porNome[norm_(antigo)] : 0);
      if (r) {
        vistos[r] = 1;
        var a = sh.getRange(r, 1, 1, ABAS.Decks.length).getValues()[0], mud = [];
        if (a[2] !== o.deck) mud.push('renomeado de ' + a[2]);
        if (String(a[4]) !== o.tier) mud.push((TIERS[a[4]] || a[4]) + ' → ' + TIERS[o.tier]);
        if (a[1] !== o.arquetipo) mud.push('arquétipo ' + a[1] + ' → ' + o.arquetipo);
        if (a[5] !== o.tag) mud.push('estilo ' + a[5] + ' → ' + o.tag);
        if (a[3] !== o.cores) mud.push('cores ' + a[3] + ' → ' + o.cores);
        if (!mud.length) { res.iguais++; return; }
        sh.getRange(r, 2, 1, 5).setValues([[o.arquetipo, o.deck, o.cores, o.tier, o.tag]]);
        sh.getRange(r, 8).setValue(agora);
        log_(o.deck + ': ' + mud.join('; ') + '.');
        res.atualizados++;
      } else {
        sh.appendRow([Utilities.getUuid().slice(0, 8), o.arquetipo, o.deck, o.cores, o.tier, o.tag, ++ordem, agora, '']);
        log_('Novo deck: ' + o.deck + ' (' + o.arquetipo + ', ' + TIERS[o.tier] + ').');
        res.novos++;
      }
    });
    for (var k in porNome) if (!vistos[porNome[k]]) res.fora.push(String(vals[porNome[k] - 1][iD]));
    if (res.atualizados || res.novos) marcaAtualizacao_();
    return res;
  },

  deleteDeck: function (b) {
    admin_(b);
    var sh = aba_('Decks');
    var r = linhaDoId_(sh, b.id);
    if (r < 0) throw new Error('Deck não encontrado');
    var nome = sh.getRange(r, 3).getValue();
    sh.deleteRow(r);
    log_('Deck removido: ' + nome + '.');
    marcaAtualizacao_();
  },

  /* ----- sincronização mtgtop8 ----- */
  sync: function (b) {
    admin_(b);
    if (buscaOcupada_()) throw new Error('A busca no mtgtop8 já está rodando. Aguarde alguns minutos.');
    marcaBusca_(true);
    try { return b.reprocessar ? reprocessar_() : sincronizar_(); } finally { marcaBusca_(false); }
  },

  associar: function (b) {
    admin_(b);
    var nome = linha_(b.arquetipo_top8, 80);
    if (!nome) throw new Error('Informe o arquétipo do mtgtop8');
    var sh = aba_('Decks'), r = linhaDoId_(sh, b.deckId);
    if (r < 0) throw new Error('Deck não encontrado');
    var iAp = ABAS.Decks.indexOf('apelidos') + 1;
    var deckNome = sh.getRange(r, 3).getValue();
    // nome genérico (= arquétipo com vários decks, ex.: "Tron") não vira apelido fixo
    var generico = generico_(nome);
    if (!generico) {
      var aps = String(sh.getRange(r, iAp).getValue() || '').split(',').map(function (x) { return x.trim(); }).filter(String);
      if (aps.map(norm_).indexOf(norm_(nome)) < 0) aps.push(nome);
      sh.getRange(r, iAp).setValue(aps.join(', '));
    }
    var n = moverPendentes_(nome, String(b.deckId), deckNome, b.ids);
    log_('mtgtop8 "' + nome + '" → ' + deckNome + (generico ? ' (' + n + ' listas)' : ' (apelido criado, ' + n + ' listas)') + '.');
    return { movidas: n, apelido: !generico };
  },

  ignorar: function (b) {
    admin_(b);
    var nome = linha_(b.arquetipo_top8, 80);
    var props = PropertiesService.getScriptProperties();
    var ign = JSON.parse(props.getProperty('IGNORAR') || '[]');
    if (ign.indexOf(norm_(nome)) < 0) ign.push(norm_(nome));
    props.setProperty('IGNORAR', JSON.stringify(ign));
    return { removidas: moverPendentes_(nome, null, null) };
  },

  /* ----- listas ----- */
  addLista: function (b) {
    var u = usuarioDoToken_(b.token);
    var l = b.lista || {};
    var o = {
      id: Utilities.getUuid().slice(0, 10),
      deck_id: linha_(l.deck_id, 20),
      deck: seguro_(linha_(l.deck, 50)),
      jogador: seguro_(linha_(l.jogador, 40)),
      titulo: seguro_(linha_(l.titulo, 80)),
      lista: seguro_(txt_(l.lista, 8000)),
      link: linha_(l.link, 300),
      data: dataISO_(l.data),
      registrado_em: new Date(),
      chave: linha_(b.chave, 80),
      origem: 'site',
      usuario_id: u.id
    };
    if (!o.jogador) o.jogador = u.nick;
    if (!o.deck || !o.jogador) throw new Error('Informe o deck e o jogador');
    if (!o.lista && !o.link) throw new Error('Cole a lista ou um link');
    if (o.link && !/^https?:\/\//i.test(o.link)) throw new Error('O link precisa começar com http');
    aba_('Listas').appendRow(ABAS.Listas.map(function (c) { return o[c]; }));
    return { id: o.id };
  },

  deleteLista: function (b) { apagaComDono_('Listas', b); },

  /** admin: corrige o deck de uma lista (e confirma a classificação) */
  moverLista: function (b) {
    admin_(b);
    var shL = aba_('Listas'), r = linhaDoId_(shL, b.id);
    if (r < 0) throw new Error('Lista não encontrada');
    var shD = aba_('Decks'), rd = linhaDoId_(shD, b.deckId);
    if (rd < 0) throw new Error('Deck não encontrado');
    var nome = shD.getRange(rd, 3).getValue();
    shL.getRange(r, 2, 1, 2).setValues([[String(b.deckId), nome]]);
    var iOr = ABAS.Listas.indexOf('origem') + 1, or = String(shL.getRange(r, iOr).getValue() || '');
    if (/^mtgtop8/.test(or)) shL.getRange(r, iOr).setValue('mtgtop8');
    return { deck: nome };
  },

  /* ----- partidas ----- */
  add: function (b) {
    var u = usuarioDoToken_(b.token);
    var p = b.partida || {};
    var o = {
      id: linha_(p.id, 40) || Utilities.getUuid(),
      data: dataISO_(p.data),
      jogador: seguro_(u.nick), // a partida é sempre de quem está logado
      deck: seguro_(linha_(p.deck, 50)),
      oponente: seguro_(linha_(p.oponente, 50)),
      resultado: linha_(p.resultado, 1),
      placar: linha_(p.placar, 5),
      evento: seguro_(linha_(p.evento, 40)),
      registrado_em: new Date(),
      chave: linha_(b.chave, 80),
      usuario_id: u.id
    };
    if (!o.jogador || !o.deck || !o.oponente) throw new Error('Campos obrigatórios faltando');
    if (!{ W: 1, L: 1, D: 1 }[o.resultado]) throw new Error('Resultado inválido');
    aba_('Partidas').appendRow(ABAS.Partidas.map(function (c) { return o[c]; }));
    return { id: o.id };
  },

  'delete': function (b) { apagaComDono_('Partidas', b); },

  /* ----- listas sob demanda (só logado) ----- */
  listasDeck: function (b) {
    usuarioDoToken_(b.token);
    var id = String(b.id || ''), nome = norm_(b.nome);
    var l = ler_('Listas').filter(function (x) { return String(x.deck_id) === id || (nome && norm_(x.deck) === nome); });
    l.sort(function (a, c) { return String(c.data).localeCompare(String(a.data)); });
    return { listas: l.map(publico_) };
  },
  /** até 3 listas confirmadas mais recentes de cada deck (referência para sugerir arquétipo) */
  refsListas: function (b) {
    usuarioDoToken_(b.token);
    var por = {};
    ler_('Listas').filter(function (x) { return x.lista && !/^mtgtop8~/.test(String(x.origem || '')); })
      .sort(function (a, c) { return String(c.data).localeCompare(String(a.data)); })
      .forEach(function (x) { var k = String(x.deck_id); por[k] = por[k] || []; if (por[k].length < 3) por[k].push({ deck_id: k, deck: x.deck, lista: x.lista }); });
    var out = []; Object.keys(por).forEach(function (k) { out = out.concat(por[k]); });
    return { refs: out };
  },

  /* ----- leitura (só logado) ----- */
  carregar: function (b) { var u = usuarioDoToken_(b.token); var d = dadosDoSite_(); d.usuario = publicoUsuario_(u); return d; },
  torneios: function (b) { usuarioDoToken_(b.token); return { torneios: torneios_(b.cp) }; },
  torneio: function (b) {
    usuarioDoToken_(b.token);
    var t = torneio_(b.id), salvas = {};
    ler_('Listas').forEach(function (l) { if (l.link) salvas[l.link] = l.deck; });
    t.decks.forEach(function (d) { if (salvas[d.link]) d.salva = salvas[d.link]; });
    return { torneio: t };
  },

  /* ----- torneios (estilo Companion) ----- */
  torListar: function (b) { return torListar_(usuarioDoToken_(b.token)); },
  torVer: function (b) { return torVer_(usuarioDoToken_(b.token), b.id); },
  torCriar: function (b) { return torCriar_(usuarioDoToken_(b.token), b); },
  torInscrever: function (b) { return torInscrever_(usuarioDoToken_(b.token), b); },
  torSair: function (b) { return torSair_(usuarioDoToken_(b.token), b); },
  torAddJogador: function (b) { return torAddJogador_(usuarioDoToken_(b.token), b); },
  torRemover: function (b) { return torRemover_(usuarioDoToken_(b.token), b); },
  torIniciar: function (b) { return torIniciar_(usuarioDoToken_(b.token), b); },
  torReportar: function (b) { return torReportar_(usuarioDoToken_(b.token), b); },
  torProxima: function (b) { return torProxima_(usuarioDoToken_(b.token), b); },
  torCronometro: function (b) { return torCronometro_(usuarioDoToken_(b.token), b); },
  torParearManual: function (b) { return torParearManual_(usuarioDoToken_(b.token), b); },
  torEditar: function (b) { return torEditar_(usuarioDoToken_(b.token), b); },
  torEncerrar: function (b) { return torEncerrar_(usuarioDoToken_(b.token), b); },
  torApagar: function (b) { return torApagar_(usuarioDoToken_(b.token), b); },
  torLista: function (b) { return torLista_(usuarioDoToken_(b.token), b); },

  /* ----- ligas (várias etapas = torneios do site, ranking geral) ----- */
  ligaListar: function (b) { return ligaListar_(usuarioDoToken_(b.token)); },
  ligaVer: function (b) { return ligaVer_(usuarioDoToken_(b.token), b.id); },
  ligaCriar: function (b) { return ligaCriar_(usuarioDoToken_(b.token), b); },
  ligaEditar: function (b) { return ligaEditar_(usuarioDoToken_(b.token), b); },
  ligaVincular: function (b) { return ligaVincular_(usuarioDoToken_(b.token), b); },
  ligaCriarEtapa: function (b) { return ligaCriarEtapa_(usuarioDoToken_(b.token), b); },
  ligaApagar: function (b) { return ligaApagar_(usuarioDoToken_(b.token), b); },

  /* ----- contas ----- */
  cadastrar: function (b) {
    var nick = linha_(b.nick, 30), senha = String(b.senha || '');
    if (!/^[\wÀ-ÿ .\-]{3,30}$/.test(nick)) throw new Error('Nick: 3 a 30 letras, números, espaço, ponto, hífen ou _');
    if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres');
    var sh = aba_('Usuarios'), us = ler_('Usuarios');
    if (us.some(function (x) { return norm_(x.nick) === norm_(nick); })) throw new Error('Esse nick já tem conta — use Entrar');
    var sal = Utilities.getUuid(), papel = us.length ? 'jogador' : 'admin'; // a 1ª conta é a do dono
    var u = { id: Utilities.getUuid().slice(0, 12), nick: seguro_(nick), hash: hashSenha_(senha, sal), sal: sal, papel: papel, status: 'ativo', criado_em: new Date(), ultimo_login: new Date() };
    sh.appendRow(ABAS.Usuarios.map(function (c) { return u[c]; }));
    if (papel === 'admin') log_('Primeira conta criada (' + nick + ') — administradora.');
    return sessao_(u);
  },

  login: function (b) {
    var nick = linha_(b.nick, 30), senha = String(b.senha || '');
    var sh = aba_('Usuarios'), vals = sh.getDataRange().getValues();
    for (var r = 1; r < vals.length; r++) {
      var u = linhaUsuario_(vals[r]);
      if (norm_(u.nick) !== norm_(nick)) continue;
      if (u.hash !== hashSenha_(senha, u.sal)) break;
      if (u.status !== 'ativo') throw new Error('Esta conta está bloqueada. Fale com o administrador.');
      sh.getRange(r + 1, ABAS.Usuarios.indexOf('ultimo_login') + 1).setValue(new Date());
      return sessao_(u);
    }
    Utilities.sleep(600); // dificulta tentativa e erro
    throw new Error('Nick ou senha incorretos');
  },

  eu: function (b) { var u = usuarioDoToken_(b.token); return { usuario: publicoUsuario_(u) }; },

  trocarSenha: function (b) {
    var u = usuarioDoToken_(b.token);
    if (u.hash !== hashSenha_(String(b.atual || ''), u.sal)) throw new Error('Senha atual incorreta');
    if (String(b.nova || '').length < 6) throw new Error('A nova senha precisa ter pelo menos 6 caracteres');
    var sal = Utilities.getUuid();
    var sh = aba_('Usuarios'), r = linhaDoId_(sh, u.id);
    sh.getRange(r, 3, 1, 2).setValues([[hashSenha_(String(b.nova), sal), sal]]);
  },

  usuarios: function (b) {
    admin_(b);
    return { usuarios: ler_('Usuarios').map(function (u) { return publicoUsuario_(u, true); }) };
  },

  setUsuario: function (b) {
    var eu = admin_(b);
    var sh = aba_('Usuarios'), r = linhaDoId_(sh, b.id);
    if (r < 0) throw new Error('Usuário não encontrado');
    if (String(b.id) === String(eu.id) && (b.papel === 'jogador' || b.status === 'bloqueado')) throw new Error('Você não pode tirar o próprio acesso de admin');
    if (b.papel) { if (!{ admin: 1, jogador: 1 }[b.papel]) throw new Error('Papel inválido'); sh.getRange(r, ABAS.Usuarios.indexOf('papel') + 1).setValue(b.papel); }
    if (b.status) { if (!{ ativo: 1, bloqueado: 1 }[b.status]) throw new Error('Status inválido'); sh.getRange(r, ABAS.Usuarios.indexOf('status') + 1).setValue(b.status); }
    if (b.novaSenha) {
      if (String(b.novaSenha).length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres');
      var sal = Utilities.getUuid();
      sh.getRange(r, 3, 1, 2).setValues([[hashSenha_(String(b.novaSenha), sal), sal]]);
    }
  }
};

/* =====================================================================
 * CONTAS: senha com hash (HMAC-SHA256 repetido) e token assinado
 * O token vale 30 dias e é conferido a cada pedido (conta bloqueada
 * ou rebaixada perde o acesso na hora).
 * ===================================================================== */
function segredo_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('SEGREDO_TOKEN');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('SEGREDO_TOKEN', s); }
  return s;
}
function b64_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function hashSenha_(senha, sal) {
  var h = senha;
  for (var i = 0; i < 300; i++) h = b64_(Utilities.computeHmacSha256Signature(h, sal + segredoSenha_()));
  return h;
}
function segredoSenha_() { return 'pauper-decks'; } // fixo: trocar invalidaria todas as senhas
function linhaUsuario_(l) { var o = {}; ABAS.Usuarios.forEach(function (c, i) { o[c] = l[i]; }); o.id = String(o.id); o.nick = String(o.nick); return o; }
function publicoUsuario_(u, completo) {
  var o = { id: String(u.id), nick: String(u.nick), papel: u.papel };
  if (completo) { o.status = u.status; o.criado_em = dataISO_(u.criado_em); o.ultimo_login = u.ultimo_login ? Utilities.formatDate(new Date(u.ultimo_login), TZ, 'dd/MM/yyyy HH:mm') : ''; }
  return o;
}
function sessao_(u) {
  var corpo = b64_(Utilities.newBlob(JSON.stringify({ u: String(u.id), exp: Date.now() + 30 * 864e5 })).getBytes());
  var sig = b64_(Utilities.computeHmacSha256Signature(corpo, segredo_()));
  return { token: corpo + '.' + sig, usuario: publicoUsuario_(u) };
}
function usuarioDoToken_(token) {
  var partes = String(token || '').split('.');
  if (partes.length !== 2) throw new Error('Entre na sua conta para continuar');
  var sig = b64_(Utilities.computeHmacSha256Signature(partes[0], segredo_()));
  if (sig !== partes[1]) throw new Error('Sessão inválida — entre de novo');
  var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0] + '==='.slice((partes[0].length + 3) % 4))).getDataAsString());
  if (dados.exp < Date.now()) throw new Error('Sua sessão expirou — entre de novo');
  var sh = aba_('Usuarios'), r = linhaDoId_(sh, dados.u);
  if (r < 0) throw new Error('Conta não encontrada');
  var u = linhaUsuario_(sh.getRange(r, 1, 1, ABAS.Usuarios.length).getValues()[0]);
  if (u.status !== 'ativo') throw new Error('Esta conta está bloqueada');
  return u;
}

/** Apaga se for de quem pediu (conta), se for admin, ou pela chave antiga do aparelho. */
function apagaComDono_(nome, b) {
  var sh = aba_(nome);
  var r = linhaDoId_(sh, b.id);
  if (r < 0) throw new Error('Registro não encontrado');
  var ok = false;
  if (b.token) {
    var u = usuarioDoToken_(b.token);
    var iU = ABAS[nome].indexOf('usuario_id') + 1;
    ok = u.papel === 'admin' || String(sh.getRange(r, iU).getValue()) === String(u.id);
  }
  if (!ok && b.chave) {
    var iChave = ABAS[nome].indexOf('chave') + 1;
    ok = String(sh.getRange(r, iChave).getValue()) === String(b.chave);
  }
  if (!ok && b.senha) { admin_(b); ok = true; }
  if (!ok) throw new Error('Você só pode apagar o que você mesmo enviou');
  sh.deleteRow(r);
}

/* =====================================================================
 * RESULTADOS DO MTGTOP8 (mtgtop8.com/format?f=PAU)
 * O site não pode ler o mtgtop8 direto do navegador; o script busca
 * e devolve só o necessário. Respostas ficam em cache por algumas horas.
 * ===================================================================== */
var TOP8 = 'https://mtgtop8.com/';

function semTags_(h) {
  return String(h || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#039;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}
function dataTop8_(d) { // 06/12/26 -> 2026-12-06
  var m = String(d || '').match(/(\d{2})\/(\d{2})\/(\d{2})/);
  return m ? '20' + m[3] + '-' + m[2] + '-' + m[1] : '';
}
function baixar_(url) {
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (pauper-decks site)' } });
  if (r.getResponseCode() !== 200) throw new Error('mtgtop8 respondeu ' + r.getResponseCode());
  return textoDe_(r);
}

function textoDe_(resp) {
  var ct = String((resp.getHeaders() || {})['Content-Type'] || '');
  var cs = (ct.match(/charset=([\w-]+)/i) || [])[1];
  if (!cs) { var head = resp.getContentText('ISO-8859-1').slice(0, 2000); cs = (head.match(/charset=["']?([\w-]+)/i) || [])[1] || 'UTF-8'; }
  return resp.getContentText(cs);
}

/** Lista eventos de Pauper (página cp do mtgtop8). meta 145 = "Last 2 Months". */
var META_PERIODO = 145;                                   // aba Resultados: "Last 2 Months"
var META_ANO = { 2027: 0, 2026: 342, 2025: 311, 2024: 282 }; // "All 20xx Decks" no mtgtop8
function torneios_(cp, meta) {
  cp = Math.max(1, Math.min(200, parseInt(cp, 10) || 1));
  meta = Number(meta) || META_PERIODO;
  var cache = CacheService.getScriptCache(), ck = 'top8idx_' + meta + '_' + cp;
  var c = cache.get(ck);
  if (c) return JSON.parse(c);
  var html = baixar_(TOP8 + 'format?f=PAU&meta=' + meta + '&cp=' + cp);
  var linhas = html.split(/<tr/i), vistos = {}, out = [];
  linhas.forEach(function (tr) {
    var re = /<a[^>]*href=["']?[^"'>]*event\?e=(\d+)&(?:amp;)?f=PAU[^>]*>([\s\S]*?)<\/a>/gi, m, id = null, textos = [];
    while ((m = re.exec(tr))) { id = id || m[1]; var t = semTags_(m[2]); if (t) textos.push(t); }
    if (!id || vistos[id]) return;
    var data = dataTop8_(semTags_(tr).match(/\d{2}\/\d{2}\/\d{2}/) ? semTags_(tr).match(/\d{2}\/\d{2}\/\d{2}/)[0] : '');
    if (!data) return;
    vistos[id] = 1;
    var low = tr.toLowerCase();
    out.push({
      id: id,
      nome: textos[0] || 'Evento',
      local: (textos[1] || '').replace(/^@\s*/, ''),
      data: data,
      tipo: /mtgo/.test(low) ? 'online' : /paper/.test(low) ? 'paper' : '',
      estrelas: (tr.match(/star/gi) || []).length
    });
  });
  out.sort(function (a, b) { return b.data.localeCompare(a.data) || Number(b.id) - Number(a.id); });
  if (out.length) cache.put(ck, JSON.stringify(out), 1800);
  return out;
}

/** Lê um evento: colocação, jogador, arquétipo (nome do mtgtop8) e listas. */
function torneio_(id) {
  id = String(id || '').replace(/\D/g, '');
  if (!id) throw new Error('Evento inválido');
  var cache = CacheService.getScriptCache(), ck = 'top8ev_' + id;
  var c = cache.get(ck);
  if (c) return JSON.parse(c);

  var html = baixar_(TOP8 + 'event?e=' + id + '&f=PAU');
  var info = semTags_(html).match(/(\d+)\s+players?\s*-\s*(\d{2}\/\d{2}\/\d{2})/i);
  var tit = html.match(/class=["']?event_title["']?[^>]*>([\s\S]*?)<\/div>/i);
  var titulo = tit ? semTags_(tit[1]) : semTags_((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]).replace(/\s*@\s*mtgtop8\.com.*$/i, '');

  // cada link de deck: ...?e=ID&d=DECK&f=PAU  >Nome do arquétipo<
  var re = /<a[^>]*href=["']?[^"'>]*\?e=\d+&(?:amp;)?d=(\d+)&(?:amp;)?f=PAU[^>]*>([\s\S]*?)<\/a>/gi, m, achados = [];
  while ((m = re.exec(html))) achados.push({ d: m[1], nome: semTags_(m[2]), ini: m.index, fim: re.lastIndex });
  var decks = [], vistos = {};
  achados.forEach(function (a, i) {
    if (vistos[a.d] || !a.nome) return;
    var antes = html.slice(i ? achados[i - 1].fim : Math.max(0, a.ini - 800), a.ini);
    var depois = html.slice(a.fim, i + 1 < achados.length ? achados[i + 1].ini : a.fim + 1500);
    var jog = depois.match(/<a[^>]*player=[^>]*>([\s\S]*?)<\/a>/i);
    var nomeJog = jog ? semTags_(jog[1]) : semTags_(depois.slice(0, 300)).split(/\s{2,}|\|/)[0].slice(0, 40);
    var ranks = antes.match(/>\s*(\d{1,3}(?:-\d{1,3})?)\s*</g);
    var pos = ranks ? ranks[ranks.length - 1].replace(/[<>\s]/g, '') : '';
    if (!pos) { var dep = depois.match(/>\s*(\d{1,3}(?:-\d{1,3})?)\s*</); if (dep) pos = dep[1]; }
    if (!pos) pos = String(decks.length + 1); // ordem em que aparecem na página
    vistos[a.d] = 1;
    decks.push({ d: a.d, nomeDeck: a.nome, jogador: nomeJog || '?', pos: pos });
  });
  if (!decks.length) throw new Error('Não encontrei as listas neste evento (o mtgtop8 pode ter mudado)');

  // baixa as listas no formato MTGO, todas de uma vez
  function arq(d) { return ('Pauper_' + d.nomeDeck + '_by_' + d.jogador).replace(/[^A-Za-z0-9_]+/g, '_'); }
  function req(tipo, d) { return { url: TOP8 + tipo + '?d=' + d.d + '&f=' + encodeURIComponent(arq(d)), muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0 (pauper-decks site)' } }; }
  var resps = UrlFetchApp.fetchAll(decks.map(function (d) { return req('mtgo', d); }));
  var falt = [];
  decks.forEach(function (d, i) {
    var txt = resps[i].getResponseCode() === 200 ? textoDe_(resps[i]) : '';
    var l = lerLista_(txt);
    d.main = l.main; d.side = l.side;
    d.link = TOP8 + 'event?e=' + id + '&d=' + d.d + '&f=PAU';
    if (!d.main.length) falt.push(d);
  });
  // plano B: formato .dec ("4 [SET] Carta" / "SB: ...")
  if (falt.length) {
    var r2 = UrlFetchApp.fetchAll(falt.map(function (d) { return req('dec', d); }));
    falt.forEach(function (d, i) {
      var l = lerLista_(r2[i].getResponseCode() === 200 ? textoDe_(r2[i]) : '');
      d.main = l.main; d.side = l.side;
    });
  }

  var out = {
    id: id,
    url: TOP8 + 'event?e=' + id + '&f=PAU',
    nome: titulo || 'Evento',
    data: info ? dataTop8_(info[2]) : '',
    jogadores: info ? Number(info[1]) : null,
    decks: decks
  };
  var txt = JSON.stringify(out);
  if (txt.length < 95000) cache.put(ck, txt, 21600);
  return out;
}

/** Texto MTGO ("4 Carta", linha em branco ou "Sideboard", sideboard) -> {main, side} */
function lerLista_(txt) {
  var main = [], side = [], alvo = main, n = 0;
  String(txt || '').split(/\r?\n/).forEach(function (l) {
    l = l.trim();
    if (!l) { if (alvo === main && n >= 40) alvo = side; return; }
    if (/^\/\//.test(l)) return;
    if (/^sideboard:?$/i.test(l)) { alvo = side; return; }
    var s = l.match(/^SB:\s*(.*)$/i), dest = alvo;
    if (s) { dest = side; l = s[1]; }
    var m = l.match(/^(\d+)\s+(?:\[[^\]]*\]\s*)?(.+)$/);
    if (!m) return;
    dest.push([Number(m[1]), m[2].trim()]);
    if (dest === main) n += Number(m[1]);
  });
  return { main: main, side: side };
}

/** Rode uma vez pelo editor para testar a leitura do mtgtop8 (veja o log). */
function testarMtgtop8() {
  var lista = torneios_(1);
  Logger.log(lista.length + ' eventos. Primeiros: ' + JSON.stringify(lista.slice(0, 3)));
  if (lista.length) {
    var ev = torneio_(lista[0].id);
    Logger.log(ev.nome + ' — ' + ev.jogadores + ' jogadores, ' + ev.decks.length + ' listas. 1º: ' + JSON.stringify(ev.decks[0]).slice(0, 400));
  }
}


/* =====================================================================
 * SINCRONIZAÇÃO AUTOMÁTICA: mtgtop8 -> aba Listas
 * Classifica cada lista pelo arquétipo informado no mtgtop8:
 *   1) nome igual ao de um deck, ou a um dos seus "apelidos"
 *   2) mesmo nome "normalizado" (ex.: Mono-Blue Terror = Blue Terror)
 *   3) nome igual a um arquétipo da classificação (ex.: "Affinity"):
 *      se o arquétipo tem 1 deck, vai para ele; se tem vários, compara a
 *      lista com as listas já salvas de cada deck
 *   4) senão, vai para a aba Pendentes (associe pelo site uma vez)
 * ===================================================================== */
var SYNC = {
  dias: 365,         // busca eventos dos últimos N dias
  maxPaginas: 150,   // limite de páginas por ano no mtgtop8 (20 eventos cada)
  tempoMax: 270,     // segundos por execução (o Google corta em 360)
  topAte: 9999,      // quantas listas salvar por evento (9999 = todas; 8 = só o Top 8)
  // CONFIRMAÇÃO: % mínimo de cartas do main iguais a uma lista já salva do deck
  // para classificar pela comparação (ex.: 0.80 = 48 de 60 cartas iguais)
  confirmacao: 0.80,
  // true = toda lista entra em algum deck: abaixo do % de confirmação vai para o
  // deck mais parecido, marcada como estimativa (origem "mtgtop8~62" = 62%)
  classificarTudo: true
};

function norm_(s) {
  return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}
var CORES_PAL = { blue: 'u', azul: 'u', red: 'r', black: 'b', white: 'w', green: 'g' };
function chaveNome_(s) {
  return norm_(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(function (t) { return t && t !== 'mono' && t !== 'the'; })
    .map(function (t) { return CORES_PAL[t] || t; }).sort().join(' ');
}
// posição desconhecida conta como dentro do Top 8 (o mtgtop8 já lista os melhores primeiro)
function posNum_(p) { var m = String(p || '').match(/\d+/); return m ? Number(m[0]) : 0; }

function lerTexto_(txt) { // "4 Carta" ... "Sideboard" ... -> vetor do main
  var v = {}, side = false;
  String(txt || '').split(/\r?\n/).forEach(function (l) {
    l = l.trim();
    if (/^sideboard:?$/i.test(l)) { side = true; return; }
    if (side) return;
    var m = l.match(/^(\d+)\s+(.+)$/);
    if (m) v[m[2].toLowerCase()] = (v[m[2].toLowerCase()] || 0) + Number(m[1]);
  });
  return v;
}
/** % de cartas do main em comum: soma de min(qtd) ÷ maior total (60 de 60 = 1) */
function coincidencia_(a, b) {
  var comum = 0, ta = 0, tb = 0, k;
  for (k in a) { ta += a[k]; if (b[k]) comum += Math.min(a[k], b[k]); }
  for (k in b) tb += b[k];
  var t = Math.max(ta, tb);
  return t ? comum / t : 0;
}
function textoLista_(main, side) {
  var t = main.map(function (c) { return c[0] + ' ' + c[1]; }).join('\n');
  if (side && side.length) t += '\n\nSideboard\n' + side.map(function (c) { return c[0] + ' ' + c[1]; }).join('\n');
  return t;
}

function mapaClassificacao_() {
  var decks = ler_('Decks');
  var porNome = {}, porChave = {}, porArq = {};
  decks.forEach(function (d) {
    var nomes = [d.deck].concat(String(d.apelidos || '').split(','));
    nomes.forEach(function (n) { if (norm_(n)) { porNome[norm_(n)] = d; porChave[chaveNome_(n)] = porChave[chaveNome_(n)] || d; } });
    var a = norm_(d.arquetipo); (porArq[a] = porArq[a] || []).push(d);
  });
  var refs = {};
  // listas de referência do mtgdecks (data/decklists.js no GitHub)
  var base = referenciasGithub_();
  decks.forEach(function (d) {
    var r = base[norm_(d.deck)];
    if (r) { var v = {}; r.forEach(function (c) { v[c[1].toLowerCase()] = (v[c[1].toLowerCase()] || 0) + c[0]; }); (refs[String(d.id)] = refs[String(d.id)] || []).push(v); }
  });
  ler_('Listas').forEach(function (l) {
    if (!l.lista) return;
    var id = String(l.deck_id);
    (refs[id] = refs[id] || []).push(lerTexto_(l.lista));
  });
  return { porNome: porNome, porChave: porChave, porArq: porArq, refs: refs, todos: decks };
}

/** -> { deck, conf: true/false, pct } ou null */
function classificar_(nomeTop8, main, mapa) {
  var n = norm_(nomeTop8);
  if (mapa.porNome[n]) return { deck: mapa.porNome[n], conf: true, pct: 100 };
  if (mapa.porChave[chaveNome_(nomeTop8)]) return { deck: mapa.porChave[chaveNome_(nomeTop8)], conf: true, pct: 100 };
  var grupo = mapa.porArq[n];
  if (grupo && grupo.length === 1) return { deck: grupo[0], conf: true, pct: 100 };
  var v = {}; main.forEach(function (c) { v[c[1].toLowerCase()] = (v[c[1].toLowerCase()] || 0) + c[0]; });
  function melhor(cands) {
    var best = null, bestS = 0;
    cands.forEach(function (d) {
      (mapa.refs[String(d.id)] || []).forEach(function (ref) {
        var s = coincidencia_(v, ref);
        if (s > bestS) { bestS = s; best = d; }
      });
    });
    return { deck: best, s: bestS };
  }
  // nome genérico: primeiro dentro do arquétipo; depois em todos
  var m = grupo ? melhor(grupo) : { deck: null, s: 0 };
  if (!m.deck || m.s < SYNC.confirmacao) { var m2 = melhor(mapa.todos); if (m2.s > m.s) m = m2; }
  if (m.deck && m.s >= SYNC.confirmacao) return { deck: m.deck, conf: true, pct: Math.round(m.s * 100) };
  if (!SYNC.classificarTudo) return null;
  // estimativa: deck mais parecido; sem listas de referência, pelo nome
  if (grupo && (!m.deck || m.s < 0.3)) { var g = melhor(grupo); return { deck: g.deck || grupo[0], conf: false, pct: Math.round(g.s * 100) }; }
  if (m.deck) return { deck: m.deck, conf: false, pct: Math.round(m.s * 100) };
  var tk = chaveNome_(nomeTop8).split(' '), bestD = null, bestJ = 0;
  mapa.todos.forEach(function (d) {
    var td = chaveNome_(d.deck).split(' '), c = tk.filter(function (t) { return td.indexOf(t) > -1; }).length;
    var j = c / (tk.length + td.length - c || 1);
    if (j > bestJ) { bestJ = j; bestD = d; }
  });
  return bestD ? { deck: bestD, conf: false, pct: 0 } : null;
}
function origem_(cl) { return cl.conf ? 'mtgtop8' : 'mtgtop8~' + cl.pct; }

function sincronizar_() {
  if (aba_('Decks').getLastRow() < 2) comTrava_(importarDoGithub_);
  var props = PropertiesService.getScriptProperties();
  var ignorar = JSON.parse(props.getProperty('IGNORAR') || '[]');
  var feitos = {};
  ler_('Eventos').forEach(function (e) { feitos[String(e.id)] = 1; });
  var links = {};
  ler_('Listas').forEach(function (l) { if (l.link) links[l.link] = 1; });
  ler_('Pendentes').forEach(function (l) { if (l.link) links[l.link] = 1; });

  var inicio = Date.now();
  var limite = Utilities.formatDate(new Date(Date.now() - SYNC.dias * 864e5), TZ, 'yyyy-MM-dd');
  var mapa = mapaClassificacao_();
  var shL = aba_('Listas'), shP = aba_('Pendentes'), shE = aba_('Eventos');
  var reclass = SYNC.classificarTudo ? comTrava_(function () { return reclassificarPendentes_(mapa, ignorar); }) : 0;
  var tot = { encontrados: 0, eventos: 0, salvas: reclass, pendentes: 0, falhas: 0, restantes: 0, semLista: 0, erro: '' };

  // anos que cobrem o período (ex.: 365 dias a partir de dez/2026 = 2026 e 2025)
  var anos = [];
  for (var a = Number(Utilities.formatDate(new Date(), TZ, 'yyyy')); a >= Number(limite.slice(0, 4)); a--) if (META_ANO[a]) anos.push(META_ANO[a]);
  if (!anos.length) anos.push(META_PERIODO);
  var vistos = {}, erroIndice = '', semTempo = false, idx = 0;
  anos.forEach(function (meta) {
    for (var cp = 1; cp <= SYNC.maxPaginas; cp++) {
      if (semTempo) break; // acabou o tempo desta execução: o resto fica para a próxima
      var pag;
      try { pag = torneios_(cp, meta); } catch (e) { erroIndice = String(e.message || e); break; }
      if (!pag.length) break;
      var novosNaPag = 0;
      pag.forEach(function (ev) {
        if (vistos[ev.id]) return;
        vistos[ev.id] = 1; novosNaPag++;
        if (ev.data < limite) return;
        tot.encontrados++;
        if (feitos[String(ev.id)]) return;
        if (semTempo || (Date.now() - inicio) / 1000 > SYNC.tempoMax) { semTempo = true; tot.restantes++; return; }
        processa(ev, idx++);
      });
      if (!novosNaPag) break;                       // página repetida = acabou
      if (pag[pag.length - 1].data < limite) break; // já passou dos N dias
    }
  });
  if (!tot.encontrados && erroIndice) throw new Error('Não consegui ler a lista de eventos do mtgtop8: ' + erroIndice);

  function processa(ev, i) {
    if (i) Utilities.sleep(700); // gentil com o mtgtop8
    var t;
    try { t = torneio_(ev.id); } catch (err) { tot.falhas++; tot.erro = ev.nome + ': ' + String(err.message || err); return; } // tenta de novo na próxima execução
    var salvas = 0, pend = 0, sl = 0, rep = 0;
    var linhasL = [], linhasP = [];
    // o mtgtop8 lista do 1º para baixo: vale a ordem da página (o nº da colocação só vai no título)
    t.decks.forEach(function (dk, ix) {
      if (ix >= SYNC.topAte) return;
      if (!dk.main.length) { tot.semLista++; sl++; return; }
      if (links[dk.link]) { rep++; return; }
      links[dk.link] = 1;
      var titulo = seguro_(linha_(t.nome, 70) + (dk.pos ? ' — ' + dk.pos + 'º' : ''));
      var texto = seguro_(textoLista_(dk.main, dk.side));
      var jog = seguro_(linha_(dk.jogador, 40));
      var cl = classificar_(dk.nomeDeck, dk.main, mapa);
      if (cl && ignorar.indexOf(norm_(dk.nomeDeck)) < 0) {
        var deck = cl.deck;
        linhasL.push([Utilities.getUuid().slice(0, 10), deck.id, deck.deck, jog, titulo, texto, dk.link, t.data || ev.data, new Date(), '', origem_(cl)]);
        salvas++;
        // só listas confirmadas viram referência para as próximas
        if (cl.conf) (mapa.refs[String(deck.id)] = mapa.refs[String(deck.id)] || []).push(lerTexto_(texto));
      } else if (ignorar.indexOf(norm_(dk.nomeDeck)) < 0) {
        linhasP.push([Utilities.getUuid().slice(0, 10), seguro_(linha_(dk.nomeDeck, 80)), jog, titulo, texto, dk.link, t.data || ev.data]);
        pend++;
      }
    });
    comTrava_(function () {
      if (linhasL.length) shL.getRange(shL.getLastRow() + 1, 1, linhasL.length, linhasL[0].length).setValues(linhasL);
      if (linhasP.length) shP.getRange(shP.getLastRow() + 1, 1, linhasP.length, linhasP[0].length).setValues(linhasP);
      // obs: diagnóstico do evento (colocações lidas, listas vazias, já existentes)
      var obs = 'pos: ' + t.decks.slice(0, SYNC.topAte).map(function (d) { return d.pos || '?'; }).join(',') +
        (sl ? ' | sem lista: ' + sl : '') + (rep ? ' | já salvas: ' + rep : '');
      shE.appendRow([ev.id, seguro_(linha_(t.nome, 100)), t.data || ev.data, t.decks.length, salvas, pend, new Date(), obs]);
    });
    tot.eventos++; tot.salvas += salvas; tot.pendentes += pend;
  }
  var resumo = Utilities.formatDate(new Date(), TZ, 'dd/MM HH:mm') + ' — ' + tot.encontrados + ' eventos nos últimos ' + SYNC.dias + ' dias, ' +
    tot.eventos + ' processados agora, ' + tot.salvas + ' listas salvas, ' + tot.pendentes + ' pendentes' +
    (semTempo ? ', o restante fica para a próxima execução' : '') + (tot.semLista ? ', ' + tot.semLista + ' sem lista para baixar' : '') + (tot.falhas ? ', ' + tot.falhas + ' com erro (' + tot.erro + ')' : '');
  props.setProperty('ULTIMA_SYNC', resumo);
  tot.resumo = resumo;
  if (tot.salvas) log_('mtgtop8: ' + tot.salvas + ' listas salvas automaticamente (' + tot.eventos + ' eventos).');
  return tot;
}

/** Tenta classificar o que ficou em Pendentes (usado com classificarTudo). */
function reclassificarPendentes_(mapa, ignorar) {
  var sh = aba_('Pendentes'), vals = sh.getDataRange().getValues(), mover = [], apagar = [];
  for (var r = vals.length - 1; r >= 1; r--) {
    if (ignorar.indexOf(norm_(vals[r][1])) > -1) continue;
    var main = [], side = false;
    String(vals[r][4]).split(/\r?\n/).forEach(function (l) {
      if (/^sideboard/i.test(l.trim())) side = true;
      var m = !side && l.trim().match(/^(\d+)\s+(.+)$/); if (m) main.push([Number(m[1]), m[2]]);
    });
    var cl = classificar_(vals[r][1], main, mapa);
    if (!cl) continue;
    mover.push([Utilities.getUuid().slice(0, 10), cl.deck.id, cl.deck.deck, vals[r][2], vals[r][3], vals[r][4], vals[r][5], dataISO_(vals[r][6]), new Date(), '', origem_(cl)]);
    apagar.push(r + 1);
  }
  if (mover.length) { var shL = aba_('Listas'); shL.getRange(shL.getLastRow() + 1, 1, mover.length, mover[0].length).setValues(mover); }
  apagar.forEach(function (row) { sh.deleteRow(row); });
  return mover.length;
}

/** Main de cada lista de referência (mtgdecks), por nome do deck. Cache de 6 h. */
var GITHUB_REFS = 'https://raw.githubusercontent.com/Worus016/pauper-decks/main/data/decklists.js';
function referenciasGithub_() {
  var cache = CacheService.getScriptCache(), c = cache.get('refs_mtgdecks');
  if (c) return JSON.parse(c);
  var out = {};
  try {
    var r = UrlFetchApp.fetch(GITHUB_REFS, { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      var win = {};
      new Function('window', r.getContentText())(win);
      Object.keys(win.DECKLISTS || {}).forEach(function (k) { out[norm_(k)] = win.DECKLISTS[k].main; });
      var txt = JSON.stringify(out);
      if (txt.length < 95000) cache.put('refs_mtgdecks', txt, 21600);
    }
  } catch (e) { /* sem referências: segue só com as listas salvas */ }
  return out;
}

/** Aba Decks vazia: copia a lista atual do site (data/decks.js no GitHub). */
var GITHUB_DECKS = 'https://raw.githubusercontent.com/Worus016/pauper-decks/main/data/decks.js';
function importarDoGithub_() {
  var r = UrlFetchApp.fetch(GITHUB_DECKS, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Não consegui ler data/decks.js do GitHub (' + r.getResponseCode() + '). Importe pelo site: Editar → Importar decks');
  var win = {};
  new Function('window', r.getContentText())(win);
  var decks = [];
  win.PAUPER.arquetipos.forEach(function (a) {
    a.decks.forEach(function (d) { decks.push({ arquetipo: a.nome, deck: d.nome, cores: d.cores, tier: d.tier, tag: d.tag }); });
  });
  var sh = aba_('Decks'), agora = new Date();
  var linhas = decks.map(function (d, i) {
    var o = deckLimpo_(d);
    return [Utilities.getUuid().slice(0, 8), o.arquetipo, o.deck, o.cores, o.tier, o.tag, i + 1, agora, ''];
  });
  sh.getRange(2, 1, linhas.length, linhas[0].length).setValues(linhas);
  log_('Lista inicial importada do GitHub: ' + linhas.length + ' decks.');
  marcaAtualizacao_();
  Logger.log('Aba Decks estava vazia: ' + linhas.length + ' decks importados do GitHub.');
}

/** Move as pendentes de um arquétipo do mtgtop8 para um deck (ou apaga, se deckId vazio). */
function moverPendentes_(nomeTop8, deckId, deckNome, ids) {
  var sh = aba_('Pendentes'), vals = sh.getDataRange().getValues(), alvo = norm_(nomeTop8);
  var soIds = ids && ids.length ? ids.map(String) : null;
  var mover = [], apagar = [];
  for (var r = vals.length - 1; r >= 1; r--) {
    if (norm_(vals[r][1]) !== alvo) continue;
    if (soIds && soIds.indexOf(String(vals[r][0])) < 0) continue;
    if (deckId) mover.push([Utilities.getUuid().slice(0, 10), deckId, deckNome, vals[r][2], vals[r][3], vals[r][4], vals[r][5], dataISO_(vals[r][6]), new Date(), '', 'mtgtop8']);
    apagar.push(r + 1);
  }
  if (mover.length) { var shL = aba_('Listas'); shL.getRange(shL.getLastRow() + 1, 1, mover.length, mover[0].length).setValues(mover); }
  apagar.forEach(function (row) { sh.deleteRow(row); }); // de baixo para cima
  return apagar.length;
}

/** true se o nome do mtgtop8 é o nome de um arquétipo com 2+ decks (ex.: "Tron") */
function generico_(nome) {
  var n = norm_(nome), c = 0;
  ler_('Decks').forEach(function (d) { if (norm_(d.arquetipo) === n) c++; });
  return c > 1;
}

function resumoPendentes_() {
  var m = {};
  ler_('Pendentes').forEach(function (p) {
    var k = norm_(p.arquetipo_top8);
    if (!m[k]) m[k] = { nome: p.arquetipo_top8, qtd: 0, generico: generico_(p.arquetipo_top8), listas: [] };
    m[k].qtd++;
    if (m[k].listas.length < 30) m[k].listas.push({ id: p.id, jogador: p.jogador, titulo: p.titulo, link: p.link, data: p.data, lista: p.lista });
  });
  return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.qtd - a.qtd; });
}

/** Rode pelo editor se algo não estiver funcionando: mostra no log o que o mtgtop8 devolve. */
function diagnosticar() {
  var html = baixar_(TOP8 + 'format?f=PAU&meta=' + META_PERIODO + '&cp=1');
  Logger.log('Página de eventos: ' + html.length + ' caracteres; links de evento: ' + (html.match(/event\?e=\d+/g) || []).length);
  var lista = torneios_(1);
  Logger.log('Eventos lidos na página 1: ' + lista.length + ' — ' + JSON.stringify(lista.slice(0, 3)));
  if (!lista.length) { Logger.log('Trecho do HTML: ' + html.slice(html.indexOf('event?e='), html.indexOf('event?e=') + 600)); return; }
  var ev = torneio_(lista[0].id);
  Logger.log('Evento ' + ev.nome + ': ' + ev.decks.length + ' listas.');
  ev.decks.slice(0, 8).forEach(function (d, i) { Logger.log('  #' + (i + 1) + ' pos="' + d.pos + '" ' + d.nomeDeck + ' (' + d.jogador + ') — main ' + d.main.reduce(function (a, c) { return a + c[0]; }, 0) + ' cartas, side ' + d.side.reduce(function (a, c) { return a + c[0]; }, 0)); });
  var cl = classificar_(ev.decks[0].nomeDeck, ev.decks[0].main, mapaClassificacao_());
  Logger.log('Classificação do 1º (' + ev.decks[0].nomeDeck + '): ' + (cl ? cl.deck.deck + (cl.conf ? ' (confirmada)' : ' (estimativa ' + cl.pct + '%)') : 'nenhuma'));
}

/** Esquece os eventos já lidos e lê de novo os últimos N dias (não duplica listas). */
function reprocessar_() {
  var sh = aba_('Eventos');
  comTrava_(function () { if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1); });
  CacheService.getScriptCache().removeAll([]); // (cache expira sozinho)
  return sincronizar_();
}
/** Rode pelo editor para reler os últimos 30 dias com as regras atuais. */
function reprocessar() {
  if (buscaOcupada_()) { Logger.log('A busca já está rodando.'); return; }
  marcaBusca_(true);
  try { Logger.log(JSON.stringify(reprocessar_())); } finally { marcaBusca_(false); }
}

/** Executada pelo gatilho de tempo. */
function sincronizar() {
  if (buscaOcupada_()) { Logger.log('A busca já está rodando.'); return; }
  marcaBusca_(true);
  try { Logger.log(JSON.stringify(sincronizar_())); } finally { marcaBusca_(false); }
}

/** Rode UMA vez pelo editor: cria o gatilho que sincroniza a cada 3 horas. */
function instalarSincronizacao() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sincronizar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sincronizar').timeBased().everyHours(3).create();
  Logger.log('Gatilho criado: sincronizar a cada 3 horas. Rodando a primeira vez agora…');
  sincronizar();
}


/* =====================================================================
 * TORNEIOS (estilo Companion)
 *   status: inscricoes -> andamento (suíço) -> top (eliminatória) -> encerrado
 *   Pontos: vitória 3, empate 1. Bye = vitória 2-0.
 *   Desempates (MTR): OMW%, GW%, OGW% (mínimo 33%).
 *   Ao encerrar, as partidas entram na aba Partidas.
 * ===================================================================== */
var TOR_FASES = { suico: 'Suíço', quartas: 'Quartas de final', semi: 'Semifinal', final: 'Final' };

function torInsere_(nome, objs) {
  if (!objs.length) return;
  var sh = aba_(nome);
  var rows = objs.map(function (o) { return ABAS[nome].map(function (c) { return o[c] === undefined || o[c] === null ? '' : o[c]; }); });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}
function torAtualiza_(nome, id, campos) {
  var sh = aba_(nome), r = linhaDoId_(sh, id);
  if (r < 0) throw new Error('Registro não encontrado');
  var cab = ABAS[nome], linha = sh.getRange(r, 1, 1, cab.length).getValues()[0];
  for (var k in campos) { var c = cab.indexOf(k); if (c > -1) linha[c] = campos[k]; }
  sh.getRange(r, 1, 1, cab.length).setValues([linha]);
}
function torApagaLinhas_(nome, filtro) {
  var sh = aba_(nome), vals = sh.getDataRange().getValues(), cab = vals[0];
  for (var r = vals.length - 1; r >= 1; r--) {
    var o = {}; cab.forEach(function (c, i) { o[c] = vals[r][i]; });
    if (filtro(o)) sh.deleteRow(r + 1);
  }
}
function num_(v) { return Number(v) || 0; }

function torCarrega_(id) {
  var t = ler_('TorEventos').filter(function (x) { return x.id === String(id); })[0];
  if (!t) throw new Error('Torneio não encontrado');
  ['rodadas', 'top', 'tempo', 'rodada'].forEach(function (k) { t[k] = num_(t[k]); });
  t.inicio_rodada = num_(t.inicio_rodada);
  var ins = ler_('TorInscritos').filter(function (x) { return String(x.torneio_id) === t.id; });
  ins.forEach(function (i) { i.drop = i.drop === '' ? 0 : num_(i.drop); i.usuario_id = String(i.usuario_id || ''); });
  var mesas = ler_('TorMesas').filter(function (x) { return String(x.torneio_id) === t.id; });
  mesas.forEach(function (m) { ['rodada', 'mesa', 'v1', 'v2', 'e'].forEach(function (k) { m[k] = num_(m[k]); }); m.j1 = String(m.j1); m.j2 = String(m.j2 || ''); });
  mesas.sort(function (a, b) { return a.rodada - b.rodada || a.mesa - b.mesa; });
  return { t: t, ins: ins, mesas: mesas };
}
function torOrganiza_(u, t) { return u.papel === 'admin' || String(t.criador_id) === u.id; }
function torExigeOrg_(u, t) { if (!torOrganiza_(u, t)) throw new Error('Só o organizador do torneio (ou um admin) pode fazer isso'); }
function rodadasSugeridas_(n) { return n <= 2 ? 1 : n <= 4 ? 2 : n <= 8 ? 3 : n <= 16 ? 4 : n <= 32 ? 5 : n <= 64 ? 6 : n <= 128 ? 7 : 8; }

/** Classificação do suíço com desempates oficiais. */
function torClassificacao_(ins, mesas) {
  var st = {};
  ins.forEach(function (i) { st[i.id] = { id: i.id, nick: i.nick, deck: i.deck, drop: i.drop, pts: 0, v: 0, d: 0, e: 0, gv: 0, gj: 0, gpts: 0, jogos: 0, ops: [], bye: false }; });
  mesas.filter(function (m) { return m.fase === 'suico' && m.status === 'reportada'; }).forEach(function (m) {
    var a = st[m.j1], b = m.j2 ? st[m.j2] : null;
    if (!a) return;
    if (!b) { a.pts += 3; a.v++; a.gv += 2; a.gj += 2; a.gpts += 6; a.jogos++; a.bye = true; return; }
    var jogos = m.v1 + m.v2 + m.e;
    [[a, m.v1, m.v2, b], [b, m.v2, m.v1, a]].forEach(function (x) {
      var p = x[0];
      p.jogos++; p.ops.push(x[3].id);
      p.gv += x[1]; p.gj += jogos; p.gpts += 3 * x[1] + m.e;
      if (x[1] > x[2]) { p.pts += 3; p.v++; } else if (x[1] < x[2]) { p.d++; } else { p.pts += 1; p.e++; }
    });
  });
  var lista = Object.keys(st).map(function (k) { return st[k]; });
  lista.forEach(function (p) {
    p.mw = p.jogos ? Math.max(1 / 3, p.pts / (3 * p.jogos)) : 0;
    p.gw = p.gj ? Math.max(1 / 3, p.gpts / (3 * p.gj)) : 0;
  });
  lista.forEach(function (p) {
    var o = p.ops.map(function (id) { return st[id]; }).filter(Boolean);
    p.omw = o.length ? o.reduce(function (s, x) { return s + x.mw; }, 0) / o.length : 0;
    p.ogw = o.length ? o.reduce(function (s, x) { return s + x.gw; }, 0) / o.length : 0;
  });
  lista.sort(function (a, b) { return b.pts - a.pts || b.omw - a.omw || b.gw - a.gw || b.ogw - a.ogw || String(a.nick).localeCompare(String(b.nick)); });
  return lista.map(function (p, i) {
    return { pos: i + 1, id: p.id, nick: p.nick, deck: p.deck, drop: p.drop, pts: p.pts, v: p.v, d: p.d, e: p.e,
      omw: Math.round(p.omw * 1000) / 10, gw: Math.round(p.gw * 1000) / 10, ogw: Math.round(p.ogw * 1000) / 10 };
  });
}

/** Pareamento suíço: mesma pontuação, sem repetir oponente, bye para o pior colocado sem bye. */
function torParear_(t, ins, mesas, rodada) {
  var ativos = ins.filter(function (i) { return !i.drop; });
  if (ativos.length < 2) throw new Error('São precisos pelo menos 2 jogadores ativos');
  var jaJogaram = {}, teveBye = {};
  mesas.filter(function (m) { return m.fase === 'suico'; }).forEach(function (m) {
    if (!m.j2) teveBye[m.j1] = 1;
    else { jaJogaram[m.j1 + '|' + m.j2] = 1; jaJogaram[m.j2 + '|' + m.j1] = 1; }
  });
  var ordem;
  if (rodada === 1) {
    ordem = ativos.map(function (i) { return i.id; });
    for (var k = ordem.length - 1; k > 0; k--) { var j = Math.floor(Math.random() * (k + 1)); var tmp = ordem[k]; ordem[k] = ordem[j]; ordem[j] = tmp; }
  } else {
    var ativosIds = {}; ativos.forEach(function (i) { ativosIds[i.id] = 1; });
    var cls = torClassificacao_(ins, mesas).filter(function (c) { return ativosIds[c.id]; });
    // embaralha dentro de cada faixa de pontos (como no Companion)
    var grupos = {};
    cls.forEach(function (c) { (grupos[c.pts] = grupos[c.pts] || []).push(c.id); });
    ordem = [];
    Object.keys(grupos).map(Number).sort(function (a, b) { return b - a; }).forEach(function (p) {
      var g = grupos[p];
      for (var k2 = g.length - 1; k2 > 0; k2--) { var j2 = Math.floor(Math.random() * (k2 + 1)); var t2 = g[k2]; g[k2] = g[j2]; g[j2] = t2; }
      ordem = ordem.concat(g);
    });
  }
  var bye = null;
  if (ordem.length % 2) {
    for (var b = ordem.length - 1; b >= 0; b--) if (!teveBye[ordem[b]]) { bye = ordem[b]; break; }
    if (bye === null) bye = ordem[ordem.length - 1];
    ordem = ordem.filter(function (x) { return x !== bye; });
  }
  var passos = 0;
  function parear(lista, evitarRevanche) {
    if (!lista.length) return [];
    if (++passos > 20000) return null;
    var a = lista[0];
    for (var i = 1; i < lista.length; i++) {
      if (evitarRevanche && jaJogaram[a + '|' + lista[i]]) continue;
      var resto = lista.slice(1, i).concat(lista.slice(i + 1));
      var r = parear(resto, evitarRevanche);
      if (r) return [[a, lista[i]]].concat(r);
    }
    return null;
  }
  var pares = parear(ordem, true);
  if (!pares) { passos = 0; pares = parear(ordem, false); } // sem saída: aceita revanche
  var agora = new Date(), novas = [];
  pares.forEach(function (p, i) {
    novas.push({ id: Utilities.getUuid().slice(0, 12), torneio_id: t.id, rodada: rodada, fase: 'suico', mesa: i + 1, j1: p[0], j2: p[1], v1: 0, v2: 0, e: 0, status: 'aberta', reportado_por: '', atualizado_em: agora });
  });
  if (bye) novas.push({ id: Utilities.getUuid().slice(0, 12), torneio_id: t.id, rodada: rodada, fase: 'suico', mesa: novas.length + 1, j1: bye, j2: '', v1: 2, v2: 0, e: 0, status: 'reportada', reportado_por: 'bye', atualizado_em: agora });
  torInsere_('TorMesas', novas);
  return novas;
}

/** Eliminatória: quartas (1x8, 4x5, 2x7, 3x6), semi (1x4, 2x3) ou próxima fase com os vencedores. */
function torMontaTop_(t, ins, mesas) {
  var rodada = t.rodada + 1, agora = new Date(), novas = [];
  var fase, pares;
  var topAtual = mesas.filter(function (m) { return m.fase !== 'suico' && m.rodada === t.rodada; });
  if (!topAtual.length) {
    var cls = torClassificacao_(ins, mesas).filter(function (c) { return !c.drop; });
    var n = Math.min(t.top, cls.length >= 8 ? 8 : cls.length >= 4 ? 4 : 2);
    if (t.top === 4 && n > 4) n = 4;
    var s = cls.slice(0, n).map(function (c) { return c.id; });
    if (n === 8) { fase = 'quartas'; pares = [[s[0], s[7]], [s[3], s[4]], [s[1], s[6]], [s[2], s[5]]]; }
    else if (n === 4) { fase = 'semi'; pares = [[s[0], s[3]], [s[1], s[2]]]; }
    else { fase = 'final'; pares = [[s[0], s[1]]]; }
  } else {
    var venc = topAtual.sort(function (a, b) { return a.mesa - b.mesa; }).map(function (m) { return m.v1 > m.v2 ? m.j1 : m.j2; });
    pares = [];
    for (var i = 0; i < venc.length; i += 2) pares.push([venc[i], venc[i + 1]]);
    fase = pares.length === 1 ? 'final' : 'semi';
  }
  pares.forEach(function (p, k) {
    novas.push({ id: Utilities.getUuid().slice(0, 12), torneio_id: t.id, rodada: rodada, fase: fase, mesa: k + 1, j1: p[0], j2: p[1], v1: 0, v2: 0, e: 0, status: 'aberta', reportado_por: '', atualizado_em: agora });
  });
  torInsere_('TorMesas', novas);
  torAtualiza_('TorEventos', t.id, { status: 'top', rodada: rodada, fase: fase, inicio_rodada: Date.now() });
}

function torResumo_(t, ins, u) {
  var eu = ins.filter(function (i) { return i.usuario_id === u.id; })[0];
  return { id: t.id, nome: t.nome, local: String(t.local || ''), data: dataISO_(t.data), status: t.status, rodadas: num_(t.rodadas), top: num_(t.top), tempo: num_(t.tempo),
    rodada: num_(t.rodada), fase: t.fase, criador: t.criador, jogadores: ins.length, inscrito: !!eu, organizador: torOrganiza_(u, t) };
}

function torListar_(u) {
  var ins = ler_('TorInscritos');
  var lista = ler_('TorEventos').map(function (t) {
    return torResumo_(t, ins.filter(function (i) { return String(i.torneio_id) === String(t.id); }).map(function (i) { i.usuario_id = String(i.usuario_id || ''); return i; }), u);
  });
  var ordem = { andamento: 0, top: 0, inscricoes: 1, encerrado: 2 };
  lista.sort(function (a, b) { return ordem[a.status] - ordem[b.status] || String(b.data).localeCompare(String(a.data)); });
  return { torneios: lista };
}

function torVer_(u, id) {
  var c = torCarrega_(id), t = c.t;
  var nomes = {}; c.ins.forEach(function (i) { nomes[i.id] = { nick: i.nick, deck: i.deck }; });
  var mesas = c.mesas.map(function (m) {
    return { id: m.id, rodada: m.rodada, fase: m.fase, mesa: m.mesa, j1: m.j1, j2: m.j2, n1: (nomes[m.j1] || {}).nick || '?', n2: m.j2 ? (nomes[m.j2] || {}).nick || '?' : '',
      v1: m.v1, v2: m.v2, e: m.e, status: m.status, reportado_por: m.reportado_por };
  });
  var eu = c.ins.filter(function (i) { return i.usuario_id === u.id; })[0];
  var r = torResumo_(t, c.ins, u);
  r.inicio_rodada = t.inicio_rodada;
  r.agora = Date.now();
  r.eu = eu ? { id: eu.id, deck: eu.deck, drop: eu.drop, lista: String(eu.lista || '') } : null;
  r.inscritos = c.ins.map(function (i) { return { id: i.id, nick: i.nick, deck: i.deck, drop: i.drop, conta: !!i.usuario_id }; });
  r.mesas = mesas;
  r.classificacao = torClassificacao_(c.ins, c.mesas);
  r.faseNome = TOR_FASES[t.fase] || '';
  return r;
}

function torCriar_(u, b) {
  var nome = seguro_(linha_(b.nome, 80));
  if (!nome) throw new Error('Dê um nome ao torneio');
  var top = [0, 2, 4, 8].indexOf(num_(b.top)) > -1 ? num_(b.top) : 0;
  var t = { id: Utilities.getUuid().slice(0, 10), nome: nome, local: seguro_(linha_(b.local, 80)), data: dataISO_(b.data), status: 'inscricoes', rodadas: Math.max(0, Math.min(15, num_(b.rodadas))),
    top: top, tempo: Math.max(10, Math.min(120, num_(b.tempo) || 50)), rodada: 0, fase: '', inicio_rodada: '', criador_id: u.id, criador: u.nick, criado_em: new Date(), exportado: '' };
  torInsere_('TorEventos', [t]);
  if (b.participar) torInscrever_(u, { id: t.id, deck: b.deck });
  return { id: t.id };
}

function torInscrever_(u, b) {
  var c = torCarrega_(b.id);
  var deck = seguro_(linha_(b.deck, 50));
  var lista = b.lista === undefined ? undefined : listaLimpa_(b.lista);
  var eu = c.ins.filter(function (i) { return i.usuario_id === u.id; })[0];
  if (eu) { var campos = { deck: deck }; if (lista !== undefined) campos.lista = lista; torAtualiza_('TorInscritos', eu.id, campos); return { id: eu.id }; }
  if (c.t.status !== 'inscricoes') throw new Error('As inscrições deste torneio já fecharam');
  var i = { id: Utilities.getUuid().slice(0, 10), torneio_id: c.t.id, usuario_id: u.id, nick: seguro_(u.nick), deck: deck, drop: '', criado_em: new Date(), lista: lista || '' };
  torInsere_('TorInscritos', [i]);
  return { id: i.id };
}

function torSair_(u, b) {
  var c = torCarrega_(b.id);
  var eu = c.ins.filter(function (i) { return i.usuario_id === u.id; })[0];
  if (!eu) throw new Error('Você não está inscrito');
  if (c.t.status === 'inscricoes') torApagaLinhas_('TorInscritos', function (o) { return String(o.id) === eu.id; });
  else torAtualiza_('TorInscritos', eu.id, { drop: Math.max(1, c.t.rodada) });
}

function torAddJogador_(u, b) {
  var c = torCarrega_(b.id); torExigeOrg_(u, c.t);
  if (c.t.status !== 'inscricoes') throw new Error('As inscrições já fecharam');
  var nick = seguro_(linha_(b.nick, 30));
  if (!nick) throw new Error('Informe o nick do jogador');
  if (c.ins.some(function (i) { return norm_(i.nick) === norm_(nick); })) throw new Error('Esse jogador já está inscrito');
  // se o nick tiver conta no site, liga a inscrição à conta
  var conta = ler_('Usuarios').filter(function (x) { return norm_(x.nick) === norm_(nick); })[0];
  if (conta && c.ins.some(function (i) { return i.usuario_id === String(conta.id); })) throw new Error('Esse jogador já está inscrito');
  torInsere_('TorInscritos', [{ id: Utilities.getUuid().slice(0, 10), torneio_id: c.t.id, usuario_id: conta ? String(conta.id) : '', nick: conta ? conta.nick : nick, deck: seguro_(linha_(b.deck, 50)), drop: '', criado_em: new Date() }]);
}

function torRemover_(u, b) {
  var c = torCarrega_(b.id); torExigeOrg_(u, c.t);
  var i = c.ins.filter(function (x) { return x.id === String(b.inscrito); })[0];
  if (!i) throw new Error('Jogador não encontrado');
  if (c.t.status === 'inscricoes') torApagaLinhas_('TorInscritos', function (o) { return String(o.id) === i.id; });
  else torAtualiza_('TorInscritos', i.id, { drop: i.drop ? '' : Math.max(1, c.t.rodada) }); // drop / desfazer drop
}

function torIniciar_(u, b) {
  var c = torCarrega_(b.id); torExigeOrg_(u, c.t);
  if (c.t.status !== 'inscricoes') throw new Error('O torneio já começou');
  if (c.ins.length < 2) throw new Error('São precisos pelo menos 2 jogadores');
  var rodadas = c.t.rodadas || rodadasSugeridas_(c.ins.length);
  torAtualiza_('TorEventos', c.t.id, { status: 'andamento', rodadas: rodadas, rodada: 1, fase: 'suico', inicio_rodada: Date.now() });
  c.t.rodadas = rodadas;
  torParear_(c.t, c.ins, c.mesas, 1);
}

function torReportar_(u, b) {
  var c = torCarrega_(b.id);
  var m = c.mesas.filter(function (x) { return x.id === String(b.mesa); })[0];
  if (!m) throw new Error('Mesa não encontrada');
  if (!m.j2) throw new Error('Bye não precisa de resultado');
  if (m.rodada !== c.t.rodada || c.t.status === 'encerrado') { torExigeOrg_(u, c.t); } // rodadas passadas: só organizador corrige
  var org = torOrganiza_(u, c.t);
  var meus = c.ins.filter(function (i) { return i.usuario_id === u.id; }).map(function (i) { return i.id; });
  if (!org && meus.indexOf(m.j1) < 0 && meus.indexOf(m.j2) < 0) throw new Error('Só os jogadores desta mesa (ou o organizador) reportam o resultado');
  if (b.limpar) {
    torExigeOrg_(u, c.t);
    torAtualiza_('TorMesas', m.id, { v1: 0, v2: 0, e: 0, status: 'aberta', reportado_por: '', atualizado_em: new Date() });
    return { limpo: true };
  }
  var v1 = num_(b.v1), v2 = num_(b.v2), e = num_(b.e);
  if (v1 < 0 || v2 < 0 || e < 0 || v1 > 2 || v2 > 2 || v1 + v2 + e > 3 || (v1 === 2 && v2 === 2)) throw new Error('Placar inválido');
  if (m.fase !== 'suico' && v1 === v2) throw new Error('Na eliminatória não há empate — informe o vencedor');
  torAtualiza_('TorMesas', m.id, { v1: v1, v2: v2, e: e, status: 'reportada', reportado_por: seguro_(u.nick), atualizado_em: new Date() });
}

function torProxima_(u, b) {
  var c = torCarrega_(b.id), t = c.t; torExigeOrg_(u, t);
  if (t.status !== 'andamento' && t.status !== 'top') throw new Error('O torneio não está em andamento');
  var abertas = c.mesas.filter(function (m) { return m.rodada === t.rodada && m.status !== 'reportada'; });
  if (abertas.length) throw new Error('Faltam ' + abertas.length + ' resultado(s) desta rodada');
  if (t.status === 'andamento') {
    if (t.rodada < t.rodadas) {
      torAtualiza_('TorEventos', t.id, { rodada: t.rodada + 1, inicio_rodada: Date.now() });
      torParear_(t, c.ins, c.mesas, t.rodada + 1);
      return { fase: 'suico', rodada: t.rodada + 1 };
    }
    if (t.top && c.ins.filter(function (i) { return !i.drop; }).length >= 2) { torMontaTop_(t, c.ins, c.mesas); return { fase: 'top' }; }
    return torEncerrar_(u, b);
  }
  if (t.fase === 'final') return torEncerrar_(u, b);
  torMontaTop_(t, c.ins, c.mesas);
  return { fase: 'top' };
}

/**
 * Pareamento manual (organizador): coloca X contra Y na rodada atual do suíço.
 * Os antigos oponentes de X e Y passam a jogar entre si (ou um deles fica com o bye).
 * Só vale para mesas ainda sem resultado.
 */
function torParearManual_(u, b) {
  var c = torCarrega_(b.id), t = c.t; torExigeOrg_(u, t);
  if (t.status !== 'andamento') throw new Error('Só dá para ajustar pareamentos durante o suíço');
  var x = String(b.x), y = String(b.y);
  if (!x || !y || x === y) throw new Error('Escolha dois jogadores diferentes');
  var rodada = c.mesas.filter(function (m) { return m.rodada === t.rodada && m.fase === 'suico'; });
  function mesaDe(id) { return rodada.filter(function (m) { return m.j1 === id || m.j2 === id; })[0]; }
  var mx = mesaDe(x), my = mesaDe(y);
  if (!mx || !my) throw new Error('Os dois jogadores precisam estar pareados nesta rodada');
  if (mx.id === my.id) return { ok: true, igual: true };
  [mx, my].forEach(function (m) {
    if (m.j2 && (m.status === 'reportada' || m.v1 || m.v2 || m.e)) throw new Error('A mesa ' + m.mesa + ' já tem resultado — corrija o resultado antes de mudar o pareamento');
  });
  var ox = mx.j1 === x ? mx.j2 : mx.j1; // oponente antigo de X ('' = bye)
  var oy = my.j1 === y ? my.j2 : my.j1;
  var agora = new Date();
  function grava(m, a, bb) {
    if (!a && bb) { a = bb; bb = ''; }
    var bye = !bb;
    torAtualiza_('TorMesas', m.id, { j1: a, j2: bb, v1: bye ? 2 : 0, v2: 0, e: 0, status: bye ? 'reportada' : 'aberta', reportado_por: bye ? 'bye' : '', atualizado_em: agora });
  }
  grava(mx, x, y);
  if (ox || oy) grava(my, ox || oy, ox && oy ? oy : '');
  else torApagaLinhas_('TorMesas', function (o) { return String(o.id) === my.id; });
  return { ok: true };
}

/** Organizador edita nome, local e data do torneio. */
function torEditar_(u, b) {
  var c = torCarrega_(b.id); torExigeOrg_(u, c.t);
  var campos = {};
  if (b.nome !== undefined) { var n = seguro_(linha_(b.nome, 80)); if (!n) throw new Error('O nome não pode ficar vazio'); campos.nome = n; }
  if (b.local !== undefined) campos.local = seguro_(linha_(b.local, 80));
  if (b.data !== undefined) campos.data = dataISO_(b.data);
  torAtualiza_('TorEventos', c.t.id, campos);
}

function torCronometro_(u, b) {
  var c = torCarrega_(b.id); torExigeOrg_(u, c.t);
  var ini = c.t.inicio_rodada || Date.now();
  if (b.acao === 'reiniciar') ini = Date.now();
  else if (b.acao === 'mais5') ini += 5 * 60000;
  else if (b.acao === 'menos5') ini -= 5 * 60000;
  torAtualiza_('TorEventos', c.t.id, { inicio_rodada: ini });
}

/** Encerra e copia as partidas para a aba Partidas (uma linha por jogador, com o deck de cada um). */
function torEncerrar_(u, b) {
  var c = torCarrega_(b.id), t = c.t; torExigeOrg_(u, t);
  if (t.status === 'inscricoes') throw new Error('O torneio nem começou');
  var porId = {}; c.ins.forEach(function (i) { porId[i.id] = i; });
  var linhas = [];
  if (!t.exportado) {
    c.mesas.filter(function (m) { return m.j2 && m.status === 'reportada'; }).forEach(function (m) {
      var a = porId[m.j1], o = porId[m.j2];
      if (!a || !o || !a.deck || !o.deck) return;
      [[a, o, m.v1, m.v2], [o, a, m.v2, m.v1]].forEach(function (x) {
        var res = x[2] > x[3] ? 'W' : x[2] < x[3] ? 'L' : 'D';
        linhas.push({ id: Utilities.getUuid(), data: dataISO_(t.data), jogador: x[0].nick, deck: x[0].deck, oponente: x[1].deck, resultado: res,
          placar: x[2] + '-' + x[3], evento: seguro_(linha_('Torneio: ' + t.nome + (t.local ? ' @ ' + t.local : ''), 60)), registrado_em: new Date(), chave: '', usuario_id: x[0].usuario_id || '' });
      });
    });
    torInsere_('Partidas', linhas);
  }
  torAtualiza_('TorEventos', t.id, { status: 'encerrado', exportado: t.exportado || 'sim' });
  return { encerrado: true, partidas: linhas.length };
}

function torApagar_(u, b) {
  var c = torCarrega_(b.id); torExigeOrg_(u, c.t);
  torApagaLinhas_('TorMesas', function (o) { return String(o.torneio_id) === c.t.id; });
  torApagaLinhas_('TorInscritos', function (o) { return String(o.torneio_id) === c.t.id; });
  torApagaLinhas_('TorEventos', function (o) { return String(o.id) === c.t.id; });
}


/* =====================================================================
 * LIGAS — várias etapas (padrão 6); cada etapa é um torneio da aba Torneios.
 *   Ranking geral = soma do suíço de todas as etapas vinculadas
 *   (vitória 3, empate 1, bye 3), com OMW%, GW% e OGW% calculados
 *   sobre todas as partidas da liga. O top cut não soma pontos.
 *   Jogadores são ligados pela conta do site (ou pelo nick, se não tiver conta).
 *   Editam: quem criou a liga e os admins.
 * ===================================================================== */
function listaLimpa_(v) { return txt_(v, 6000).split('\n').map(function (l) { return seguro_(l.trim()); }).join('\n').trim(); }

/** Salva a lista de um inscrito: o próprio jogador ou o organizador do torneio. */
function torLista_(u, b) {
  var c = torCarrega_(b.id);
  var i = c.ins.filter(function (x) { return x.id === String(b.inscrito); })[0];
  if (!i) throw new Error('Inscrição não encontrada');
  if (i.usuario_id !== u.id && !torOrganiza_(u, c.t)) throw new Error('Só o próprio jogador ou o organizador pode mudar esta lista');
  var campos = { lista: listaLimpa_(b.lista) };
  if (b.deck !== undefined) campos.deck = seguro_(linha_(b.deck, 50));
  torAtualiza_('TorInscritos', i.id, campos);
}

function ligaCarrega_(id) {
  var l = ler_('Ligas').filter(function (x) { return String(x.id) === String(id); })[0];
  if (!l) throw new Error('Liga não encontrada');
  l.id = String(l.id); l.etapas = Math.max(1, num_(l.etapas) || 6);
  var tor = []; try { tor = JSON.parse(l.torneios || '[]'); } catch (e) { tor = []; }
  l.torneios = []; for (var i = 0; i < l.etapas; i++) l.torneios.push(tor[i] ? String(tor[i]) : '');
  return l;
}
function ligaOrganiza_(u, l) { return u.papel === 'admin' || String(l.criador_id) === u.id; }
function ligaExigeOrg_(u, l) { if (!ligaOrganiza_(u, l)) throw new Error('Só quem criou a liga (ou um admin) pode fazer isso'); }
function ligaSalvaTorneios_(l) { torAtualiza_('Ligas', l.id, { torneios: JSON.stringify(l.torneios) }); }
function chaveJog_(i) { return i.usuario_id ? 'u:' + i.usuario_id : 'n:' + norm_(i.nick); }

function ligaListar_(u) {
  var tev = {}; ler_('TorEventos').forEach(function (t) { tev[String(t.id)] = t; });
  var ligas = ler_('Ligas').map(function (x) {
    var l = ligaCarrega_(x.id);
    var vinc = l.torneios.filter(function (t) { return t && tev[t]; });
    return { id: l.id, nome: l.nome, etapas: l.etapas, vinculadas: vinc.length,
      encerradas: vinc.filter(function (t) { return tev[t].status === 'encerrado'; }).length,
      criador: l.criador, organizador: ligaOrganiza_(u, l), criado_em: dataISO_(l.criado_em) };
  });
  ligas.sort(function (a, b) { return String(b.criado_em).localeCompare(String(a.criado_em)); });
  return { ligas: ligas };
}

function ligaVer_(u, id) {
  var l = ligaCarrega_(id), org = ligaOrganiza_(u, l);
  var todosT = ler_('TorEventos'), tev = {}; todosT.forEach(function (t) { tev[String(t.id)] = t; });
  var jog = {}, insG = [], mesasG = [], etapas = [];
  l.torneios.forEach(function (tid, k) {
    var e = { n: k + 1, torneio: '', nome: '', data: '', local: '', status: '', rodada: 0, rodadas: 0, jogadores: 0, campeao: '', classificacao: [] };
    if (!tid || !tev[tid]) { etapas.push(e); return; }
    var c = torCarrega_(tid), t = c.t;
    var verDeck = t.status === 'encerrado' || org || torOrganiza_(u, t);
    e.torneio = t.id; e.nome = t.nome; e.data = dataISO_(t.data); e.local = String(t.local || ''); e.status = t.status;
    e.rodada = t.rodada; e.rodadas = t.rodadas; e.jogadores = c.ins.length; e.organizador = torOrganiza_(u, t);
    var chave = {};
    c.ins.forEach(function (i) {
      var kj = chaveJog_(i); chave[i.id] = kj;
      if (!jog[kj] || i.usuario_id) jog[kj] = { id: kj, nick: String(i.nick) };
    });
    var fin = c.mesas.filter(function (m) { return m.fase === 'final' && m.status === 'reportada'; })[0];
    if (fin) e.campeao = chave[fin.v1 > fin.v2 ? fin.j1 : fin.j2] || '';
    var cls = torClassificacao_(c.ins, c.mesas), porIns = {};
    c.ins.forEach(function (i) { porIns[i.id] = i; });
    e.classificacao = cls.map(function (x) {
      var i = porIns[x.id], meu = i.usuario_id === u.id, ver = verDeck || meu;
      return { jogador: chave[x.id], inscrito: x.id, pos: x.pos, pts: x.pts, v: x.v, d: x.d, e: x.e, drop: x.drop,
        deck: ver ? String(i.deck || '') : '', lista: ver ? String(i.lista || '') : '', oculto: !ver && !!(i.deck || i.lista),
        editar: meu || e.organizador };
    });
    if (!fin && t.status === 'encerrado' && cls[0] && cls[0].v + cls[0].d + cls[0].e > 0) e.campeao = chave[cls[0].id];
    // partidas do suíço para o ranking geral (ids trocados pela chave do jogador)
    c.ins.forEach(function (i) { insG.push({ id: chave[i.id], nick: i.nick, deck: '', drop: 0 }); });
    c.mesas.forEach(function (m) {
      if (m.fase !== 'suico' || m.status !== 'reportada') return;
      mesasG.push({ fase: 'suico', status: 'reportada', j1: chave[m.j1], j2: m.j2 ? chave[m.j2] : '', v1: m.v1, v2: m.v2, e: m.e });
    });
    etapas.push(e);
  });
  var unicos = {}; insG = insG.filter(function (i) { if (unicos[i.id]) return false; unicos[i.id] = 1; i.nick = jog[i.id].nick; return true; });
  var geral = torClassificacao_(insG, mesasG).map(function (x) {
    x.jogador = x.id; delete x.id; delete x.deck; delete x.drop;
    x.etapas = etapas.map(function (e) { var c = e.classificacao.filter(function (y) { return y.jogador === x.jogador; })[0]; return c ? c.pts : null; });
    x.jogadas = x.etapas.filter(function (p) { return p !== null; }).length;
    x.titulos = etapas.filter(function (e) { return e.campeao === x.jogador; }).length;
    return x;
  });
  // torneios que o organizador pode vincular (não usados por nenhuma liga)
  var livres = [];
  if (org) {
    var usados = {}; ler_('Ligas').forEach(function (x) { ligaCarrega_(x.id).torneios.forEach(function (t) { if (t) usados[t] = 1; }); });
    livres = todosT.filter(function (t) { return !usados[String(t.id)]; }).map(function (t) { return { id: String(t.id), nome: t.nome, data: dataISO_(t.data), status: t.status }; })
      .sort(function (a, b) { return String(b.data).localeCompare(String(a.data)); });
  }
  var nomes = {}; Object.keys(jog).forEach(function (k) { nomes[k] = jog[k].nick; });
  return { id: l.id, nome: l.nome, etapas: etapas, criador: l.criador, organizador: org, geral: geral, jogadores: nomes, livres: livres, eu: 'u:' + u.id };
}

function ligaCriar_(u, b) {
  var nome = seguro_(linha_(b.nome, 80));
  if (!nome) throw new Error('Dê um nome à liga');
  var n = Math.max(1, Math.min(20, num_(b.etapas) || 6));
  var l = { id: Utilities.getUuid().slice(0, 10), nome: nome, etapas: n, torneios: JSON.stringify([]), criador_id: u.id, criador: u.nick, criado_em: new Date() };
  torInsere_('Ligas', [l]);
  return { id: l.id };
}

function ligaEditar_(u, b) {
  var l = ligaCarrega_(b.id); ligaExigeOrg_(u, l);
  var campos = {};
  if (b.nome !== undefined) { var nome = seguro_(linha_(b.nome, 80)); if (!nome) throw new Error('Dê um nome à liga'); campos.nome = nome; }
  if (b.etapas !== undefined) {
    var n = Math.max(1, Math.min(20, num_(b.etapas) || l.etapas));
    if (l.torneios.slice(n).some(String)) throw new Error('Desvincule os torneios das etapas que vão sair antes de diminuir');
    campos.etapas = n; campos.torneios = JSON.stringify(l.torneios.slice(0, n));
  }
  torAtualiza_('Ligas', l.id, campos);
}

function ligaVincular_(u, b) {
  var l = ligaCarrega_(b.id); ligaExigeOrg_(u, l);
  var k = num_(b.etapa) - 1;
  if (k < 0 || k >= l.etapas) throw new Error('Etapa inválida');
  var tid = String(b.torneio || '');
  if (tid) {
    if (!ler_('TorEventos').some(function (t) { return String(t.id) === tid; })) throw new Error('Torneio não encontrado');
    ler_('Ligas').forEach(function (x) {
      var o = ligaCarrega_(x.id);
      if (o.torneios.some(function (t, i) { return t === tid && !(o.id === l.id && i === k); })) throw new Error('Esse torneio já está em outra etapa' + (o.id === l.id ? '' : ' (liga ' + o.nome + ')'));
    });
  }
  l.torneios[k] = tid;
  ligaSalvaTorneios_(l);
}

function ligaCriarEtapa_(u, b) {
  var l = ligaCarrega_(b.id); ligaExigeOrg_(u, l);
  var k = num_(b.etapa) - 1;
  if (k < 0 || k >= l.etapas) throw new Error('Etapa inválida');
  if (l.torneios[k]) throw new Error('Essa etapa já tem torneio');
  var r = torCriar_(u, { nome: l.nome + ' — Etapa ' + (k + 1), local: b.local, data: b.data, rodadas: b.rodadas, top: b.top, tempo: b.tempo });
  l.torneios[k] = r.id;
  ligaSalvaTorneios_(l);
  return { torneio: r.id };
}

function ligaApagar_(u, b) {
  var l = ligaCarrega_(b.id); ligaExigeOrg_(u, l);
  torApagaLinhas_('Ligas', function (o) { return String(o.id) === l.id; });
}
