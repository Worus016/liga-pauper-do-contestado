# Liga Pauper do Contestado

Site da liga de **Magic: The Gathering – Pauper**: etapas, ranking geral, decks e listas de cada jogador (cartas pelo Scryfall). Publicado pelo GitHub Pages, com os dados numa planilha Google própria.

## Página única

Tudo fica em `index.html`, sem trocar de página. Com uma liga só, ela abre direto.

- **Ranking geral**: soma dos pontos do suíço de todas as etapas (vitória 3, empate 1, bye 3; top cut não soma), pontos por etapa (E1…E6), etapas vencidas e desempates OMW%, GW% e OGW% sobre todas as partidas da liga.
- **Etapas**: data, local, situação, campeão e top 4 de cada etapa. Cada etapa é um torneio que abre ali mesmo: inscrição com deck e lista, minha mesa (cada jogador reporta o resultado), pareamentos suíços automáticos, cronômetro, classificação, top cut e painel do organizador.
- **Deck x Deck**: % de vitória de cada deck contra cada deck (empate vale meia vitória, espelhos e byes não contam) e desempenho geral por deck; filtro suíço + top cut ou só suíço. Partidas de etapas em andamento só entram quando a etapa termina (os decks ficam ocultos até lá).
- **Decks e listas**: deck de cada jogador em cada etapa, lista com as cartas do Scryfall e metagame da liga.
- **Organizar** (quem criou a liga e admins): criar o torneio de cada etapa, vincular/desvincular, renomear, nº de etapas.

## Contas

Sem login, o site mostra só a tela de entrar. Cada jogador cria conta com nick e senha. **A primeira conta criada é a administradora** — crie a sua antes de divulgar o link. Admins gerenciam usuários (👤 seu nick → Gerenciar usuários).

## Primeira configuração

1. **Planilha**: siga [`apps-script/LEIA-ME.md`](apps-script/LEIA-ME.md) e cole a URL do Apps Script em `assets/config.js`.
2. **GitHub Pages**: Settings → Pages → *Deploy from a branch* → `main` / `(root)` → Save. O endereço fica `https://worus016.github.io/liga-pauper-do-contestado/`.
3. No site: crie sua conta (vira admin) → **+ Criar liga** (6 etapas) → **Organizar** → **+ Criar torneio** da Etapa 1 → divulgue o link; os jogadores se inscrevem em **Etapas**.

## Estrutura

```
index.html            página única (liga + etapas)
assets/liga.js        liga: ranking, etapas, Deck x Deck, decks
assets/deckpicker.js  campo de deck com busca
assets/organizador.js torneio de cada etapa (aberto dentro da liga)
assets/decklist.js    leitura de listas + Scryfall
assets/auth.js        login, cadastro e usuários
assets/dados.js       comunicação com a planilha
assets/config.js      ← URL do Apps Script
data/decks.js         arquétipos de Pauper (opções do campo "deck")
apps-script/          script da planilha + instruções
```

> Ao mudar CSS/JS, atualize o número `?v=...` nos links das páginas `.html` para os navegadores baixarem a versão nova.
