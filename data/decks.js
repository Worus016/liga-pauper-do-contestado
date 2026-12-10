/*
 * ============================================================
 *  DADOS DO SITE — é só editar este arquivo para atualizar.
 * ============================================================
 *
 *  Cada deck tem:
 *    nome  : nome do deck
 *    cores : letras de mana, em qualquer ordem
 *            W = Branco, U = Azul, B = Preto, R = Vermelho, G = Verde
 *            C = Incolor/Artefato, X = Multicolorido/4C+
 *    tier  : "1", "2", "C" (Competitive) ou "R" (Rogue)
 *    tag   : estilo — ex.: "Aggro", "Aggro-Tempo", "Control", "Combo",
 *            "Midrange", combinações como "Control Combo"
 *
 *  Para adicionar um deck: copie uma linha { ... }, cole dentro do
 *  arquétipo certo e troque os valores. Para um arquétipo novo,
 *  copie um bloco { nome: ..., decks: [ ... ] } inteiro.
 *
 *  Contagens, gráfico, tiers e filtros são calculados sozinhos.
 * ============================================================
 */
window.PAUPER = {
  atualizado: "2026-12-10",

  /* decks que mudaram de nome (antigo: novo) — usado ao aplicar a lista na planilha */
  renomear: { "BGx Life Gain": "Abzan Lifegain" },

  arquetipos: [
    { nome: "Affinity", decks: [
      { nome: "Grixis Affinity", cores: "UBR", tier: "1", tag: "Aggro" },
      { nome: "Esper Affinity", cores: "WUB", tier: "1", tag: "Aggro" },
      { nome: "4C Affinity", cores: "UBRW", tier: "C", tag: "Aggro" },
      { nome: "Dimir Affinity", cores: "UB", tier: "C", tag: "Aggro" },
      { nome: "Jeskai Affinity", cores: "WUR", tier: "C", tag: "Aggro" },
      { nome: "Rakdos Affinity", cores: "BR", tier: "C", tag: "Aggro" },
      { nome: "Azorius Affinity", cores: "WU", tier: "R", tag: "Aggro" }
    ]},
    { nome: "Tron", decks: [
      { nome: "Monster Tron", cores: "GX", tier: "2", tag: "Midrange" },
      { nome: "Eldrazi Tron", cores: "RG", tier: "2", tag: "Midrange" },
      { nome: "Altar Tron", cores: "BG", tier: "C", tag: "Combo" },
      { nome: "Pingers Tron", cores: "BR", tier: "C", tag: "Aggro" },
      { nome: "Flicker Tron", cores: "WURG", tier: "C", tag: "Control" },
      { nome: "Tron Eggs", cores: "WUB", tier: "R", tag: "Combo" }
    ]},
    { nome: "Faeries / Ninjas", decks: [
      { nome: "Dimir Faeries", cores: "UB", tier: "1", tag: "Aggro-Tempo" },
      { nome: "Blue Faeries", cores: "U", tier: "C", tag: "Aggro-Tempo" },
      { nome: "Esper Ninjas", cores: "WUB", tier: "C", tag: "Aggro-Tempo" },
      { nome: "Azorius Faeries", cores: "WU", tier: "R", tag: "Aggro-Tempo" },
      { nome: "Izzet Faeries", cores: "UR", tier: "R", tag: "Aggro-Tempo" }
    ]},
    { nome: "Storm", decks: [
      { nome: "Ruby Storm", cores: "RG", tier: "2", tag: "Combo" },
      { nome: "Cycling Storm", cores: "BR", tier: "C", tag: "Combo" },
      { nome: "Poison Storm", cores: "UBRG", tier: "C", tag: "Combo" },
      { nome: "Twitch Storm", cores: "UG", tier: "R", tag: "Combo" }
    ]},
    { nome: "Weenie", decks: [
      { nome: "White Weenie", cores: "W", tier: "2", tag: "Aggro" },
      { nome: "Boros Bully", cores: "RW", tier: "C", tag: "Aggro" },
      { nome: "Robots Aggro", cores: "C", tier: "C", tag: "Aggro" },
      { nome: "White Convoke", cores: "W", tier: "C", tag: "Aggro" }
    ]},
    { nome: "Wx Artefatos", decks: [
      { nome: "Boros Moxite", cores: "RW", tier: "2", tag: "Aggro" },
      { nome: "Boros Synthesizer", cores: "RW", tier: "C", tag: "Midrange" },
      { nome: "Mardu Synthesizer", cores: "RWB", tier: "C", tag: "Midrange" },
      { nome: "Orzhov Glintblade", cores: "WB", tier: "C", tag: "Midrange" }
    ]},
    { nome: "Gates", decks: [
      { nome: "Naya Gates", cores: "RGW", tier: "2", tag: "Midrange" },
      { nome: "Azorius Cawgates", cores: "WU", tier: "C", tag: "Midrange" },
      { nome: "Selesnya Gates", cores: "GW", tier: "C", tag: "Midrange" }
    ]},
    { nome: "Gx Ramp", decks: [
      { nome: "Gruul Ramp", cores: "RG", tier: "2", tag: "Midrange" },
      { nome: "Selesnya Initiative", cores: "GW", tier: "C", tag: "Midrange" },
      { nome: "Jund Cascade", cores: "BRG", tier: "R", tag: "Midrange" }
    ]},
    { nome: "Red Deck Wins", decks: [
      { nome: "Red Rally", cores: "R", tier: "1", tag: "Aggro" },
      { nome: "Burn (Clássico)", cores: "R", tier: "R", tag: "Aggro" },
      { nome: "Pinger Burn", cores: "R", tier: "R", tag: "Aggro" }
    ]},
    { nome: "Terror", decks: [
      { nome: "Blue Terror", cores: "U", tier: "1", tag: "Aggro-Tempo" },
      { nome: "Dimir Terror", cores: "UB", tier: "C", tag: "Aggro-Tempo" },
      { nome: "Izzet Terror", cores: "UR", tier: "C", tag: "Aggro-Tempo" }
    ]},
    { nome: "Ephemerate", decks: [
      { nome: "Jeskai Ephemerate", cores: "WUR", tier: "C", tag: "Control" },
      { nome: "Azorius Ephemerate", cores: "WU", tier: "C", tag: "Control" },
      { nome: "Esper Ephemerate", cores: "WUB", tier: "C", tag: "Control" }
    ]},
    { nome: "Auras", decks: [
      { nome: "Bogles", cores: "GW", tier: "2", tag: "Aggro" },
      { nome: "Heroic", cores: "W", tier: "R", tag: "Aggro" }
    ]},
    { nome: "Hot Dogs", decks: [
      { nome: "Izzet Kiln Fiend", cores: "UR", tier: "C", tag: "Aggro" },
      { nome: "Red Kiln Fiend", cores: "R", tier: "C", tag: "Aggro" }
    ]},
    { nome: "Madness", decks: [
      { nome: "Red Madness", cores: "R", tier: "1", tag: "Aggro" },
      { nome: "Rakdos Madness", cores: "BR", tier: "C", tag: "Aggro" }
    ]},
    { nome: "Dredge / Reanimator", decks: [
      { nome: "Dredge", cores: "BG", tier: "C", tag: "Combo" },
      { nome: "Reanimator", cores: "BR", tier: "R", tag: "Combo" }
    ]},
    { nome: "Gardens", decks: [
      { nome: "Golgari Gardens", cores: "BG", tier: "2", tag: "Control" },
      { nome: "Jund Gardens", cores: "BRG", tier: "C", tag: "Control" }
    ]},
    { nome: "Land Destruction", decks: [
      { nome: "Gruul Ponza", cores: "RG", tier: "C", tag: "Midrange" },
      { nome: "UR Solfatara", cores: "UR", tier: "R", tag: "Control" }
    ]},
    { nome: "Pestilence", decks: [
      { nome: "Food Pestilence", cores: "BG", tier: "C", tag: "Control" },
      { nome: "Orzhov Pestilence", cores: "WB", tier: "C", tag: "Control" }
    ]},
    { nome: "Fog", decks: [
      { nome: "Simic Turbo Fog", cores: "GU", tier: "2", tag: "Control" },
      { nome: "BG Fog Gates", cores: "BG", tier: "C", tag: "Control" }
    ]},
    { nome: "Tribe / Inside Out Combo", decks: [
      { nome: "Boros Tribe", cores: "RW", tier: "C", tag: "Combo" },
      { nome: "Azorius Tribe", cores: "WU", tier: "R", tag: "Combo" }
    ]},
    { nome: "Wildfire", decks: [
      { nome: "Jeskai Wildfire", cores: "WUR", tier: "C", tag: "Midrange" },
      { nome: "Jund Wildfire", cores: "BRG", tier: "C", tag: "Midrange" }
    ]},
    { nome: "Devotion", decks: [{ nome: "Black Devotion", cores: "B", tier: "C", tag: "Control" }]},
    { nome: "Dimir Control", decks: [{ nome: "Dimir Control", cores: "UB", tier: "1", tag: "Control" }]},
    { nome: "Elves", decks: [{ nome: "Elves", cores: "G", tier: "1", tag: "Aggro" }]},
    { nome: "Familiars", decks: [{ nome: "Azorius Familiars", cores: "WU", tier: "2", tag: "Control" }]},
    { nome: "Goblins", decks: [{ nome: "Goblins", cores: "BR", tier: "C", tag: "Combo" }]},
    { nome: "Infect", decks: [{ nome: "Infect", cores: "G", tier: "C", tag: "Combo" }]},
    { nome: "Life Gain", decks: [{ nome: "Abzan Lifegain", cores: "BGW", tier: "R", tag: "Midrange" }]},
    { nome: "Petitioners", decks: [{ nome: "Simic Petitioners", cores: "GU", tier: "C", tag: "Combo" }]},
    { nome: "Sacrifice", decks: [{ nome: "Black Sacrifice", cores: "B", tier: "C", tag: "Aggro" }]},
    { nome: "Slivers", decks: [{ nome: "GWx Slivers", cores: "GWX", tier: "R", tag: "Aggro" }]},
    { nome: "Spy", decks: [{ nome: "Spy Combo", cores: "BG", tier: "1", tag: "Combo" }]},
    { nome: "Tortured", decks: [{ nome: "Tortured Existence", cores: "BG", tier: "R", tag: "Combo" }]},
    { nome: "Walls", decks: [{ nome: "Walls Combo", cores: "WUBRG", tier: "C", tag: "Combo" }]},
    { nome: "Stompy", decks: [{ nome: "Mono Green Stompy", cores: "G", tier: "R", tag: "Aggro" }]},
    { nome: "Control", decks: [{ nome: "Mono Black Control", cores: "B", tier: "R", tag: "Control" }]}
  ],

  /* Histórico de mudanças — a mais recente primeiro. */
  changelog: [
    { data: "2026-12-10", itens: [
      "Lista revisada: 80 decks em 36 arquétipos, organizados por estilo (Aggro, Aggro-Tempo, Midrange, Control, Combo).",
      "Novos decks (Rogue): Tron Eggs, Izzet Faeries, Mono Green Stompy e Mono Black Control.",
      "Tiers: Esper Affinity e Red Rally sobem para Tier 1; Monster Tron desce para Tier 2; Altar Tron vai para Competitive.",
      "Estilos: Infect e Tron Eggs viram Combo; Azorius Familiars vira Control; a TAG Combo Grave sai (Dredge e Reanimator = Combo).",
      "Cores: Altar Tron, Food Pestilence e Tortured Existence BG; Eldrazi Tron RG; Reanimator, Goblins e Pingers Tron BR; Poison Storm UBRG; Flicker Tron WURG; Walls Combo WUBRG; 4C Affinity UBRW; Monster Tron GX; Ruby Storm RG.",
      "BGx Life Gain renomeado para Abzan Lifegain (BGW).",
      "Cada deck ganha uma lista de referência do mtgdecks, com prévia das cartas pelo Scryfall."
    ]},
    { data: "2026-12-08", itens: [
      "Site publicado no GitHub com dados separados em data/decks.js.",
      "Twitch Storm corrigido para UG (Simic)."
    ]}
  ]
};
