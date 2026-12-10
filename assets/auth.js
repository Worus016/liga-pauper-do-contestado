/*
 * Contas do site: botão "Entrar" no topo, cadastro, login, troca de senha
 * e painel de usuários (admin). A sessão (token) fica neste navegador.
 */
window.Auth = (function () {
  "use strict";
  var PD = window.PauperDados;
  var ouvintes = [];
  var atual = (PD.sessao() || {}).usuario || null;
  var GATE = PD.temPlanilha; // com a planilha, o site inteiro exige login
  function bloqueado() { return GATE && !atual; }
  if (!GATE) document.documentElement.classList.remove("gate");

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function avisar() { renderBotao(); ouvintes.forEach(function (f) { try { f(atual); } catch (e) { /* ignora */ } }); }
  function toast(msg) {
    var t = document.getElementById("toast"); if (!t) return;
    t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  /* ---------- janela própria (não interfere nas janelas das páginas) ---------- */
  var ov = document.createElement("div");
  ov.className = "overlay"; ov.hidden = true; ov.id = "authOverlay";
  ov.innerHTML = '<div class="modal" role="dialog" aria-modal="true" id="authBox"></div>';
  document.body.appendChild(ov);
  var box = ov.firstChild, voltarFoco = null, pendente = null;
  function abrir(html) {
    voltarFoco = document.activeElement;
    box.innerHTML = html; ov.hidden = false; document.body.style.overflow = "hidden";
    var f = box.querySelector("input"); if (f) f.focus();
  }
  function fechar(motivo) {
    if (ov.hidden) return;
    if (bloqueado() && motivo !== "ok") return; // a tela de entrar não fecha sem login
    ov.hidden = true; document.body.style.overflow = "";
    if (pendente && motivo !== "ok") { pendente.reject(new Error("cancelado")); pendente = null; }
    if (voltarFoco && voltarFoco.isConnected) voltarFoco.focus();
  }
  ov.addEventListener("click", function (e) { if (e.target === ov || e.target.closest(".mclose")) fechar(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !ov.hidden) { e.stopImmediatePropagation(); fechar(); } }, true);
  function topo(titulo, sub) {
    return '<div class="mtop" style="--stripe:var(--accent)">' + (bloqueado() ? "" : '<button type="button" class="mclose" aria-label="Fechar">✕</button>') + '<span class="num">' + esc(sub || "Conta") + "</span><h2>" + esc(titulo) + "</h2></div>";
  }

  /* ---------- entrar / cadastrar ---------- */
  function telaEntrar(modo, motivo) {
    var cad = modo === "cadastro";
    abrir(topo(cad ? "Criar conta" : "Entrar", motivo || "Conta") +
      '<div class="mbody"><section class="msec"><form class="mform" id="auForm">' +
      '<div class="field wide"><label for="auNick">Nick</label><input id="auNick" required maxlength="30" autocomplete="username" placeholder="Seu nick (ex.: o do MTGO)" value="' + esc(PD.nick() || "") + '"></div>' +
      '<div class="field wide"><label for="auSenha">Senha</label><input id="auSenha" type="password" required minlength="' + (cad ? 6 : 1) + '" autocomplete="' + (cad ? "new-password" : "current-password") + '"></div>' +
      (cad ? '<div class="field wide"><label for="auSenha2">Repita a senha</label><input id="auSenha2" type="password" required autocomplete="new-password"></div>' : "") +
      '<div class="actions"><button class="btn" type="submit">' + (cad ? "Criar conta" : "Entrar") + '</button><span class="hint" id="auMsg" role="status"></span></div></form>' +
      '<p class="hint" style="margin-top:14px">' + (cad ? 'Já tem conta? <button type="button" class="linkbtn" id="auTroca">Entrar</button>' : 'Não tem conta? <button type="button" class="linkbtn" id="auTroca">Criar conta</button>') + "</p></section></div>");
    box.querySelector("#auTroca").addEventListener("click", function () { telaEntrar(cad ? "login" : "cadastro", motivo); });
    box.querySelector("#auForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = box.querySelector("#auMsg"), btn = this.querySelector(".btn");
      var nick = box.querySelector("#auNick").value.trim(), senha = box.querySelector("#auSenha").value;
      if (cad && senha !== box.querySelector("#auSenha2").value) { msg.textContent = "As senhas não conferem."; return; }
      btn.disabled = true; msg.textContent = cad ? "Criando…" : "Entrando…";
      PD.enviar({ action: cad ? "cadastrar" : "login", nick: nick, senha: senha }).then(function (r) {
        PD.token({ token: r.token, usuario: r.usuario }); PD.nick(r.usuario.nick);
        var eraPortao = document.documentElement.classList.contains("gate");
        atual = r.usuario;
        if (eraPortao) {
          try { sessionStorage.setItem("pauper_boasvindas", (cad ? "Conta criada" : "Bem-vindo") + ", " + r.usuario.nick + "!" + (r.usuario.papel === "admin" && cad ? " Você é administrador." : "")); } catch (e2) { /* ok */ }
          location.reload(); // carrega a página já com o login
          return;
        }
        toast((cad ? "Conta criada" : "Bem-vindo") + ", " + r.usuario.nick + "!" + (r.usuario.papel === "admin" && cad ? " Você é administrador." : ""));
        fechar("ok");
        if (pendente) { pendente.resolve(atual); pendente = null; }
        avisar();
      }).catch(function (err) { msg.textContent = err.message; btn.disabled = false; });
    });
  }

  function sair() { PD.token(null); atual = null; if (GATE) { location.reload(); return; } avisar(); toast("Você saiu da conta"); }

  /** Tela de entrar ocupando tudo: sem login, nada do site aparece. */
  function portao() {
    atual = null;
    document.documentElement.classList.add("gate");
    ov.classList.add("gate");
    telaEntrar("login", "Liga Pauper do Contestado");
  }

  /* ---------- menu da conta ---------- */
  function telaConta() {
    abrir(topo(atual.nick, atual.papel === "admin" ? "Administrador" : "Jogador") +
      '<div class="mbody">' +
      (atual.papel === "admin" ? '<section class="msec"><button type="button" class="fbtn" id="auUsuarios">👥 Gerenciar usuários</button></section>' : "") +
      '<section class="msec"><h3>Trocar senha</h3><form class="mform" id="auSenhaForm">' +
      '<div class="field"><label for="auAtual">Senha atual</label><input id="auAtual" type="password" required autocomplete="current-password"></div>' +
      '<div class="field"><label for="auNova">Nova senha</label><input id="auNova" type="password" required minlength="6" autocomplete="new-password"></div>' +
      '<div class="actions"><button class="btn sm" type="submit">Salvar senha</button><span class="hint" id="auMsg2" role="status"></span></div></form></section>' +
      '<section class="msec"><button type="button" class="fbtn ghost danger" id="auSair">Sair da conta</button></section></div>');
    box.querySelector("#auSair").addEventListener("click", function () { fechar(); sair(); });
    var bu = box.querySelector("#auUsuarios"); if (bu) bu.addEventListener("click", telaUsuarios);
    box.querySelector("#auSenhaForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var m = box.querySelector("#auMsg2"); m.textContent = "Salvando…";
      PD.enviar({ action: "trocarSenha", atual: box.querySelector("#auAtual").value, nova: box.querySelector("#auNova").value })
        .then(function () { m.textContent = "Senha alterada ✓"; this.reset && this.reset(); }.bind(this))
        .catch(function (err) { m.textContent = err.message; });
    });
  }

  /* ---------- usuários (admin) ---------- */
  function telaUsuarios() {
    abrir(topo("Usuários", "Administração") + '<div class="mbody"><section class="msec"><p class="hint">Carregando…</p></section></div>');
    PD.enviar({ action: "usuarios" }).then(function (r) {
      var lista = r.usuarios.slice().sort(function (a, b) { return (a.papel === "admin" ? 0 : 1) - (b.papel === "admin" ? 0 : 1) || a.nick.localeCompare(b.nick); });
      box.querySelector(".mbody").innerHTML = '<section class="msec"><p class="hint">' + lista.length + " contas. Admins gerenciam as ligas, todos os torneios e os usuários.</p>" +
        '<ul class="listas">' + lista.map(function (u) {
          var eu = u.id === atual.id, bloq = u.status === "bloqueado";
          return '<li class="lista" data-u="' + esc(u.id) + '"><div class="lhead"><div><b>' + esc(u.nick) + (eu ? " (você)" : "") + '</b><span class="meta">' + (u.papel === "admin" ? "admin" : "jogador") + (bloq ? " • bloqueado" : "") + " • desde " + esc(u.criado_em) + (u.ultimo_login ? " • último acesso " + esc(u.ultimo_login) : "") + "</span></div>" +
            (eu ? "" : '<div class="lact"><button type="button" class="del" data-papel="' + (u.papel === "admin" ? "jogador" : "admin") + '">' + (u.papel === "admin" ? "Tirar admin" : "Tornar admin") + '</button><button type="button" class="del" data-status="' + (bloq ? "ativo" : "bloqueado") + '">' + (bloq ? "Desbloquear" : "Bloquear") + '</button><button type="button" class="del" data-reset="1">Nova senha</button></div>') +
            '</div><form class="saverow rs" hidden><input type="text" minlength="6" placeholder="Nova senha (mín. 6)" class="evbusca"><button class="btn sm" type="submit">Definir</button></form></li>';
        }).join("") + "</ul></section>";
    }).catch(function (err) { box.querySelector(".mbody").innerHTML = '<section class="msec"><p class="hint">' + esc(err.message) + "</p></section>"; });
  }
  box.addEventListener("click", function (e) {
    var li = e.target.closest("[data-u]"); if (!li) return;
    var b = e.target.closest("[data-papel],[data-status],[data-reset]"); if (!b) return;
    if (b.dataset.reset) { var f = li.querySelector(".rs"); f.hidden = !f.hidden; if (!f.hidden) f.querySelector("input").focus(); return; }
    var body = { action: "setUsuario", id: li.dataset.u };
    if (b.dataset.papel) body.papel = b.dataset.papel;
    if (b.dataset.status) body.status = b.dataset.status;
    b.disabled = true;
    PD.enviar(body).then(function () { toast("Usuário atualizado"); telaUsuarios(); }).catch(function (err) { toast(err.message); b.disabled = false; });
  });
  box.addEventListener("submit", function (e) {
    var f = e.target.closest(".rs"); if (!f) return;
    e.preventDefault();
    var li = f.closest("[data-u]");
    PD.enviar({ action: "setUsuario", id: li.dataset.u, novaSenha: f.querySelector("input").value })
      .then(function () { toast("Senha redefinida — passe para o jogador"); f.hidden = true; })
      .catch(function (err) { toast(err.message); });
  });

  /* ---------- botão no topo ---------- */
  var botao = null;
  function renderBotao() {
    var nav = document.querySelector(".tabs"); if (!nav) return;
    if (!botao) {
      botao = document.createElement("button");
      botao.type = "button"; botao.className = "tabs-user";
      botao.addEventListener("click", function () { if (atual) telaConta(); else telaEntrar("login"); });
      nav.appendChild(botao);
    }
    if (!PD.temPlanilha) { botao.hidden = true; return; }
    botao.innerHTML = atual ? '👤<span class="nm"> ' + esc(atual.nick) + "</span>" : "Entrar";
    botao.title = atual ? atual.nick + " — minha conta" : "Entrar";
    botao.classList.toggle("on", !!atual);
  }

  /** Garante que há alguém logado (abre o login se precisar). */
  function exigir(motivo) {
    if (atual) return Promise.resolve(atual);
    return new Promise(function (resolve, reject) { pendente = { resolve: resolve, reject: reject }; telaEntrar("login", motivo); });
  }

  // confere a sessão guardada (conta pode ter sido bloqueada ou o token expirado)
  if (bloqueado()) portao();
  else if (atual && PD.temPlanilha) {
    PD.enviar({ action: "eu" }).then(function (r) { atual = r.usuario; PD.token({ token: PD.token(), usuario: atual }); avisar(); })
      .catch(function (err) { if (!/Failed to fetch|NetworkError/i.test(err.message)) { PD.token(null); portao(); } });
  }
  renderBotao();
  try { var bv = sessionStorage.getItem("pauper_boasvindas"); if (bv) { sessionStorage.removeItem("pauper_boasvindas"); setTimeout(function () { toast(bv); }, 300); } } catch (e) { /* ok */ }

  return {
    usuario: function () { return atual; },
    admin: function () { return !!atual && atual.papel === "admin"; },
    exigir: exigir,
    portao: portao,
    entrar: function () { telaEntrar("login"); },
    sair: sair,
    aoMudar: function (f) { ouvintes.push(f); }
  };
})();
