/*
 * Campo de deck com busca: digite parte do nome (ou do arquétipo) e escolha
 * na lista. Aceita também um deck que não está na lista.
 * Uso: DeckPicker.dados(arquetipos); DeckPicker.html("id", "valor atual").
 * O valor é lido normalmente com document.getElementById(id).value.
 */
window.DeckPicker = (function () {
  "use strict";
  var DECKS = []; // [{nome, arq}]
  var MAX = 12;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function sem(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }

  // termos em português também encontram o deck (ex.: "fadas" acha Faeries)
  var PT = { faerie: "fada fadas", ninja: "ninjas", red: "vermelho", blue: "azul", white: "branco", black: "preto", green: "verde", burn: "queima", artifact: "artefato", affinity: "afinidade", gates: "portoes portao", fog: "nevoa", aura: "auras" };
  function chave(txt) { var k = sem(txt), extra = []; Object.keys(PT).forEach(function (en) { if (k.indexOf(en) > -1) extra.push(PT[en]); }); return k + " " + extra.join(" "); }

  function dados(arquetipos) {
    DECKS = [];
    (arquetipos || []).forEach(function (a) { a.decks.forEach(function (d) { DECKS.push({ nome: d.nome, arq: a.nome, k: chave(d.nome + " " + a.nome + " " + (d.apelidos || "")) }); }); });
    DECKS.sort(function (a, b) { return a.nome.localeCompare(b.nome); });
  }

  function html(id, atual) {
    return '<div class="dpick"><input id="' + esc(id) + '" type="text" value="' + esc(atual || "") + '" placeholder="Digite para buscar o deck…" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="' + esc(id) + '_lista">' +
      '<ul class="dpick-list" id="' + esc(id) + '_lista" role="listbox" hidden></ul></div>';
  }

  function filtrar(q) {
    var t = sem(q).split(" ").filter(String);
    if (!t.length) return DECKS.slice(0, MAX);
    var r = DECKS.filter(function (d) { return t.every(function (p) { return d.k.indexOf(p) > -1; }); });
    // quem começa com o que foi digitado vem primeiro
    var q0 = sem(q);
    r.sort(function (a, b) { return (sem(a.nome).indexOf(q0) === 0 ? 0 : 1) - (sem(b.nome).indexOf(q0) === 0 ? 0 : 1) || a.nome.localeCompare(b.nome); });
    return r.slice(0, MAX);
  }

  function lista(inp) { return inp.parentNode.querySelector(".dpick-list"); }
  function abrir(inp) {
    var ul = lista(inp), r = filtrar(inp.value), v = inp.value.trim();
    var exato = r.some(function (d) { return sem(d.nome) === sem(v); });
    ul.innerHTML = r.map(function (d, i) {
      return '<li role="option" data-v="' + esc(d.nome) + '" id="' + inp.id + "_o" + i + '"><b>' + esc(d.nome) + "</b><small>" + esc(d.arq) + "</small></li>";
    }).join("") + (v && !exato ? '<li role="option" class="livre" data-v="' + esc(v) + '"><b>Usar “' + esc(v) + '”</b><small>deck fora da lista</small></li>' : "") +
      (!r.length && !v ? '<li class="vazio">Nenhum deck cadastrado</li>' : "");
    ul.hidden = !ul.children.length;
    inp.setAttribute("aria-expanded", String(!ul.hidden));
    ul.dataset.i = "-1";
  }
  function fechar(inp) { var ul = lista(inp); ul.hidden = true; inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); }
  function escolher(inp, v) { inp.value = v; fechar(inp); inp.dispatchEvent(new Event("change", { bubbles: true })); }
  function marcar(inp, passo) {
    var ul = lista(inp), itens = ul.querySelectorAll("[data-v]");
    if (!itens.length) return;
    var i = (Number(ul.dataset.i) + passo + itens.length) % itens.length;
    ul.dataset.i = String(i);
    itens.forEach(function (li, k) { li.classList.toggle("on", k === i); });
    itens[i].scrollIntoView({ block: "nearest" });
    if (itens[i].id) inp.setAttribute("aria-activedescendant", itens[i].id);
  }

  document.addEventListener("focusin", function (e) { if (e.target.matches && e.target.matches(".dpick input")) { e.target.select(); abrir(e.target); } });
  document.addEventListener("input", function (e) { if (e.target.matches && e.target.matches(".dpick input")) abrir(e.target); });
  document.addEventListener("keydown", function (e) {
    var inp = e.target; if (!inp.matches || !inp.matches(".dpick input")) return;
    var ul = lista(inp);
    if (e.key === "ArrowDown") { e.preventDefault(); if (ul.hidden) abrir(inp); marcar(inp, 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); marcar(inp, -1); }
    else if (e.key === "Enter" && !ul.hidden) {
      var on = ul.querySelector(".on") || ul.querySelector("[data-v]");
      if (on) { e.preventDefault(); escolher(inp, on.dataset.v); }
    } else if (e.key === "Escape" && !ul.hidden) { e.stopPropagation(); e.preventDefault(); fechar(inp); }
    else if (e.key === "Tab") fechar(inp);
  }, true);
  // mousedown (antes do blur) para o clique valer no celular e no computador
  document.addEventListener("mousedown", function (e) {
    var li = e.target.closest && e.target.closest(".dpick-list [data-v]");
    if (li) { e.preventDefault(); escolher(li.closest(".dpick").querySelector("input"), li.dataset.v); return; }
    document.querySelectorAll(".dpick input[aria-expanded=true]").forEach(function (inp) { if (!inp.parentNode.contains(e.target)) fechar(inp); });
  });
  document.addEventListener("focusout", function (e) {
    if (e.target.matches && e.target.matches(".dpick input")) setTimeout(function () { if (document.activeElement !== e.target) fechar(e.target); }, 150);
  });

  return { dados: dados, html: html };
})();
