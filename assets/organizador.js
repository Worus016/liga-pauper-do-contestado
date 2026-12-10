/*
 * Torneios no estilo do Companion: inscrição com deck, pareamento suíço,
 * cronômetro, resultados pelos jogadores, classificação e top cut.
 */
(function () {
  "use strict";
  var PD = window.PauperDados;
  var app = document.getElementById("app");
  var STATUS = { inscricoes: "Inscrições abertas", andamento: "Em andamento", top: "Top cut", encerrado: "Encerrado" };
  var PLACARES = [[2, 0, 0], [2, 1, 0], [1, 1, 1], [1, 2, 0], [0, 2, 0]];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function fmtDate(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : iso; }
  function hoje() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2400); }
  function armar(btn, txt) {
    if (btn.dataset.armed) return true;
    var orig = btn.textContent; btn.dataset.armed = "1"; btn.textContent = txt || "Confirmar?";
    setTimeout(function () { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = orig; } }, 3000);
    return false;
  }

  var DECKS = [];       // arquétipos para o seletor de deck
  var LOJAS = [];       // locais já usados (sugestões no campo)
  var T = null;         // torneio aberto
  var aba = "mesa";     // aba do torneio
  var rodadaVista = 0;  // rodada nos pareamentos
  var offset = 0;       // diferença entre o relógio do servidor e o deste aparelho
  var timerId = null, refreshId = null;

  function deckSelect(id, atual) {
    var achou = false;
    var html = '<select id="' + id + '"><option value="">Escolha seu deck…</option>' + DECKS.map(function (a) {
      return '<optgroup label="' + esc(a.nome) + '">' + a.decks.map(function (d) {
        if (d.nome === atual) achou = true;
        return "<option" + (d.nome === atual ? " selected" : "") + ">" + esc(d.nome) + "</option>";
      }).join("") + "</optgroup>";
    }).join("");
    if (atual && !achou) html += "<option selected>" + esc(atual) + "</option>";
    return html + "</select>";
  }

  /* =================== LISTA =================== */
  function rota() {
    clearInterval(refreshId); clearInterval(timerId);
    var id = new URLSearchParams(location.hash.replace(/^#/, "")).get("t");
    if (id) abrirTorneio(id); else lista();
  }
  window.addEventListener("hashchange", rota);

  function lista() {
    T = null;
    document.body.classList.remove("det");
    app.innerHTML = '<section class="kpirow" id="torKpis"></section><div class="actions" style="margin:6px 0 4px"><button class="btn" type="button" id="novoBtn">+ Criar torneio</button></div><div id="torLista"><p class="muted-box">Carregando…</p></div>';
    $("novoBtn").addEventListener("click", formCriar);
    PD.enviar({ action: "torListar" }).then(function (r) {
      LOJAS = []; r.torneios.forEach(function (t) { if (t.local && LOJAS.indexOf(t.local) < 0) LOJAS.push(t.local); });
      var grupos = [["Acontecendo agora", ["andamento", "top"]], ["Inscrições abertas", ["inscricoes"]], ["Encerrados", ["encerrado"]]];
      var conta = function (sts) { return r.torneios.filter(function (t) { return sts.indexOf(t.status) > -1; }).length; };
      var meus = r.torneios.filter(function (t) { return t.inscrito; }).length;
      $("torKpis").innerHTML = [[conta(["andamento", "top"]), "acontecendo agora"], [conta(["inscricoes"]), "com inscrições abertas"], [conta(["encerrado"]), "encerrados"], [meus, "com você inscrito"]]
        .map(function (k) { return '<div class="kpi2"><b>' + k[0] + "</b><span>" + k[1] + "</span></div>"; }).join("");
      var html = grupos.map(function (g) {
        var ts = r.torneios.filter(function (t) { return g[1].indexOf(t.status) > -1; });
        if (!ts.length) return "";
        return '<article class="panel" style="margin-top:12px"><header><h2>' + g[0] + " <span>" + ts.length + '</span></h2></header><ul class="evlist torlist">' + ts.map(function (t) {
          var info = t.status === "andamento" ? "Rodada " + t.rodada + " de " + t.rodadas : t.status === "top" ? "Top cut" : plural(t.jogadores, "jogador", "jogadores");
          return '<li><a class="evitem" href="#t=' + esc(t.id) + '"><span class="evtag ' + t.status + '">' + STATUS[t.status] + '</span><span class="evname">' + esc(t.nome) +
            '<small class="evloc">' + (t.local ? "📍 " + esc(t.local) + " • " : "") + info + " • org. " + esc(t.criador) + (t.inscrito ? " • ✓ inscrito" : "") + '</small></span><span class="evdate">' + fmtDate(t.data) + "</span></a></li>";
        }).join("") + "</ul></article>";
      }).join("");
      $("torLista").innerHTML = html || '<div class="panel" style="margin-top:12px"><p class="vazio">Nenhum torneio ainda. Crie o primeiro!</p></div>';
    }).catch(function (e) { $("torLista").innerHTML = '<div class="muted-box">' + esc(e.message) + "</div>"; });
  }

  function formCriar() {
    document.body.classList.add("det");
    app.innerHTML = '<section class="section"><p><a href="#" class="voltar">← Torneios</a></p><div class="sec-head"><h2>Novo torneio</h2></div>' +
      '<form class="chart mform" id="criarForm">' +
      '<div class="field wide"><label for="cNome">Nome</label><input id="cNome" required maxlength="80" placeholder="Ex.: Liga de Pauper — Dezembro"></div>' +
      '<div class="field wide"><label for="cLocal">Local do evento (loja)</label><input id="cLocal" maxlength="80" list="lojasList" placeholder="Ex.: Citadel Hobby Store — Chapecó" autocomplete="off"><datalist id="lojasList">' + LOJAS.map(function (l) { return '<option value="' + esc(l) + '">'; }).join("") + "</datalist></div>" +
      '<div class="field"><label for="cData">Data</label><input id="cData" type="date" value="' + hoje() + '"></div>' +
      '<div class="field"><label for="cTempo">Tempo por rodada (min)</label><input id="cTempo" type="number" min="10" max="120" value="50"></div>' +
      '<div class="field"><label for="cRod">Rodadas do suíço</label><select id="cRod"><option value="0">Automático (pelo nº de jogadores)</option>' + [1, 2, 3, 4, 5, 6, 7, 8].map(function (n) { return '<option value="' + n + '">' + n + "</option>"; }).join("") + "</select></div>" +
      '<div class="field"><label for="cTop">Eliminatória no final</label><select id="cTop"><option value="0">Sem top (só suíço)</option><option value="2">Final (top 2)</option><option value="4">Top 4</option><option value="8" selected>Top 8</option></select></div>' +
      '<div class="field wide"><label class="chk"><input type="checkbox" id="cPart" checked> Também vou jogar</label></div>' +
      '<div class="field wide" id="cDeckBox"><label for="cDeck">Meu deck</label>' + deckSelect("cDeck", "") + "</div>" +
      '<div class="actions"><button class="btn" type="submit">Criar torneio</button><span class="hint" id="cMsg"></span></div></form></section>';
    $("cPart").addEventListener("change", function () { $("cDeckBox").hidden = !this.checked; });
    $("criarForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = this.querySelector(".btn"); btn.disabled = true; $("cMsg").textContent = "Criando…";
      PD.enviar({ action: "torCriar", nome: $("cNome").value, local: $("cLocal").value, data: $("cData").value, tempo: $("cTempo").value, rodadas: $("cRod").value, top: $("cTop").value, participar: $("cPart").checked, deck: $("cDeck").value })
        .then(function (r) { toast("Torneio criado — divulgue o link para os jogadores se inscreverem"); location.hash = "t=" + r.id; })
        .catch(function (err) { $("cMsg").textContent = err.message; btn.disabled = false; });
    });
  }

  /* =================== TORNEIO =================== */
  function abrirTorneio(id, silencioso) {
    document.body.classList.add("det");
    if (!silencioso) app.innerHTML = '<p class="muted-box">Carregando torneio…</p>';
    return PD.enviar({ action: "torVer", id: id }).then(function (t) {
      var mudouRodada = !T || T.id !== t.id || T.rodada !== t.rodada;
      T = t; offset = t.agora - Date.now();
      if (mudouRodada) rodadaVista = t.rodada;
      if (!silencioso && t.status === "inscricoes" && !t.eu) aba = "mesa";
      if (!silencioso && t.status === "encerrado") aba = "res";
      render();
      clearInterval(refreshId);
      if (t.status !== "encerrado") refreshId = setInterval(function () { if (!document.hidden && !bloqueioRefresh()) abrirTorneio(T.id, true); }, 15000);
    }).catch(function (e) { app.innerHTML = '<p><a href="#" class="voltar">← Torneios</a></p><div class="muted-box">' + esc(e.message) + "</div>"; });
  }
  // não recarrega enquanto alguém digita
  function bloqueioRefresh() { var a = document.activeElement; return a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && app.contains(a); }

  function rodadaNome(r) {
    var m = T.mesas.find(function (x) { return x.rodada === r; });
    if (m && m.fase !== "suico") return { quartas: "Quartas", semi: "Semi", final: "Final" }[m.fase];
    return "Rodada " + r;
  }

  function render() {
    var t = T;
    var sub = t.status === "andamento" ? "Rodada " + t.rodada + " de " + t.rodadas + " • suíço" : t.status === "top" ? t.faseNome : t.status === "inscricoes" ? plural(t.inscritos.length, "jogador inscrito", "jogadores inscritos") : "Encerrado • " + plural(t.inscritos.length, "jogador", "jogadores");
    var abas = [["mesa", t.status === "inscricoes" ? "Inscrição" : "Minha mesa"], ["pares", "Pareamentos"], ["class", "Classificação"], ["jog", "Jogadores"]];
    // resumo com gráficos: no fim do torneio (ou antes, só para o organizador)
    if (t.status === "encerrado" || (t.organizador && t.status !== "inscricoes")) abas.splice(t.status === "encerrado" ? 0 : 3, 0, ["res", "📊 Resumo"]);
    if (t.organizador) abas.push(["org", "Organizar"]);
    if (t.status === "inscricoes" && aba === "pares") aba = "mesa";
    app.innerHTML = '<section class="section"><p><a href="#" class="voltar">← Torneios</a></p>' +
      '<div class="torhead"><div><span class="evtag ' + t.status + '">' + STATUS[t.status] + '</span><h2 class="torname">' + esc(t.nome) + "</h2>" + (t.local ? '<p class="torlocal">📍 ' + esc(t.local) + "</p>" : "") + '<p class="hint">' + fmtDate(t.data) + " • org. " + esc(t.criador) + " • " + esc(sub) + "</p></div>" +
      ((t.status === "andamento" || t.status === "top") ? '<div class="timer" id="timer" aria-live="off"><b>--:--</b><small>' + esc(rodadaNome(t.rodada)) + "</small></div>" : "") + "</div>" +
      '<div class="scroller tabsbar" role="tablist">' + abas.map(function (a) { return '<button type="button" class="fbtn" role="tab" data-aba="' + a[0] + '" aria-pressed="' + (aba === a[0]) + '">' + a[1] + "</button>"; }).join("") + "</div>" +
      '<div id="painel"></div></section>';
    app.querySelector(".tabsbar").addEventListener("click", function (e) { var b = e.target.closest("[data-aba]"); if (b) { aba = b.dataset.aba; render(); } });
    ({ mesa: painelMesa, pares: painelPares, class: painelClass, jog: painelJog, org: painelOrg, res: painelResumo }[aba] || painelMesa)();
    iniciarTimer();
  }

  function iniciarTimer() {
    clearInterval(timerId);
    var el = $("timer"); if (!el) return;
    function tick() {
      var fim = T.inicio_rodada + T.tempo * 60000, resta = fim - (Date.now() + offset);
      var neg = resta < 0, s = Math.floor(Math.abs(resta) / 1000);
      el.querySelector("b").textContent = (neg ? "+" : "") + String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
      el.classList.toggle("over", neg);
      el.classList.toggle("last", !neg && resta < 5 * 60000);
    }
    tick(); timerId = setInterval(tick, 1000);
  }

  /* ---------- Minha mesa / inscrição ---------- */
  function painelMesa() {
    var t = T, p = $("painel"), eu = t.eu;
    if (t.status === "inscricoes") {
      p.innerHTML = '<div class="chart">' + (eu
        ? '<h3 class="mh">✓ Você está inscrito</h3><div class="mform" style="grid-template-columns:1fr"><div class="field"><label for="iDeck">Seu deck</label>' + deckSelect("iDeck", eu.deck) + '</div>' + '<div class="field"><label for="iLista">Lista (opcional — aparece na Liga e para os outros só depois do torneio)</label><textarea id="iLista" rows="7" maxlength="6000" placeholder="4 Spellstutter Sprite&#10;4 Counterspell&#10;…&#10;&#10;Sideboard&#10;3 Hydroblast">' + esc(eu.lista || "") + '</textarea></div>' + '<div class="actions"><button class="btn sm" type="button" id="iSalvar">Salvar deck</button><button class="fbtn ghost danger" type="button" id="iSair">Sair do torneio</button></div></div>'
        : '<h3 class="mh">Inscreva-se</h3><p class="hint">Escolha o deck que vai jogar. O deck só aparece para os outros jogadores depois do torneio.</p><div class="mform" style="grid-template-columns:1fr"><div class="field"><label for="iDeck">Deck</label>' + deckSelect("iDeck", "") + '</div>' + '<div class="field"><label for="iLista">Lista (opcional — aparece na Liga e para os outros só depois do torneio)</label><textarea id="iLista" rows="7" maxlength="6000" placeholder="4 Spellstutter Sprite&#10;4 Counterspell&#10;…&#10;&#10;Sideboard&#10;3 Hydroblast">' + esc("") + '</textarea></div>' + '<div class="actions"><button class="btn" type="button" id="iSalvar">Inscrever-me</button></div></div>') +
        '<p class="hint" style="margin-top:12px">Aguardando o organizador iniciar a rodada 1.</p></div>';
      $("iSalvar").addEventListener("click", function () {
        var b = this; b.disabled = true;
        PD.enviar({ action: "torInscrever", id: t.id, deck: $("iDeck").value, lista: $("iLista").value }).then(function () { toast(eu ? "Deck atualizado" : "Inscrição feita!"); return abrirTorneio(t.id, true); })
          .catch(function (e) { toast(e.message); b.disabled = false; });
      });
      var sair = $("iSair");
      if (sair) sair.addEventListener("click", function () { if (!armar(sair, "Toque de novo para sair")) return; PD.enviar({ action: "torSair", id: t.id }).then(function () { toast("Você saiu do torneio"); abrirTorneio(t.id, true); }).catch(function (e) { toast(e.message); }); });
      return;
    }
    if (!eu) { p.innerHTML = '<div class="muted-box">Você não está inscrito neste torneio. Acompanhe pelos <b>Pareamentos</b> e pela <b>Classificação</b>.</div>'; return; }
    var minha = t.mesas.find(function (m) { return m.rodada === t.rodada && (m.j1 === eu.id || m.j2 === eu.id); });
    var cls = t.classificacao.find(function (c) { return c.id === eu.id; }) || {};
    var resumo = '<p class="hint" style="margin:10px 0 0">Você: <b>' + (cls.pts || 0) + " pts</b> (" + (cls.v || 0) + "-" + (cls.d || 0) + "-" + (cls.e || 0) + ") • " + (cls.pos ? cls.pos + "º lugar" : "") + " • deck: " + esc(eu.deck || "—") + "</p>";
    if (t.status === "encerrado") { p.innerHTML = '<div class="chart"><h3 class="mh">Torneio encerrado</h3>' + resumo + "</div>"; return; }
    if (eu.drop) { p.innerHTML = '<div class="chart"><h3 class="mh">Você deu drop na rodada ' + eu.drop + "</h3>" + resumo + "</div>"; return; }
    if (!minha) { p.innerHTML = '<div class="chart"><h3 class="mh">Sem mesa nesta fase</h3><p class="hint">Você não está no ' + esc(t.faseNome || "top") + ". Acompanhe pelos pareamentos.</p>" + resumo + "</div>"; return; }
    if (!minha.j2) { p.innerHTML = '<div class="chart mesa-card"><span class="num">' + esc(rodadaNome(minha.rodada)) + '</span><h3 class="mh">Bye nesta rodada</h3><p class="hint">Conta como vitória 2-0. Aguarde a próxima rodada.</p>' + resumo + "</div>"; return; }
    var souJ1 = minha.j1 === eu.id, op = souJ1 ? minha.n2 : minha.n1;
    var mv = souJ1 ? minha.v1 : minha.v2, ov = souJ1 ? minha.v2 : minha.v1;
    var rep = minha.status === "reportada";
    var top = minha.fase !== "suico";
    p.innerHTML = '<div class="chart mesa-card"><span class="num">' + esc(rodadaNome(minha.rodada)) + " • Mesa " + minha.mesa + '</span><div class="vs"><b>Você</b><span>vs</span><b>' + esc(op) + "</b></div>" +
      (rep ? '<p class="res-ok">Resultado: <b>' + mv + "-" + ov + (minha.e ? "-" + minha.e : "") + "</b> " + (mv > ov ? "(vitória)" : mv < ov ? "(derrota)" : "(empate)") + ' <small>• reportado por ' + esc(minha.reportado_por) + "</small></p>" : '<p class="hint">Ao terminar, um dos dois reporta o resultado (do seu ponto de vista):</p>') +
      '<div class="seg rep">' + PLACARES.filter(function (x) { return !(top && x[0] === x[1]); }).map(function (x) {
        var cls2 = x[0] > x[1] ? "W" : x[0] < x[1] ? "L" : "D", on = rep && x[0] === mv && x[1] === ov;
        return '<button type="button" class="' + cls2 + '" data-p="' + x.join(",") + '" aria-pressed="' + on + '">' + (x[0] === x[1] ? "Empate" : x[0] + "-" + x[1]) + "<small>" + (cls2 === "W" ? "Vitória" : cls2 === "L" ? "Derrota" : "1-1") + "</small></button>";
      }).join("") + "</div>" + resumo +
      (t.status === "andamento" ? '<div class="actions" style="margin-top:12px"><button type="button" class="fbtn ghost danger" id="dropBtn">Dar drop</button></div>' : "") + "</div>";
    p.querySelector(".rep").addEventListener("click", function (e) {
      var b = e.target.closest("[data-p]"); if (!b) return;
      var x = b.dataset.p.split(",").map(Number);
      reportar(minha, souJ1 ? x[0] : x[1], souJ1 ? x[1] : x[0], x[2], b);
    });
    var drop = $("dropBtn");
    if (drop) drop.addEventListener("click", function () {
      if (!armar(drop, "Toque de novo: sair das próximas rodadas")) return;
      PD.enviar({ action: "torSair", id: t.id }).then(function () { toast("Drop registrado"); abrirTorneio(t.id, true); }).catch(function (e) { toast(e.message); });
    });
  }

  function reportar(m, v1, v2, e, btn) {
    if (btn) btn.disabled = true;
    PD.enviar({ action: "torReportar", id: T.id, mesa: m.id, v1: v1, v2: v2, e: e }).then(function () { toast("Resultado registrado"); return abrirTorneio(T.id, true); })
      .catch(function (err) { toast(err.message); if (btn) btn.disabled = false; });
  }

  /* ---------- Pareamentos ---------- */
  function painelPares() {
    var t = T, p = $("painel");
    var rods = []; t.mesas.forEach(function (m) { if (rods.indexOf(m.rodada) < 0) rods.push(m.rodada); });
    if (!rods.length) { p.innerHTML = '<div class="muted-box">Os pareamentos aparecem quando o torneio começar.</div>'; return; }
    if (rods.indexOf(rodadaVista) < 0) rodadaVista = rods[rods.length - 1];
    var mesas = t.mesas.filter(function (m) { return m.rodada === rodadaVista; });
    var faltam = mesas.filter(function (m) { return m.status !== "reportada"; }).length;
    var euId = t.eu && t.eu.id;
    var podeAjustar = t.organizador && t.status === "andamento" && rodadaVista === t.rodada;
    var naRodada = [];
    if (podeAjustar) mesas.forEach(function (m) { naRodada.push({ id: m.j1, n: m.n1 }); if (m.j2) naRodada.push({ id: m.j2, n: m.n2 }); });
    naRodada.sort(function (a, b) { return a.n.localeCompare(b.n); });
    var opts = naRodada.map(function (j) { return '<option value="' + esc(j.id) + '">' + esc(j.n) + "</option>"; }).join("");
    var ajuste = podeAjustar ? '<div class="chart ajuste"><h3 class="mh">Ajustar pareamento</h3><p class="hint" style="margin:0 0 8px">Coloque dois jogadores frente a frente. Os antigos oponentes deles passam a jogar entre si (ou um fica com o bye). Só mesas sem resultado.</p>' +
      '<div class="saverow"><select id="pmX"><option value="">Jogador…</option>' + opts + '</select><span class="vsx">x</span><select id="pmY"><option value="">Jogador…</option>' + opts + '</select><button type="button" class="btn sm" id="pmBtn">Parear</button></div></div>' : "";
    p.innerHTML = '<div class="scroller" id="rodBtns" style="margin-bottom:10px">' + rods.map(function (r) { return '<button type="button" class="fbtn" data-r="' + r + '" aria-pressed="' + (r === rodadaVista) + '">' + esc(rodadaNome(r)) + "</button>"; }).join("") + "</div>" + ajuste +
      '<div class="chart"><p class="hint" style="margin:0 0 8px">' + (faltam ? plural(faltam, "mesa sem resultado", "mesas sem resultado") : "Todos os resultados registrados ✓") + (t.organizador ? " • toque numa mesa para corrigir" : "") + "</p>" +
      '<ul class="mesas">' + mesas.map(function (m) {
        var minha = euId && (m.j1 === euId || m.j2 === euId);
        var r = m.status === "reportada";
        return '<li class="mesa' + (minha ? " minha" : "") + (r ? "" : " aberta") + '" data-m="' + esc(m.id) + '"><span class="mnum">' + m.mesa + '</span><span class="mj' + (r && m.v1 > m.v2 ? " venc" : "") + '">' + esc(m.n1) + '</span><span class="mpl">' + (m.j2 ? (r ? m.v1 + " - " + m.v2 + (m.e ? " - " + m.e : "") : "vs") : "BYE") + '</span><span class="mj r' + (r && m.v2 > m.v1 ? " venc" : "") + '">' + esc(m.n2 || "") + "</span></li>" +
          (t.organizador && m.j2 ? '<li class="mesa-edit" data-ed="' + esc(m.id) + '" hidden><div class="seg rep sm">' + PLACARES.filter(function (x) { return !(m.fase !== "suico" && x[0] === x[1]); }).map(function (x) { return '<button type="button" data-p="' + x.join(",") + '">' + (x[0] === x[1] ? "Empate" : x[0] + "-" + x[1]) + "</button>"; }).join("") + "</div>" +
            (r ? '<button type="button" class="linkbtn limpar" data-limpar="' + esc(m.id) + '">Limpar resultado</button>' : "") + "</li>" : "");
      }).join("") + "</ul></div>";
    $("rodBtns").addEventListener("click", function (e) { var b = e.target.closest("[data-r]"); if (b) { rodadaVista = +b.dataset.r; painelPares(); } });
    var pmBtn = $("pmBtn");
    if (pmBtn) pmBtn.addEventListener("click", function () {
      var x = $("pmX").value, y = $("pmY").value;
      if (!x || !y || x === y) { toast("Escolha dois jogadores diferentes"); return; }
      pmBtn.disabled = true;
      PD.enviar({ action: "torParearManual", id: t.id, x: x, y: y }).then(function () { toast("Pareamento ajustado"); return abrirTorneio(t.id, true); })
        .catch(function (err) { toast(err.message); pmBtn.disabled = false; });
    });
    if (t.organizador) p.querySelector(".mesas").addEventListener("click", function (e) {
      var lp = e.target.closest("[data-limpar]");
      if (lp) {
        lp.disabled = true;
        PD.enviar({ action: "torReportar", id: t.id, mesa: lp.dataset.limpar, limpar: true }).then(function () { toast("Resultado limpo"); return abrirTorneio(t.id, true); }).catch(function (err) { toast(err.message); lp.disabled = false; });
        return;
      }
      var b = e.target.closest("[data-p]");
      if (b) { var ed = b.closest("[data-ed]"), m = t.mesas.find(function (x) { return x.id === ed.dataset.ed; }); var x = b.dataset.p.split(",").map(Number); reportar(m, x[0], x[1], x[2], b); return; }
      var li = e.target.closest("[data-m]"); if (!li) return;
      var box = p.querySelector('[data-ed="' + li.dataset.m + '"]'); if (box) box.hidden = !box.hidden;
    });
  }

  /* ---------- Classificação ---------- */
  function painelClass() {
    var t = T, p = $("painel");
    var mostrarDeck = t.status === "encerrado" || t.organizador;
    var temJogos = t.classificacao.some(function (c) { return c.v + c.d + c.e > 0; });
    if (!temJogos) { p.innerHTML = '<div class="muted-box">A classificação aparece depois da primeira rodada.</div>'; return; }
    var campeao = "";
    var fin = t.mesas.find(function (m) { return m.fase === "final" && m.status === "reportada"; });
    if (fin) campeao = '<div class="chart campeao">🏆 Campeão: <b>' + esc(fin.v1 > fin.v2 ? fin.n1 : fin.n2) + "</b></div>";
    p.innerHTML = campeao + '<div class="matrix-wrap"><table class="matrix standings"><thead><tr><th>#</th><th class="rowh">Jogador</th><th>Pts</th><th>V-D-E</th><th title="Média de vitórias dos oponentes">OMW%</th><th title="Vitórias em jogos">GW%</th><th title="Vitórias em jogos dos oponentes">OGW%</th>' + (mostrarDeck ? "<th>Deck</th>" : "") + "</tr></thead><tbody>" +
      t.classificacao.map(function (c) {
        var eu = t.eu && t.eu.id === c.id;
        return '<tr class="' + (eu ? "eu" : "") + (c.drop ? " dropou" : "") + '"><td>' + c.pos + '</td><th class="rowh">' + esc(c.nick) + (c.drop ? " <small>(drop)</small>" : "") + "</th><td><b>" + c.pts + "</b></td><td>" + c.v + "-" + c.d + "-" + c.e + "</td><td>" + c.omw.toFixed(1) + "</td><td>" + c.gw.toFixed(1) + "</td><td>" + c.ogw.toFixed(1) + "</td>" + (mostrarDeck ? "<td>" + esc(c.deck || "—") + "</td>" : "") + "</tr>";
      }).join("") + "</tbody></table></div><p class=\"chart-note\">Classificação do suíço. Desempates: OMW%, GW% e OGW% (mínimo 33%).</p>";
  }

  /* ---------- Resumo (gráficos do torneio) ---------- */
  function barraWDL(nome, w, d, e, extra) {
    var n = w + d + e; if (!n) return "";
    var seg = [[w, "var(--g)", "vitórias"], [e, "var(--tie)", "empates"], [d, "var(--accent)", "derrotas"]].map(function (x) {
      return x[0] ? '<i style="width:' + (x[0] / n * 100) + "%;background:" + x[1] + '" title="' + x[0] + " " + x[2] + '"></i>' : "";
    }).join("");
    return '<div class="wr-row"><span class="wr-name">' + esc(nome) + '</span><span class="wr-track">' + seg + '</span><span class="wr-num"><b>' + Math.round(w / n * 100) + "%</b><small>" + w + "-" + d + "-" + e + (extra || "") + "</small></span></div>";
  }
  function painelResumo() {
    var t = T, p = $("painel");
    var jogadas = t.mesas.filter(function (m) { return m.status === "reportada"; });
    if (!jogadas.length) { p.innerHTML = '<div class="muted-box">O resumo aparece depois que houver resultados.</div>'; return; }
    var deckDe = {}; t.inscritos.forEach(function (i) { deckDe[i.id] = i.deck || "Deck não informado"; });
    var mostrarDeck = t.status === "encerrado" || t.organizador;
    var cls = t.classificacao.filter(function (c) { return c.v + c.d + c.e > 0; });
    var rodadasJogadas = []; t.mesas.forEach(function (m) { if (m.fase === "suico" && rodadasJogadas.indexOf(m.rodada) < 0) rodadasJogadas.push(m.rodada); });

    // vencedor: final do top, ou 1º do suíço se não houve top
    var fin = t.mesas.find(function (m) { return m.fase === "final" && m.status === "reportada"; });
    var venc = fin ? (fin.v1 > fin.v2 ? { nick: fin.n1, id: fin.j1 } : { nick: fin.n2, id: fin.j2 }) : (t.status === "encerrado" && cls[0] ? { nick: cls[0].nick, id: cls[0].id } : null);
    var topo = venc ? '<div class="chart campeao">🏆 ' + (fin ? "Campeão" : "Vencedor do suíço") + ": <b>" + esc(venc.nick) + "</b>" + (mostrarDeck ? ' <span class="hint">com ' + esc(deckDe[venc.id]) + "</span>" : "") + "</div>" : "";

    var maxPts = Math.max.apply(null, cls.map(function (c) { return c.pts; })) || 1;
    var classif = cls.map(function (c) {
      return '<div class="hbar" style="cursor:default"><span class="hl">' + c.pos + "º " + esc(c.nick) + '</span><span class="ht"><i class="arq" style="width:' + (c.pts / maxPts * 100) + '%"></i></span><span class="hv"><b>' + c.pts + " pts</b><small>" + c.v + "-" + c.d + "-" + c.e + "</small></span></div>";
    }).join("");

    var html = topo + (t.local ? '<p class="hint" style="margin:0 0 10px">📍 ' + esc(t.local) + " • " + fmtDate(t.data) + "</p>" : "") + '<div class="kpirow" style="margin-top:0">' +
      [[t.inscritos.length, "jogadores"], [rodadasJogadas.length, rodadasJogadas.length === 1 ? "rodada de suíço" : "rodadas de suíço"], [jogadas.filter(function (m) { return m.j2; }).length, "partidas"], [t.top ? "Top " + t.top : "—", "eliminatória"]]
        .map(function (k) { return '<div class="kpi2"><b>' + k[0] + "</b><span>" + k[1] + "</span></div>"; }).join("") + "</div>" +
      '<div class="dash"><article class="panel"><header><h2>Pontuação final</h2><p>Pontos no suíço (vitória 3, empate 1) e V-D-E</p></header>' + classif + "</article>";

    if (mostrarDeck) {
      var meta = {}; t.inscritos.forEach(function (i) { var d = deckDe[i.id]; meta[d] = (meta[d] || 0) + 1; });
      var mrows = Object.keys(meta).map(function (k) { return [k, meta[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); });
      var maxM = mrows[0][1], tot = t.inscritos.length;
      var desemp = {};
      jogadas.filter(function (m) { return m.j2; }).forEach(function (m) {
        [[m.j1, m.v1, m.v2], [m.j2, m.v2, m.v1]].forEach(function (x) {
          var d = deckDe[x[0]]; desemp[d] = desemp[d] || { w: 0, d: 0, e: 0 };
          if (x[1] > x[2]) desemp[d].w++; else if (x[1] < x[2]) desemp[d].d++; else desemp[d].e++;
        });
      });
      var drows = Object.keys(desemp).map(function (k) { var o = desemp[k]; o.nome = k; o.n = o.w + o.d + o.e; return o; })
        .sort(function (a, b) { return b.w / b.n - a.w / a.n || b.n - a.n; });
      html += '<article class="panel"><header><h2>Metagame do torneio</h2><p>Decks inscritos</p></header>' + mrows.map(function (r) {
        return '<div class="hbar" style="cursor:default"><span class="hl">' + esc(r[0]) + '</span><span class="ht"><i style="width:' + (r[1] / maxM * 100) + '%"></i></span><span class="hv"><b>' + Math.round(r[1] / tot * 100) + "%</b><small>" + r[1] + "</small></span></div>";
      }).join("") + "</article>" +
      '<article class="panel wide"><header><h2>Desempenho por deck</h2><p>Partidas do torneio (suíço + top) — byes não contam</p></header>' +
      '<div class="legend-mini"><span><i class="sw" style="background:var(--g)"></i> Vitória</span><span><i class="sw" style="background:var(--tie)"></i> Empate</span><span><i class="sw" style="background:var(--accent)"></i> Derrota</span></div>' +
      drows.map(function (o) { return barraWDL(o.nome, o.w, o.d, o.e, " • " + o.n + " p."); }).join("") + "</article>";
    } else {
      html += '<article class="panel"><header><h2>Decks</h2></header><p class="vazio">Os decks aparecem quando o torneio terminar.</p></article>';
    }
    p.innerHTML = html + "</div>";
  }

  /* ---------- Jogadores ---------- */
  function painelJog() {
    var t = T, p = $("painel");
    var mostrarDeck = t.status === "encerrado" || t.organizador;
    var podeAdd = t.organizador && t.status === "inscricoes";
    p.innerHTML = '<div class="chart"><h3 class="mh">' + plural(t.inscritos.length, "jogador", "jogadores") + "</h3>" +
      '<ul class="listas">' + t.inscritos.map(function (i) {
        return '<li class="lista jog' + (i.drop ? " dropou" : "") + '"><div class="lhead"><div><b>' + esc(i.nick) + "</b>" + (i.drop ? ' <span class="orig">drop R' + i.drop + "</span>" : "") + (!i.conta ? ' <span class="orig">sem conta</span>' : "") +
          (mostrarDeck ? '<span class="meta">' + esc(i.deck || "deck não informado") + "</span>" : "") + "</div>" +
          (t.organizador && t.status !== "encerrado" ? '<div class="lact"><button type="button" class="del" data-rm="' + esc(i.id) + '">' + (t.status === "inscricoes" ? "Remover" : i.drop ? "Desfazer drop" : "Drop") + "</button></div>" : "") + "</div></li>";
      }).join("") + "</ul>" +
      (podeAdd ? '<form class="mform" id="addForm" style="margin-top:14px"><div class="field"><label for="aNick">Adicionar jogador (nick)</label><input id="aNick" required maxlength="30" placeholder="Para quem não tem conta"></div><div class="field"><label for="aDeck">Deck</label>' + deckSelect("aDeck", "") + '</div><div class="actions"><button class="btn sm" type="submit">Adicionar</button></div></form>' : "") + "</div>";
    p.addEventListener("click", function (e) {
      var b = e.target.closest("[data-rm]"); if (!b) return;
      if (t.status === "inscricoes" && !armar(b, "Remover?")) return;
      PD.enviar({ action: "torRemover", id: t.id, inscrito: b.dataset.rm }).then(function () { toast("Atualizado"); abrirTorneio(t.id, true); }).catch(function (err) { toast(err.message); });
    });
    var f = $("addForm");
    if (f) f.addEventListener("submit", function (e) {
      e.preventDefault();
      PD.enviar({ action: "torAddJogador", id: t.id, nick: $("aNick").value, deck: $("aDeck").value }).then(function () { toast("Jogador adicionado"); abrirTorneio(t.id, true); }).catch(function (err) { toast(err.message); });
    });
  }

  /* ---------- Organizar ---------- */
  function painelOrg() {
    var t = T, p = $("painel");
    var abertas = t.mesas.filter(function (m) { return m.rodada === t.rodada && m.status !== "reportada"; }).length;
    var ativos = t.inscritos.filter(function (i) { return !i.drop; }).length;
    var principal = "", info = "";
    if (t.status === "inscricoes") {
      var sug = ativos <= 2 ? 1 : ativos <= 4 ? 2 : ativos <= 8 ? 3 : ativos <= 16 ? 4 : ativos <= 32 ? 5 : 6;
      principal = '<button class="btn" type="button" data-acao="torIniciar"' + (t.inscritos.length < 2 ? " disabled" : "") + ">Fechar inscrições e parear a rodada 1</button>";
      info = plural(t.inscritos.length, "jogador inscrito", "jogadores inscritos") + " • " + plural(t.rodadas || sug, "rodada", "rodadas") + " de suíço" + (t.rodadas ? "" : " (automático)") + (t.top ? " + top " + t.top : "") + " • " + t.tempo + " min por rodada.";
    } else if (t.status === "andamento" || t.status === "top") {
      var ultimaSuica = t.status === "andamento" && t.rodada >= t.rodadas;
      var rotulo = t.status === "andamento" ? (ultimaSuica ? (t.top ? "Encerrar o suíço e montar o top " + t.top : "Encerrar o torneio") : "Parear a rodada " + (t.rodada + 1)) : (t.fase === "final" ? "Encerrar o torneio" : "Parear a próxima fase");
      principal = '<button class="btn" type="button" data-acao="torProxima"' + (abertas ? " disabled" : "") + ">" + rotulo + "</button>";
      info = abertas ? "Faltam " + plural(abertas, "resultado", "resultados") + " nesta rodada (veja em Pareamentos)." : "Todos os resultados registrados ✓";
    }
    p.innerHTML = '<div class="chart orgbox"><h3 class="mh">Painel do organizador</h3><p class="hint">' + info + "</p>" + (principal ? '<div class="actions">' + principal + "</div>" : "") +
      ((t.status === "andamento" || t.status === "top") ? '<h3 class="mh" style="margin-top:18px">Cronômetro</h3><div class="actions"><button class="fbtn" type="button" data-tempo="menos5">−5 min</button><button class="fbtn" type="button" data-tempo="mais5">+5 min</button><button class="fbtn" type="button" data-tempo="reiniciar">Reiniciar</button></div>' : "") +
      '<h3 class="mh" style="margin-top:18px">Dados do torneio</h3><form class="mform" id="edForm"><div class="field wide"><label for="eNome">Nome</label><input id="eNome" maxlength="80" value="' + esc(t.nome) + '"></div>' +
      '<div class="field"><label for="eLocal">Local do evento (loja)</label><input id="eLocal" maxlength="80" value="' + esc(t.local || "") + '" placeholder="Ex.: Citadel Hobby Store"></div><div class="field"><label for="eData">Data</label><input id="eData" type="date" value="' + esc(t.data) + '"></div>' +
      '<div class="actions"><button class="btn sm" type="submit">Salvar dados</button></div></form>' +
      '<h3 class="mh" style="margin-top:18px">Compartilhar</h3><div class="actions"><button class="fbtn" type="button" id="linkBtn">🔗 Copiar link do torneio</button></div>' +
      '<h3 class="mh" style="margin-top:18px">Outras ações</h3><div class="actions">' +
      ((t.status === "andamento" || t.status === "top") ? '<button class="fbtn ghost" type="button" data-acao="torEncerrar" data-arma="1">Encerrar agora</button>' : "") +
      '<button class="fbtn ghost danger" type="button" data-acao="torApagar" data-arma="1">Apagar torneio</button></div>' +
      '<p class="hint" style="margin-top:12px">Ao encerrar, o resultado entra no ranking da liga (se o torneio for uma etapa).</p></div>';
    $("edForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = this.querySelector(".btn"); btn.disabled = true;
      PD.enviar({ action: "torEditar", id: t.id, nome: $("eNome").value, local: $("eLocal").value, data: $("eData").value })
        .then(function () { toast("Dados salvos"); return abrirTorneio(t.id, true); })
        .catch(function (err) { toast(err.message); btn.disabled = false; });
    });
    p.addEventListener("click", function (e) {
      var b = e.target.closest("[data-acao],[data-tempo],#linkBtn"); if (!b) return;
      if (b.id === "linkBtn") { var url = location.href; (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast("Link copiado!"); }, function () { toast(url); }); return; }
      if (b.dataset.arma && !armar(b, "Toque de novo para confirmar")) return;
      var body = b.dataset.tempo ? { action: "torCronometro", id: t.id, acao: b.dataset.tempo } : { action: b.dataset.acao, id: t.id };
      b.disabled = true;
      PD.enviar(body).then(function (r) {
        if (body.action === "torApagar") { toast("Torneio apagado"); location.hash = ""; return; }
        if (body.action === "torEncerrar" || (r && r.encerrado)) toast("Torneio encerrado — o ranking da liga já foi atualizado");
        else if (body.action === "torIniciar") toast("Rodada 1 pareada!");
        else if (body.action === "torProxima") toast(r && r.fase === "top" ? "Top cut pareado!" : "Nova rodada pareada!");
        else toast("Cronômetro ajustado");
        if (body.action !== "torCronometro") aba = "pares";
        return abrirTorneio(t.id, true);
      }).catch(function (err) { toast(err.message); b.disabled = false; });
    });
  }

  app.addEventListener("click", function (e) { var v = e.target.closest(".voltar"); if (v) { e.preventDefault(); location.hash = ""; } });

  /* =================== início =================== */
  if (!PD.temPlanilha) { app.innerHTML = '<div class="muted-box">Os torneios precisam da planilha configurada.</div>'; return; }
  PD.carregar().then(function (d) { DECKS = d.arquetipos; rota(); }).catch(function () { DECKS = []; rota(); });
})();
