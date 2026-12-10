/*
 * Listas de deck: leitura (mtgtop8, MTGO, Moxfield, texto), exibição
 * e dados das cartas via API do Scryfall (imagem, tipo, custo de mana).
 */
window.Decklist = (function () {
  "use strict";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* ---------- leitura ---------- */
  function parse(txt) {
    var out = { main: [], side: [], nome: "", criador: "" }, idx = { main: {}, side: {} }, sec = "main", nMain = 0;
    String(txt || "").split(/\r?\n/).forEach(function (raw) {
      var l = raw.trim();
      // formato MTGO: linha em branco depois de um main completo = começa o sideboard
      if (!l) { if (sec === "main" && nMain >= 40) sec = "side"; return; }
      var meta = l.match(/^\/\/\s*(NAME|CREATOR)\s*:\s*(.+)$/i);
      if (meta) { if (/name/i.test(meta[1])) out.nome = meta[2].trim(); else out.criador = meta[2].trim(); return; }
      if (/^(\/\/|#)/.test(l)) return;
      if (/^(sideboard|side ?board:?|sb:?)$/i.test(l)) { sec = "side"; return; }
      if (/^(deck|main ?deck|maindeck|main):?$/i.test(l)) { sec = "main"; return; }
      var s = sec, m = l.match(/^SB:\s*(.*)$/i);
      if (m) { s = "side"; l = m[1]; }
      var c = l.match(/^(\d+)\s*x?\s+(?:\[[^\]]*\]\s*)?(.+?)\s*(?:\([A-Z0-9]{2,6}\)\s*[\w-]*)?$/i);
      if (!c) return;
      add(out, idx, s, parseInt(c[1], 10), c[2].trim());
      if (s === "main") nMain += parseInt(c[1], 10);
    });
    return totais(out);
  }
  function add(out, idx, s, qtd, nome) {
    if (!qtd || !nome) return;
    var k = nome.toLowerCase();
    if (idx[s][k] !== undefined) out[s][idx[s][k]][0] += qtd;
    else { idx[s][k] = out[s].length; out[s].push([qtd, nome]); }
  }
  function totais(out) {
    out.nMain = out.main.reduce(function (a, c) { return a + c[0]; }, 0);
    out.nSide = out.side.reduce(function (a, c) { return a + c[0]; }, 0);
    return out;
  }
  function fromArrays(main, side) {
    var out = { main: [], side: [] }, idx = { main: {}, side: {} };
    (main || []).forEach(function (c) { add(out, idx, "main", c[0], c[1]); });
    (side || []).forEach(function (c) { add(out, idx, "side", c[0], c[1]); });
    return totais(out);
  }
  function texto(p) {
    var t = p.main.map(function (c) { return c[0] + " " + c[1]; }).join("\n");
    if (p.side.length) t += "\n\nSideboard\n" + p.side.map(function (c) { return c[0] + " " + c[1]; }).join("\n");
    return t;
  }

  /* ---------- semelhança entre listas (para sugerir o arquétipo) ---------- */
  function vetor(p) { var v = {}; p.main.forEach(function (c) { v[c[1].toLowerCase()] = (v[c[1].toLowerCase()] || 0) + c[0]; }); return v; }
  // % de cartas do main em comum (soma de min(qtd) ÷ maior total)
  function similaridade(a, b) {
    var va = vetor(a), vb = vetor(b), comum = 0, ta = 0, tb = 0, k;
    for (k in va) { ta += va[k]; if (vb[k]) comum += Math.min(va[k], vb[k]); }
    for (k in vb) tb += vb[k];
    var t = Math.max(ta, tb);
    return t ? comum / t : 0;
  }

  /* ---------- Scryfall ---------- */
  var CACHE_KEY = "pauper_scryfall_v1";
  var cache = {};
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch (e) { cache = {}; }
  function salvarCache() { try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) { /* cheio: ignora */ } }
  function ck(n) { return String(n).toLowerCase(); }

  function resumir(card) {
    var face = card.card_faces && card.card_faces[0];
    var img = (card.image_uris || (face && face.image_uris) || {});
    var tipo = card.type_line || (face && face.type_line) || "";
    return {
      n: card.name,
      img: img.normal || img.large || "",
      mana: card.mana_cost != null ? card.mana_cost : (face ? face.mana_cost : ""),
      cmc: card.cmc || 0,
      t: tipo,
      u: card.scryfall_uri || ""
    };
  }

  function buscar(nomes) {
    var faltam = nomes.filter(function (n, i, a) { return !cache[ck(n)] && a.indexOf(n) === i; });
    if (!faltam.length) return Promise.resolve(cache);
    var lotes = [];
    for (var i = 0; i < faltam.length; i += 75) lotes.push(faltam.slice(i, i + 75));
    // lotes em sequência, com pausa curta (pedido do Scryfall: até ~10 req/s)
    return lotes.reduce(function (prom, lote) {
      return prom.then(function () {
        return fetch("https://api.scryfall.com/cards/collection", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ identifiers: lote.map(function (n) { return { name: n.split(" // ")[0] }; }) })
        }).then(function (r) { return r.json(); }).then(function (j) {
          (j.data || []).forEach(function (card) {
            var r = resumir(card);
            cache[ck(card.name)] = r;
            if (card.name.indexOf(" // ") > -1) cache[ck(card.name.split(" // ")[0])] = r;
          });
          (j.not_found || []).forEach(function (nf) { if (nf.name) cache[ck(nf.name)] = { n: nf.name, nf: true }; });
        }).then(function () { return new Promise(function (ok) { setTimeout(ok, 120); }); });
      });
    }, Promise.resolve()).then(function () { salvarCache(); return cache; });
  }
  function info(n) { return cache[ck(n)] || cache[ck(String(n).split(" // ")[0])]; }

  /* arte mais antiga: busca todas as artes da carta em ordem de lançamento e pega a primeira
     (prefere impressão em papel; cartas só do MTGO caem na mais antiga digital) */
  var ARTE_KEY = "pauper_arte_antiga_v1", artes = {}, filaArte = [], arteOcupado = false;
  try { artes = JSON.parse(localStorage.getItem(ARTE_KEY) || "{}"); } catch (e) { artes = {}; }
  function imgDe(c) {
    var f = c.card_faces && c.card_faces[0];
    var u = c.image_uris || (f && f.image_uris) || {};
    return u.normal || u.large || "";
  }
  function arteAntiga(nome) {
    var k = ck(String(nome).split(" // ")[0]);
    if (artes[k]) return Promise.resolve(artes[k]);
    return new Promise(function (ok) { filaArte.push({ k: k, n: String(nome).split(" // ")[0], ok: ok }); bombearArte(); });
  }
  function bombearArte() {
    if (arteOcupado || !filaArte.length) return;
    arteOcupado = true;
    var j = filaArte.shift();
    if (artes[j.k]) { arteOcupado = false; j.ok(artes[j.k]); bombearArte(); return; }
    var q = '!"' + j.n.replace(/"/g, "") + '"';
    fetch("https://api.scryfall.com/cards/search?unique=art&order=released&dir=asc&q=" + encodeURIComponent(q), { headers: { "Accept": "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (r) {
        var lista = (r && r.data || []).filter(function (c) { return imgDe(c); });
        var c = lista.filter(function (x) { return !x.digital; })[0] || lista[0];
        var v = c ? { img: imgDe(c), u: c.scryfall_uri || "", set: c.set_name || "", ano: (c.released_at || "").slice(0, 4), c: c } : null;
        if (v) { artes[j.k] = { img: v.img, u: v.u, set: v.set, ano: v.ano }; try { localStorage.setItem(ARTE_KEY, JSON.stringify(artes)); } catch (e) { /* cheio */ } }
        j.ok(v);
      })
      .catch(function () { j.ok(null); })
      .then(function () { setTimeout(function () { arteOcupado = false; bombearArte(); }, 110); });
  }

  /* ---------- exibição ---------- */
  function manaHTML(cost) {
    if (!cost) return "";
    return '<span class="mcost">' + String(cost).replace(/\{([^}]+)\}/g, function (_, s) {
      var f = s.replace(/\//g, "");
      return '<img src="https://svgs.scryfall.io/card-symbols/' + encodeURIComponent(f) + '.svg" alt="{' + esc(s) + '}" loading="lazy">';
    }).replace(/ \/\/ /g, " ") + "</span>";
  }
  function grupoDe(t) {
    if (/Land/.test(t)) return "Terrenos";
    if (/Creature/.test(t)) return "Criaturas";
    if (/Instant|Sorcery/.test(t)) return "Mágicas";
    if (/Artifact/.test(t)) return "Artefatos";
    if (/Enchantment/.test(t)) return "Encantamentos";
    return "Outros";
  }
  var ORDEM = ["Criaturas", "Mágicas", "Artefatos", "Encantamentos", "Outros", "Terrenos"];

  function linhaHTML(c) {
    var i = info(c[1]);
    return '<li><b>' + c[0] + '</b> <button type="button" class="cardn" data-card="' + esc(c[1]) + '">' + esc(c[1]) + "</button>" + (i && i.mana ? manaHTML(i.mana) : "") + "</li>";
  }
  function col(titulo, cards, n, cls) {
    return '<div class="dl-col ' + (cls || "") + '"><h4>' + titulo + " <span>" + n + "</span></h4><ul>" + cards.map(linhaHTML).join("") + "</ul></div>";
  }
  function html(p) {
    var temInfo = p.main.every(function (c) { var i = info(c[1]); return i && i.t; });
    var mainHTML;
    if (temInfo) {
      var g = {};
      p.main.forEach(function (c) { var k = grupoDe(info(c[1]).t); (g[k] = g[k] || []).push(c); });
      mainHTML = '<div class="dl-main">' + ORDEM.filter(function (k) { return g[k]; }).map(function (k) {
        var cards = g[k].slice().sort(function (a, b) { return (info(a[1]).cmc - info(b[1]).cmc) || a[1].localeCompare(b[1]); });
        return col(k, cards, cards.reduce(function (a, c) { return a + c[0]; }, 0), "grp");
      }).join("") + "</div>";
    } else {
      mainHTML = col("Main", p.main, p.nMain);
    }
    return '<div class="decklist" data-dl="' + esc(JSON.stringify([p.main, p.side])) + '">' +
      '<div class="dl-top"><span>Main <b>' + p.nMain + "</b>" + (p.nSide ? " • Sideboard <b>" + p.nSide + "</b>" : "") + "</span>" + (temInfo ? "" : '<span class="hint">carregando cartas…</span>') + "</div>" +
      mainHTML + (p.side.length ? col("Sideboard", p.side, p.nSide, "side") : "") + "</div>";
  }

  /** busca as cartas no Scryfall e redesenha a lista agrupada por tipo */
  function enriquecer(el) {
    var box = el.classList && el.classList.contains("decklist") ? el : el.querySelector(".decklist");
    if (!box || box.dataset.ok) return;
    box.dataset.ok = "1";
    var arr = JSON.parse(box.getAttribute("data-dl"));
    var p = fromArrays(arr[0], arr[1]);
    buscar(p.main.concat(p.side).map(function (c) { return c[1]; })).then(function () {
      var tmp = document.createElement("div"); tmp.innerHTML = html(p);
      var novo = tmp.firstChild; novo.dataset.ok = "1";
      box.replaceWith(novo);
    }).catch(function () {
      var h = box.querySelector(".hint"); if (h) h.textContent = "Scryfall indisponível agora";
    });
  }

  /* ---------- prévia da carta ---------- */
  var pop = null;
  function mostrarCarta(nome) {
    if (!pop) {
      pop = document.createElement("div");
      pop.className = "cardpop"; pop.hidden = true;
      pop.innerHTML = '<div class="cardpop-in"><img alt=""><a target="_blank" rel="noopener">Ver no Scryfall ↗</a></div>';
      pop.addEventListener("click", function (e) { if (e.target.tagName !== "A") pop.hidden = true; });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !pop.hidden) { e.stopImmediatePropagation(); pop.hidden = true; } }, true);
      document.body.appendChild(pop);
    }
    var img = pop.querySelector("img"), a = pop.querySelector("a");
    function abrir(i) {
      if (!i || !i.img) { a.hidden = false; a.href = "https://scryfall.com/search?q=" + encodeURIComponent('!"' + nome + '"'); img.hidden = true; }
      else { img.hidden = false; img.src = i.img; img.alt = nome; a.href = i.u; a.hidden = false; }
      pop.hidden = false;
    }
    img.hidden = true; img.removeAttribute("src");
    arteAntiga(nome).then(abrir);
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".cardn");
    if (b) { e.preventDefault(); mostrarCarta(b.dataset.card); }
  });
  // abre/enriquece quando um <details> com lista é aberto
  document.addEventListener("toggle", function (e) { if (e.target.open) enriquecer(e.target); }, true);

  return { arteAntiga: arteAntiga, manaHTML: manaHTML, parse: parse, fromArrays: fromArrays, texto: texto, html: html, enriquecer: enriquecer, similaridade: similaridade, buscar: buscar, esc: esc };
})();
