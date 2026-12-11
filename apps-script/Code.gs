/**
 * Backend da Liga Pauper do Contestado (GitHub Pages + Google Sheets).
 *
 * Abas criadas automaticamente nesta planilha:
 *   Usuarios      – contas do site (senha guardada só como hash; a 1ª conta vira admin)
 *   Ligas         – ligas (nome, nº de etapas e o torneio de cada etapa)
 *   TorEventos, TorInscritos, TorMesas – torneios (inscrições com deck e lista, pareamentos e resultados)
 *
 * Implantar: Implantar > Nova implantação > App da Web
 *   (Executar como: Eu • Quem pode acessar: Qualquer pessoa)
 * Mudou o script? Implantar > Gerenciar implantações > lápis > Versão: Nova versão
 */

var ABAS = {
  Usuarios: ['id', 'nick', 'hash', 'sal', 'papel', 'status', 'criado_em', 'ultimo_login'],
  Ligas: ['id', 'nome', 'etapas', 'torneios', 'criador_id', 'criador', 'criado_em'],
  TorEventos: ['id', 'nome', 'data', 'status', 'rodadas', 'top', 'tempo', 'rodada', 'fase', 'inicio_rodada', 'criador_id', 'criador', 'criado_em', 'exportado', 'local'],
  TorInscritos: ['id', 'torneio_id', 'usuario_id', 'nick', 'deck', 'drop', 'criado_em', 'lista'],
  TorMesas: ['id', 'torneio_id', 'rodada', 'fase', 'mesa', 'j1', 'j2', 'v1', 'v2', 'e', 'status', 'reportado_por', 'atualizado_em']
};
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
function norm_(s) {
  return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

/* ---------------- GET / POST ---------------- */
/** Leitura aberta desligada: tudo exige login. */
function doGet(e) {
  return json_({ ok: false, erro: 'Entre na sua conta para ver o site', login: true });
}

// ações que não seguram a trava geral (só leitura)
var SO_LEITURA = { carregar: 1, eu: 1, login: 1, torListar: 1, torVer: 1, ligaListar: 1, ligaVer: 1 };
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

var ACOES = {
  /* ----- site ----- */
  carregar: function (b) { var u = usuarioDoToken_(b.token); return { decks: [], usuario: publicoUsuario_(u) }; },

  /* ----- torneios ----- */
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

/* =====================================================================
 * TORNEIOS (estilo Companion)
 *   status: inscricoes -> andamento (suíço) -> top (eliminatória) -> encerrado
 *   Pontos: vitória 3, empate 1. Bye = vitória 2-0.
 *   Desempates (MTR): OMW%, GW%, OGW% (mínimo 33%).
 *   Ao encerrar, o resultado entra no ranking da liga (se for uma etapa).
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

/** Encerra o torneio. */
function torEncerrar_(u, b) {
  var c = torCarrega_(b.id), t = c.t; torExigeOrg_(u, t);
  if (t.status === 'inscricoes') throw new Error('O torneio nem começou');
  torAtualiza_('TorEventos', t.id, { status: 'encerrado' });
  return { encerrado: true };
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
  var jog = {}, insG = [], mesasG = [], etapas = [], partidas = [], ocultas = 0;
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
    // partidas com o deck de cada lado (Deck x Deck); decks ocultos ficam de fora até a etapa acabar
    c.mesas.forEach(function (m) {
      if (!m.j2 || m.status !== 'reportada') return;
      var a = porIns[m.j1], o = porIns[m.j2];
      if (!a || !o) return;
      if (!verDeck) { ocultas++; return; }
      partidas.push({ etapa: k + 1, fase: m.fase, d1: String(a.deck || ''), d2: String(o.deck || ''), v1: m.v1, v2: m.v2, e: m.e });
    });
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
  return { id: l.id, nome: l.nome, etapas: etapas, criador: l.criador, organizador: org, geral: geral, jogadores: nomes, livres: livres, eu: 'u:' + u.id, partidas: partidas, partidasOcultas: ocultas };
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
