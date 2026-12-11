/*
 * Liga: várias etapas (padrão 6), cada uma é um torneio (aberto dentro da aba Etapas).
 * Ranking geral somando o suíço de todas as etapas, decks e listas de cada
 * jogador por etapa (cartas pelo Scryfall). Editam: criador da liga e admins.
 */
(function () {
  "use strict";
  var PD = window.PauperDados, DL = window.Decklist;
  var app = document.getElementById("app");
  var STATUS = { inscricoes: "Inscrições abertas", andamento: "Em andamento", top: "Top cut", encerrado: "Encerrado" };

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function fmtDate(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : (iso || ""); }
  function hoje() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2400); }
  function armar(btn, txt) {
    if (btn.dataset.armed) return true;
    var orig = btn.textContent; btn.dataset.armed = "1"; btn.textContent = txt || "Toque de novo para confirmar";
    setTimeout(function () { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = orig; } }, 3000);
    return false;
  }

  var DECKS = [];   // arquétipos do site, para o seletor de deck
  var L = null;     // liga aberta
  var aba = "ranking";
  var etapaAberta = null; // etapa com o torneio aberto dentro da aba Etapas
  var primeira = true; // com uma liga só, abre direto nela

  function deckSelect(id, atual) { return DeckPicker.html(id, atual); }


  /* =================== janela (lista de deck / editar) =================== */
  var ov = document.createElement("div");
  ov.className = "overlay"; ov.hidden = true;
  ov.innerHTML = '<div class="modal" role="dialog" aria-modal="true" id="ligaBox"></div>';
  document.body.appendChild(ov);
  var box = ov.firstChild;
  function abrirJanela(titulo, sub, corpo) {
    box.innerHTML = '<div class="mtop" style="--stripe:var(--accent)"><button type="button" class="mclose" aria-label="Fechar">✕</button><span class="num">' + esc(sub) + "</span><h2>" + esc(titulo) + '</h2></div><div class="mbody">' + corpo + "</div>";
    ov.hidden = false; document.body.style.overflow = "hidden";
  }
  function fecharJanela() { ov.hidden = true; document.body.style.overflow = ""; }
  ov.addEventListener("click", function (e) { if (e.target === ov || e.target.closest(".mclose")) fecharJanela(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !ov.hidden && !document.querySelector(".cardpop:not([hidden])")) fecharJanela(); });

  function celula(etapa, jogador) {
    var e = L.etapas[etapa - 1];
    return e && e.classificacao.filter(function (c) { return c.jogador === jogador; })[0];
  }
  function verLista(etapa, jogador) {
    var c = celula(etapa, jogador); if (!c) return;
    var e = L.etapas[etapa - 1], nome = L.jogadores[jogador] || "?";
    var p = DL.parse(c.lista);
    var corpo = '<section class="msec"><p class="hint" style="margin:0">' + esc(e.nome) + (e.data ? " • " + fmtDate(e.data) : "") + " • " + c.pos + "º lugar • " + c.pts + " pts (" + c.v + "-" + c.d + "-" + c.e + ")</p>" +
      (p.nMain ? DL.html(p) : '<p class="muted-box">Lista ainda não enviada' + (c.editar ? " — toque em <b>Editar lista</b>." : ".") + "</p>") +
      (c.editar ? '<div class="actions" style="margin-top:12px"><button type="button" class="fbtn" data-editar="' + etapa + "|" + esc(jogador) + '">✏️ Editar lista</button>' + (p.nMain ? '<button type="button" class="fbtn ghost" id="copiarLista">Copiar lista</button>' : "") + "</div>" :
        (p.nMain ? '<div class="actions" style="margin-top:12px"><button type="button" class="fbtn ghost" id="copiarLista">Copiar lista</button></div>' : "")) + "</section>";
    abrirJanela(c.deck || "Deck não informado", nome + " • Etapa " + etapa, corpo);
    if (p.nMain) DL.enriquecer(box);
    var cp = $("copiarLista");
    if (cp) cp.addEventListener("click", function () { (navigator.clipboard ? navigator.clipboard.writeText(DL.texto(p)) : Promise.reject()).then(function () { toast("Lista copiada"); }, function () { toast("Não foi possível copiar"); }); });
  }
  function editarLista(etapa, jogador) {
    var c = celula(etapa, jogador); if (!c) return;
    var e = L.etapas[etapa - 1];
    abrirJanela("Deck e lista", (L.jogadores[jogador] || "?") + " • Etapa " + etapa,
      '<section class="msec"><form class="mform" id="elForm">' +
      '<div class="field wide"><label for="elDeck">Deck</label>' + deckSelect("elDeck", c.deck) + "</div>" +
      '<div class="field wide"><label for="elTxt">Lista — formato MTGO/Arena ("4 Lightning Bolt"; linha em branco ou "Sideboard" separa o side)</label><textarea id="elTxt" rows="14" maxlength="6000">' + esc(c.lista) + "</textarea></div>" +
      '<div class="actions"><button class="btn" type="submit">Salvar</button><span class="hint" id="elMsg" role="status"></span></div></form></section>');
    $("elForm").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var b = this.querySelector(".btn"), m = $("elMsg"), txt = $("elTxt").value;
      var p = DL.parse(txt);
      if (txt.trim() && !p.nMain) { m.textContent = "Não reconheci nenhuma carta. Use linhas como \"4 Lightning Bolt\"."; return; }
      b.disabled = true; m.textContent = "Salvando…";
      PD.enviar({ action: "torLista", id: e.torneio, inscrito: c.inscrito, lista: txt, deck: $("elDeck").value })
        .then(function () { toast("Lista salva"); fecharJanela(); return abrir(L.id, true); })
        .catch(function (err) { m.textContent = err.message; b.disabled = false; });
    });
  }
  box.addEventListener("click", function (e) {
    var b = e.target.closest("[data-editar]");
    if (b) { var x = b.dataset.editar.split("|"); editarLista(+x[0], x.slice(1).join("|")); }
  });

  /* =================== LISTA DE LIGAS =================== */
  function rota() {
    fecharJanela();
    var id = new URLSearchParams(location.hash.replace(/^#/, "")).get("l");
    if (id) { primeira = false; abrir(id); } else lista();
  }
  window.addEventListener("hashchange", rota);

  function lista() {
    L = null;
    app.innerHTML = '<section class="section"><div class="actions" style="margin-bottom:12px"><button class="btn" type="button" id="novaBtn">+ Criar liga</button></div><div id="novaBox"></div><div id="ligaLista"><p class="muted-box">Carregando…</p></div></section>';
    $("novaBtn").addEventListener("click", formCriar);
    PD.enviar({ action: "ligaListar" }).then(function (r) {
      if (primeira && r.ligas.length === 1) { primeira = false; location.replace("#l=" + r.ligas[0].id); return; }
      primeira = false;
      if (!r.ligas.length) { $("ligaLista").innerHTML = '<div class="muted-box">Nenhuma liga ainda. Crie a primeira — por exemplo, <b>Liga Pauper do Contestado</b>, com 6 etapas.</div>'; return; }
      $("ligaLista").innerHTML = '<div class="liga-grid">' + r.ligas.map(function (l) {
        var pct = Math.round(l.encerradas / l.etapas * 100);
        return '<a class="chart liga-card" href="#l=' + esc(l.id) + '"><span class="num">' + plural(l.etapas, "etapa", "etapas") + " • org. " + esc(l.criador) + "</span><h3>" + esc(l.nome) + '</h3><span class="wr-track" aria-hidden="true"><i style="width:' + pct + '%;background:var(--accent)"></i></span><span class="hint">' + l.encerradas + " de " + l.etapas + " etapas encerradas" + (l.vinculadas > l.encerradas ? " • " + (l.vinculadas - l.encerradas) + " em aberto" : "") + "</span></a>";
      }).join("") + "</div>";
    }).catch(function (e) { $("ligaLista").innerHTML = '<div class="muted-box">' + esc(e.message) + "</div>"; });
  }
  function formCriar() {
    $("novaBox").innerHTML = '<div class="chart" style="margin-bottom:14px"><h3 class="mh">Nova liga</h3><form class="mform" id="nlForm" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))">' +
      '<div class="field wide"><label for="nlNome">Nome</label><input id="nlNome" required maxlength="80" value="Liga Pauper do Contestado"></div>' +
      '<div class="field"><label for="nlEt">Etapas</label><input id="nlEt" type="number" min="1" max="20" value="6"></div>' +
      '<div class="actions field wide"><button class="btn" type="submit">Criar liga</button><span class="hint" id="nlMsg" role="status">Você vira o organizador da liga.</span></div></form></div>';
    $("nlNome").focus();
    $("nlForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var b = this.querySelector(".btn"); b.disabled = true;
      PD.enviar({ action: "ligaCriar", nome: $("nlNome").value, etapas: $("nlEt").value })
        .then(function (r) { toast("Liga criada"); location.hash = "l=" + r.id; })
        .catch(function (err) { $("nlMsg").textContent = err.message; b.disabled = false; });
    });
  }

  /* =================== LIGA =================== */
  function abrir(id, silencioso) {
    if (!silencioso) app.innerHTML = '<p><a href="#" class="voltar-liga">← Ligas</a></p><p class="muted-box">Carregando liga…</p>';
    return PD.enviar({ action: "ligaVer", id: id }).then(function (r) {
      L = r; render();
    }).catch(function (e) { app.innerHTML = '<p><a href="#" class="voltar-liga">← Ligas</a></p><div class="muted-box">' + esc(e.message) + "</div>"; });
  }

  function render() {
    var enc = L.etapas.filter(function (e) { return e.status === "encerrado"; }).length;
    var abas = [["ranking", "🏆 Ranking geral"], ["etapas", "Etapas"], ["dxd", "Deck x Deck"], ["decks", "Decks e listas"]];
    if (L.organizador) abas.push(["org", "Organizar"]);
    app.innerHTML = '<section class="section"><p><a href="#" class="voltar-liga">← Ligas</a></p>' +
      '<div class="torhead"><div><span class="evtag">' + enc + " de " + L.etapas.length + ' etapas encerradas</span><h2 class="torname">' + esc(L.nome) + '</h2><p class="hint">org. ' + esc(L.criador) + " • " + plural(Object.keys(L.jogadores).length, "jogador", "jogadores") + "</p></div>" +
      '<button type="button" class="fbtn ghost" id="atualizar">↻ Atualizar</button></div>' +
      '<div class="scroller tabsbar" role="tablist">' + abas.map(function (a) { return '<button type="button" class="fbtn" role="tab" data-aba="' + a[0] + '" aria-pressed="' + (aba === a[0]) + '">' + a[1] + "</button>"; }).join("") + "</div>" +
      '<div id="painel"></div></section>';
    app.querySelector(".tabsbar").addEventListener("click", function (e) { var b = e.target.closest("[data-aba]"); if (b) { aba = b.dataset.aba; etapaAberta = null; render(); } });
    $("atualizar").addEventListener("click", function () { this.disabled = true; abrir(L.id, true); });
    if (aba === "org" && !L.organizador) aba = "ranking";
    if (window.Torneio) Torneio.parar();
    ({ ranking: painelRanking, etapas: painelEtapas, dxd: painelDxD, decks: painelDecks, org: painelOrg }[aba] || painelRanking)();
  }

  function painelRanking() {
    var p = $("painel"), g = L.geral.filter(function (x) { return x.v + x.d + x.e > 0; });
    if (!g.length) { p.innerHTML = '<div class="muted-box">O ranking aparece quando a primeira rodada de uma etapa tiver resultado. ' + (L.organizador ? "Vincule ou crie o torneio da etapa 1 em <b>Organizar</b>." : "") + "</div>"; return; }
    var lider = g[0], partidas = 0;
    L.etapas.forEach(function (e) { e.classificacao.forEach(function (c) { partidas += c.v + c.d + c.e; }); });
    var kpis = [[g.length, "jogadores pontuando"], [L.etapas.filter(function (e) { return e.status === "encerrado"; }).length + "/" + L.etapas.length, "etapas encerradas"], [Math.round(partidas / 2), "partidas"], [lider.pts, "pts do líder"]];
    p.innerHTML = '<section class="kpis liga-kpis">' + kpis.map(function (k) { return '<div class="kpi"><b>' + esc(k[0]) + "</b><span>" + k[1] + "</span></div>"; }).join("") + "</section>" +
      '<div class="chart campeao" style="margin:12px 0">🏆 Líder: <b>' + esc(lider.nick) + '</b> <span class="hint">' + lider.pts + " pts • " + lider.v + "-" + lider.d + "-" + lider.e + "</span></div>" +
      '<div class="matrix-wrap"><table class="matrix standings"><thead><tr><th>#</th><th class="rowh">Jogador</th><th>Pts</th><th>V-D-E</th>' +
      L.etapas.map(function (e) { return '<th title="' + esc(e.nome || "Etapa " + e.n) + '">E' + e.n + "</th>"; }).join("") +
      '<th title="Etapas vencidas">🏆</th><th title="Média de vitórias dos oponentes">OMW%</th><th title="Vitórias em jogos">GW%</th><th title="Vitórias em jogos dos oponentes">OGW%</th></tr></thead><tbody>' +
      g.map(function (c) {
        return '<tr class="' + (c.jogador === L.eu ? "eu" : "") + '"><td>' + c.pos + '</td><th class="rowh">' + esc(c.nick) + "</th><td><b>" + c.pts + "</b></td><td>" + c.v + "-" + c.d + "-" + c.e + "</td>" +
          c.etapas.map(function (pt, i) {
            if (pt === null) return '<td class="empty-c">·</td>';
            var cel = celula(i + 1, c.jogador);
            return '<td><button type="button" class="linkbtn ptbtn" data-ver="' + (i + 1) + "|" + esc(c.jogador) + '" title="' + esc(cel && cel.deck ? cel.deck : "Ver deck") + '">' + pt + "</button></td>";
          }).join("") +
          "<td>" + (c.titulos || "") + "</td><td>" + c.omw.toFixed(1) + "</td><td>" + c.gw.toFixed(1) + "</td><td>" + c.ogw.toFixed(1) + "</td></tr>";
      }).join("") + '</tbody></table></div><p class="chart-note">Soma dos pontos do suíço de todas as etapas (vitória 3, empate 1, bye 3; o top cut não soma). Desempates sobre todas as partidas da liga: OMW%, GW% e OGW% (mínimo 33%). Toque nos pontos de uma etapa para ver o deck e a lista.</p>';
    p.addEventListener("click", cliqueVer);
  }
  function cliqueVer(e) { var b = e.target.closest("[data-ver]"); if (!b) return; var x = b.dataset.ver.split("|"); verLista(+x[0], x.slice(1).join("|")); }

  function abrirEtapa(n) { aba = "etapas"; etapaAberta = n; render(); window.scrollTo({ top: app.offsetTop - 10, behavior: "smooth" }); }
  function painelEtapas() {
    var p = $("painel");
    var ab = etapaAberta && L.etapas[etapaAberta - 1];
    if (ab && ab.torneio && window.Torneio) {
      p.innerHTML = '<div id="torApp" class="tor-embed"></div>';
      Torneio.abrir($("torApp"), ab.torneio, function () { etapaAberta = null; abrir(L.id, true); });
      return;
    }
    etapaAberta = null;
    p.innerHTML = '<div class="liga-grid">' + L.etapas.map(function (e) {
      if (!e.torneio) return '<div class="chart etapa vazia"><span class="num">Etapa ' + e.n + '</span><h3>A definir</h3><p class="hint">' + (L.organizador ? 'Crie ou vincule o torneio em <button type="button" class="linkbtn" data-ir="org">Organizar</button>.' : "O organizador ainda não marcou esta etapa.") + "</p></div>";
      var top = e.classificacao.filter(function (c) { return c.v + c.d + c.e > 0; }).slice(0, 4);
      var sub = e.status === "andamento" ? "Rodada " + e.rodada + (e.rodadas ? " de " + e.rodadas : "") : STATUS[e.status] || "";
      return '<div class="chart etapa"><span class="num">Etapa ' + e.n + (e.data ? " • " + fmtDate(e.data) : "") + '</span><h3>' + esc(e.nome) + "</h3>" +
        (e.local ? '<p class="torlocal">📍 ' + esc(e.local) + "</p>" : "") +
        '<p class="hint"><span class="evtag ' + esc(e.status) + '">' + esc(sub) + "</span> " + plural(e.jogadores, "jogador", "jogadores") + "</p>" +
        (e.campeao ? '<p class="campeao-l">🏆 ' + esc(L.jogadores[e.campeao] || "?") + "</p>" : "") +
        (top.length ? '<ol class="mini-cls">' + top.map(function (c) { return '<li><button type="button" class="linkbtn" data-ver="' + e.n + "|" + esc(c.jogador) + '">' + esc(L.jogadores[c.jogador] || "?") + "</button><span>" + c.pts + " pts</span></li>"; }).join("") + "</ol>" : "") +
        '<div class="actions"><button type="button" class="' + (e.status === "inscricoes" || e.status === "andamento" || e.status === "top" ? "btn sm" : "fbtn") + '" data-etapa="' + e.n + '">' + (e.status === "inscricoes" ? "Inscrever-se" : e.status === "encerrado" ? "Ver etapa" : "Minha mesa e pareamentos") + "</button></div></div>";
    }).join("") + "</div>";
    p.addEventListener("click", function (ev) {
      var ir = ev.target.closest("[data-ir]"); if (ir) { aba = ir.dataset.ir; render(); return; }
      var et = ev.target.closest("[data-etapa]"); if (et) { abrirEtapa(+et.dataset.etapa); return; }
      cliqueVer(ev);
    });
  }

  /* ---------- Deck x Deck ---------- */
  function painelDxD() {
    var p = $("painel"), M = {}, tot = {}, fase = painelDxD.fase || "todas";
    var parts = (L.partidas || []).filter(function (x) { return fase === "todas" || x.fase === "suico"; });
    function nome(d) { return d || "Não informado"; }
    function soma(o, r) { o.n++; if (r === "W") o.v++; else if (r === "L") o.d++; else o.e++; }
    function cel(a, b) { M[a] = M[a] || {}; return (M[a][b] = M[a][b] || { v: 0, d: 0, e: 0, n: 0 }); }
    parts.forEach(function (x) {
      var a = nome(x.d1), b = nome(x.d2), r = x.v1 > x.v2 ? "W" : x.v1 < x.v2 ? "L" : "D";
      tot[a] = tot[a] || { v: 0, d: 0, e: 0, n: 0 }; tot[b] = tot[b] || { v: 0, d: 0, e: 0, n: 0 };
      if (a === b) { cel(a, a).n++; return; } // espelho: não conta para o % do deck
      soma(cel(a, b), r); soma(cel(b, a), r === "W" ? "L" : r === "L" ? "W" : "D");
      soma(tot[a], r); soma(tot[b], r === "W" ? "L" : r === "L" ? "W" : "D");
    });
    var decks = Object.keys(tot).sort(function (a, b) { return tot[b].n - tot[a].n || a.localeCompare(b); });
    var seg = '<div class="seg dxdseg" role="group" aria-label="Partidas consideradas"><button type="button" data-fase="todas" aria-pressed="' + (fase === "todas") + '">Suíço + top cut</button><button type="button" data-fase="suico" aria-pressed="' + (fase === "suico") + '">Só suíço</button></div>';
    var nota = (L.partidasOcultas ? '<p class="chart-note">' + plural(L.partidasOcultas, "partida de etapa em andamento fica", "partidas de etapas em andamento ficam") + " de fora até a etapa terminar (os decks ainda estão ocultos).</p>" : "");
    if (!decks.length) { p.innerHTML = seg + '<div class="muted-box">O Deck x Deck aparece quando uma etapa terminar (os decks ficam ocultos durante a etapa).</div>' + nota; ligarSeg(); return; }
    function pctTxt(o) { return o.n ? Math.round((o.v + o.e / 2) / o.n * 100) : null; }
    function cor(pc) { return "color-mix(in srgb, var(--g) " + pc + "%, var(--accent))"; }
    var barras = decks.map(function (d) {
      var o = tot[d], pc = pctTxt(o);
      if (pc === null) return "";
      return '<div class="wr-row"><span class="wr-name">' + esc(d) + '</span><span class="wr-track"><i style="width:' + (o.v / o.n * 100) + '%;background:var(--g)"></i><i style="width:' + (o.e / o.n * 100) + '%;background:var(--tie)"></i><i style="width:' + (o.d / o.n * 100) + '%;background:var(--accent)"></i></span><span class="wr-num"><b>' + pc + "%</b><small>" + o.v + "-" + o.d + "-" + o.e + "</small></span></div>";
    }).join("");
    var tabela = '<div class="matrix-wrap"><table class="matrix dxd"><thead><tr><th class="rowh">Deck ↓ contra →</th>' + decks.map(function (d) { return '<th title="' + esc(d) + '"><span>' + esc(d) + "</span></th>"; }).join("") + '<th class="tot">Total</th></tr></thead><tbody>' +
      decks.map(function (a) {
        return '<tr><th class="rowh">' + esc(a) + "</th>" + decks.map(function (b) {
          var o = (M[a] || {})[b];
          if (!o || !o.n) return '<td class="empty-c">·</td>';
          if (a === b) return '<td class="mirror" title="Espelho">=<small>' + plural(o.n, "partida", "partidas") + "</small></td>";
          var pc = pctTxt(o);
          return '<td style="background:' + cor(pc) + ';color:#fff" title="' + esc(a) + " x " + esc(b) + ": " + o.v + "-" + o.d + "-" + o.e + '">' + pc + "%<small>" + o.v + "-" + o.d + "-" + o.e + "</small></td>";
        }).join("") + '<td class="tot">' + (pctTxt(tot[a]) === null ? "—" : pctTxt(tot[a]) + "%") + "<small>" + plural(tot[a].n, "partida", "partidas") + "</small></td></tr>";
      }).join("") + "</tbody></table></div>";
    p.innerHTML = seg + '<article class="chart" style="margin:12px 0"><h3 class="mh">Desempenho por deck</h3>' + barras + '<div class="legend-mini"><span><i class="sw" style="background:var(--g)"></i> Vitória</span><span><i class="sw" style="background:var(--tie)"></i> Empate</span><span><i class="sw" style="background:var(--accent)"></i> Derrota</span></div></article>' +
      tabela + '<p class="chart-note">Cada célula é o % de vitórias do deck da linha contra o deck da coluna (empate vale meia vitória), com V-D-E embaixo. Espelhos não entram no %. Byes não contam.</p>' + nota;
    ligarSeg();
    function ligarSeg() { p.querySelector(".dxdseg").addEventListener("click", function (e) { var b = e.target.closest("[data-fase]"); if (b) { painelDxD.fase = b.dataset.fase; painelDxD(); } }); }
  }

  function painelDecks() {
    var p = $("painel");
    var ordem = L.geral.map(function (x) { return x.jogador; });
    Object.keys(L.jogadores).forEach(function (k) { if (ordem.indexOf(k) < 0) ordem.push(k); });
    var usadas = L.etapas.filter(function (e) { return e.torneio; });
    if (!usadas.length || !ordem.length) { p.innerHTML = '<div class="muted-box">Os decks aparecem quando houver jogadores inscritos nas etapas.</div>'; return; }
    // metagame da liga: decks por inscrição (só os visíveis)
    var meta = {}, total = 0, ocultos = 0;
    usadas.forEach(function (e) { e.classificacao.forEach(function (c) { if (c.oculto) { ocultos++; return; } var d = c.deck || "Não informado"; meta[d] = (meta[d] || 0) + 1; total++; }); });
    var metaL = Object.keys(meta).map(function (k) { return [k, meta[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); });
    var max = metaL.length ? metaL[0][1] : 1;
    var minha = usadas.some(function (e) { return e.classificacao.some(function (c) { return c.jogador === L.eu && c.editar && !c.lista; }); });
    p.innerHTML = (minha ? '<div class="banner" style="margin-bottom:12px">Falta a sua lista em alguma etapa: toque no seu deck na tabela e em <b>Editar lista</b>.</div>' : "") +
      '<div class="matrix-wrap"><table class="matrix standings decks-liga"><thead><tr><th class="rowh">Jogador</th>' + usadas.map(function (e) { return '<th title="' + esc(e.nome) + '">Etapa ' + e.n + "</th>"; }).join("") + "</tr></thead><tbody>" +
      ordem.map(function (j) {
        return '<tr class="' + (j === L.eu ? "eu" : "") + '"><th class="rowh">' + esc(L.jogadores[j]) + "</th>" + usadas.map(function (e) {
          var c = celula(e.n, j);
          if (!c) return '<td class="empty-c">·</td>';
          if (c.oculto) return '<td title="O deck aparece quando a etapa terminar">🔒</td>';
          return '<td><button type="button" class="linkbtn" data-ver="' + e.n + "|" + esc(j) + '">' + esc(c.deck || "—") + "</button>" + (c.lista ? "" : "<small>sem lista</small>") + "</td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>" +
      (metaL.length ? '<article class="chart" style="margin-top:14px"><h3 class="mh">Metagame da liga</h3>' + metaL.map(function (m) {
        return '<div class="wr-row"><span class="wr-name">' + esc(m[0]) + '</span><span class="wr-track"><i style="width:' + (m[1] / max * 100) + '%;background:var(--accent)"></i></span><span class="wr-num"><b>' + Math.round(m[1] / total * 100) + "%</b><small>" + plural(m[1], "vez", "vezes") + "</small></span></div>";
      }).join("") + (ocultos ? '<p class="chart-note">' + plural(ocultos, "deck ainda oculto", "decks ainda ocultos") + " (etapa em andamento).</p>" : "") + "</article>" : "") +
      '<p class="chart-note">Toque num deck para ver a lista com as cartas (Scryfall). O deck de cada jogador fica oculto para os outros até a etapa terminar.</p>';
    p.addEventListener("click", cliqueVer);
  }

  function painelOrg() {
    var p = $("painel");
    var livres = L.livres.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.nome) + " — " + fmtDate(t.data) + " (" + esc(STATUS[t.status] || t.status) + ")</option>"; }).join("");
    p.innerHTML = '<div class="chart"><h3 class="mh">Etapas</h3><p class="hint">Crie o torneio de cada etapa por aqui. Ele abre na aba <b>Etapas</b>, onde os jogadores se inscrevem e reportam as mesas, e você conduz as rodadas.</p><ul class="org-etapas">' +
      L.etapas.map(function (e) {
        if (e.torneio) return '<li><b>Etapa ' + e.n + '</b><span>' + esc(e.nome) + ' <span class="evtag ' + esc(e.status) + '">' + esc(STATUS[e.status] || "") + '</span></span><span class="actions"><button type="button" class="fbtn" data-etapa="' + e.n + '">Abrir</button><button type="button" class="fbtn ghost danger" data-desv="' + e.n + '">Desvincular</button></span></li>';
        return '<li><b>Etapa ' + e.n + '</b><span class="hint">sem torneio</span><span class="actions"><button type="button" class="fbtn" data-criar="' + e.n + '">+ Criar torneio</button>' + (livres ? '<select data-vinc="' + e.n + '" aria-label="Vincular torneio existente"><option value="">Vincular existente…</option>' + livres + "</select>" : "") + '</span><form class="mform criar-et" data-form="' + e.n + '" hidden>' +
          '<div class="field"><label>Data</label><input type="date" name="data" value="' + hoje() + '"></div>' +
          '<div class="field"><label>Local (loja)</label><input name="local" maxlength="80" placeholder="Ex.: loja do grupo"></div>' +
          '<div class="field"><label>Rodadas do suíço</label><select name="rodadas"><option value="0">Automático</option>' + [2, 3, 4, 5, 6, 7, 8].map(function (n) { return "<option>" + n + "</option>"; }).join("") + "</select></div>" +
          '<div class="field"><label>Top cut</label><select name="top"><option value="0">Sem top</option><option value="2">Top 2</option><option value="4">Top 4</option><option value="8">Top 8</option></select></div>' +
          '<div class="field"><label>Minutos por rodada</label><input type="number" name="tempo" min="10" max="120" value="50"></div>' +
          '<div class="actions field wide"><button class="btn sm" type="submit">Criar etapa ' + e.n + "</button></div></form></li>";
      }).join("") + "</ul></div>" +
      '<div class="chart" style="margin-top:14px"><h3 class="mh">Dados da liga</h3><form class="mform" id="edLiga" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))">' +
      '<div class="field wide"><label for="edNome">Nome</label><input id="edNome" maxlength="80" value="' + esc(L.nome) + '"></div>' +
      '<div class="field"><label for="edEt">Etapas</label><input id="edEt" type="number" min="1" max="20" value="' + L.etapas.length + '"></div>' +
      '<div class="actions field wide"><button class="btn sm" type="submit">Salvar</button><button type="button" class="fbtn ghost" id="linkLiga">Copiar link da liga</button><button type="button" class="fbtn ghost danger" id="apagarLiga">Apagar liga</button></div></form>' +
      '<p class="chart-note">Apagar a liga não apaga os torneios das etapas.</p></div>';

    function enviar(body, ok, btn) {
      if (btn) btn.disabled = true;
      return PD.enviar(body).then(function (r) { toast(ok); return abrir(L.id, true).then(function () { return r; }); })
        .catch(function (err) { toast(err.message); if (btn) btn.disabled = false; });
    }
    p.addEventListener("click", function (ev) {
      var et = ev.target.closest("[data-etapa]"); if (et) { abrirEtapa(+et.dataset.etapa); return; }
      var c = ev.target.closest("[data-criar]");
      if (c) { var f = p.querySelector('[data-form="' + c.dataset.criar + '"]'); f.hidden = !f.hidden; return; }
      var d = ev.target.closest("[data-desv]");
      if (d) { if (!armar(d, "Confirmar?")) return; enviar({ action: "ligaVincular", id: L.id, etapa: +d.dataset.desv, torneio: "" }, "Etapa desvinculada", d); return; }
      if (ev.target.id === "linkLiga") { var url = location.href; (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast("Link copiado!"); }, function () { toast(url); }); return; }
      if (ev.target.id === "apagarLiga") {
        var b = ev.target; if (!armar(b, "Toque de novo para apagar")) return;
        b.disabled = true;
        PD.enviar({ action: "ligaApagar", id: L.id }).then(function () { toast("Liga apagada"); location.hash = ""; }).catch(function (err) { toast(err.message); b.disabled = false; });
      }
    });
    p.addEventListener("change", function (ev) {
      var s = ev.target.closest("[data-vinc]"); if (!s || !s.value) return;
      enviar({ action: "ligaVincular", id: L.id, etapa: +s.dataset.vinc, torneio: s.value }, "Torneio vinculado à etapa " + s.dataset.vinc, s);
    });
    p.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var f = ev.target;
      if (f.id === "edLiga") { enviar({ action: "ligaEditar", id: L.id, nome: $("edNome").value, etapas: $("edEt").value }, "Liga salva", f.querySelector(".btn")); return; }
      if (f.dataset.form) {
        var n = +f.dataset.form;
        enviar({ action: "ligaCriarEtapa", id: L.id, etapa: n, data: f.data.value, local: f.local.value, rodadas: f.rodadas.value, top: f.top.value, tempo: f.tempo.value }, "Etapa " + n + " criada — os jogadores já podem se inscrever", f.querySelector(".btn")).then(function (r) { if (r) abrirEtapa(n); });
      }
    });
  }

  app.addEventListener("click", function (e) { var v = e.target.closest(".voltar-liga"); if (v) { e.preventDefault(); location.hash = ""; } });

  /* =================== início =================== */
  if (!PD.temPlanilha) { app.innerHTML = '<div class="muted-box">A liga precisa da planilha configurada (assets/config.js).</div>'; return; }
  PD.carregar().then(function (d) { DECKS = d.arquetipos; DeckPicker.dados(DECKS); rota(); }).catch(function () { DECKS = []; DeckPicker.dados((window.PAUPER || {}).arquetipos || []); rota(); });
})();
