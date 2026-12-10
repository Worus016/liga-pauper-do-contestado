# Configurar a planilha da liga

O GitHub Pages só mostra os arquivos; quem **guarda** contas, torneios e ligas é uma planilha Google com este script. Ela é só da liga (separada do site pauper-decks).

1. No Google Drive, crie uma planilha nova (ex.: **Liga Pauper do Contestado – dados**).
2. **Extensões → Apps Script**. Apague o conteúdo e cole o arquivo [`Code.gs`](Code.gs). Salve.
3. **Implantar → Nova implantação** → engrenagem → **App da Web**:
   - *Executar como:* **Eu**
   - *Quem pode acessar:* **Qualquer pessoa**
4. Autorize quando o Google pedir e copie a **URL do app da Web** (termina em `/exec`).
5. No GitHub, edite `assets/config.js` e cole a URL entre as aspas:
   ```js
   window.PARTIDAS_API = "https://script.google.com/macros/s/XXXX/exec";
   ```
6. Commit. Em ~1 minuto o site passa a usar a planilha.

As abas da planilha são criadas sozinhas na primeira gravação:

- **Usuarios** – contas (a senha fica só como *hash*; não edite as colunas *hash* e *sal*). A 1ª conta vira administradora.
- **Ligas** – nome, nº de etapas e o torneio de cada etapa.
- **TorEventos / TorInscritos / TorMesas** – torneios (inscrições com deck e lista, pareamentos e resultados).
- **Partidas** – ao encerrar um torneio, as partidas são copiadas para cá (histórico).

## Se mudar o script depois
**Implantar → Gerenciar implantações → lápis → Versão: Nova versão**. Assim a URL continua a mesma.

## Observação
O `Code.gs` é o mesmo do site pauper-decks, então tem funções que esta liga não usa (classificação de decks, mtgtop8). Elas ficam paradas: não é preciso rodar `instalarSincronizacao`.
