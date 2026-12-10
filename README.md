# Liga Pauper do Contestado

Site da liga de **Magic: The Gathering – Pauper**: etapas, ranking geral, decks e listas de cada jogador (cartas pelo Scryfall). Publicado pelo GitHub Pages, com os dados numa planilha Google própria.

## Páginas

- **Liga** (`index.html`) — ranking geral, etapas, decks e listas. Com uma liga só, abre direto nela.
  - **Ranking geral**: soma dos pontos do suíço de todas as etapas (vitória 3, empate 1, bye 3; top cut não soma), pontos por etapa (E1…E6), etapas vencidas e desempates OMW%, GW% e OGW% sobre todas as partidas da liga.
  - **Etapas**: data, local, situação, campeão e top 4 de cada etapa.
  - **Decks e listas**: deck de cada jogador em cada etapa e a lista com as cartas do Scryfall, mais o metagame da liga. O deck fica oculto para os outros até a etapa terminar.
  - **Organizar** (quem criou a liga e admins): criar o torneio de cada etapa, vincular/desvincular torneios, renomear, nº de etapas.
- **Torneios** (`organizador.html`) — cada etapa é um torneio: inscrição com deck e lista, pareamento suíço automático, cronômetro, cada jogador reporta a própria mesa, classificação e top cut.

## Contas

Sem login, o site mostra só a tela de entrar. Cada jogador cria conta com nick e senha. **A primeira conta criada é a administradora** — crie a sua antes de divulgar o link. Admins gerenciam usuários (👤 seu nick → Gerenciar usuários).

## Primeira configuração

1. **Planilha**: siga [`apps-script/LEIA-ME.md`](apps-script/LEIA-ME.md) e cole a URL do Apps Script em `assets/config.js`.
2. **GitHub Pages**: Settings → Pages → *Deploy from a branch* → `main` / `(root)` → Save. O endereço fica `https://worus016.github.io/liga-pauper-do-contestado/`.
3. No site: crie sua conta (vira admin) → **+ Criar liga** (6 etapas) → **Organizar** → **+ Criar torneio** da Etapa 1 → divulgue o link para as inscrições.

## Estrutura

```
index.html            Liga
organizador.html      Torneios (etapas)
assets/liga.js        lógica da Liga
assets/organizador.js lógica dos torneios
assets/decklist.js    leitura de listas + Scryfall
assets/auth.js        login, cadastro e usuários
assets/dados.js       comunicação com a planilha
assets/config.js      ← URL do Apps Script
data/decks.js         arquétipos de Pauper (opções do campo "deck")
apps-script/          script da planilha + instruções
```

> Ao mudar CSS/JS, atualize o número `?v=...` nos links das páginas `.html` para os navegadores baixarem a versão nova.
