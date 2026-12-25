# Arquitetura

O projeto roda no computador do usuário com Node.js 24.10 ou superior. O Node executa o TypeScript diretamente e traz o SQLite, então não há etapa de build nem dependências em produção. `npm ci` instala só o TypeScript e os tipos do Node, usados na checagem.

## Visão geral

```mermaid
flowchart TB
  entradas["<b>Entradas</b><br>Interface web: src/web.ts e web/<br>CLI: src/cli.ts<br>CLI do estudo: src/laercio-cli.ts"]
  gravam["<b>Motores que gravam resultados</b><br>Experimentos · Estudo Laércio · Registro prévio"]
  leem["<b>Motores que só leem o histórico</b><br>Aleatoriedade · Mega da Virada"]
  gerador["<b>Gerador de sorteio</b>"]
  mega[("megasena.sqlite")]
  ibge[("ibge.sqlite")]
  caixa(["API da CAIXA"])
  so(["Gerador criptográfico do sistema"])

  entradas --> gravam & leem & gerador
  gravam <--> mega
  mega --> leem
  ibge -->|Estudo Laércio| gravam
  caixa -->|importação| mega
  so --> gerador
```

A interface e as CLIs usam os mesmos motores e bancos. A interface atende a todos os motores, `src/laercio-cli.ts` atende só ao Estudo Laércio e `src/cli.ts` atende aos demais. Um estudo gravado pela CLI abre na web, e o contrário também vale.

## Módulos

| Arquivo | Responsabilidade |
| --- | --- |
| [`src/history.ts`](../src/history.ts) | Formato e validação de um concurso |
| [`src/database.ts`](../src/database.ts) | `Store`: histórico, experimentos, estudos e registros no SQLite |
| [`src/caixa.ts`](../src/caixa.ts) | Importação incremental da API oficial |
| [`src/example.ts`](../src/example.ts) | Dez concursos fictícios |
| [`src/demographics.ts`](../src/demographics.ts) | Cache das séries do IBGE e dos feriados |
| [`src/simulation.ts`](../src/simulation.ts) | Sorteio sem reposição, geradores com seed e do Delphi, e avaliação cronológica do MVP |
| [`src/experiments.ts`](../src/experiments.ts) | Execução, gravação e resumo dos experimentos |
| [`src/randomness.ts`](../src/randomness.ts) | Testes de aleatoriedade e funções estatísticas |
| [`src/virada.ts`](../src/virada.ts) | Ranking das viradas e comparação com o acaso |
| [`src/generator.ts`](../src/generator.ts) | Jogos aleatórios sem seed |
| [`src/laercio.ts`](../src/laercio.ts) | Fórmulas, avaliação e relatório do Estudo Laércio |
| [`src/laercio-tactics.ts`](../src/laercio-tactics.ts) | Amostragem ponderada, táticas fixas, repetições e bolões |
| [`src/shrinkage.ts`](../src/shrinkage.ts) | Frequência bayesiana com encolhimento |
| [`src/registration.ts`](../src/registration.ts) | Registro prévio, hash e pontuação |
| [`src/web.ts`](../src/web.ts) | Servidor HTTP local e API |
| [`src/cli.ts`](../src/cli.ts) e [`src/laercio-cli.ts`](../src/laercio-cli.ts) | Comandos do terminal |

A pasta `web/` tem um HTML e um JavaScript por aba, com `ui.js` e `styles.css` compartilhados e sem framework. A pasta `research/` guarda as cópias verificadas do IBGE e da ordem de saída das bolas.

## Bancos locais

Os arquivos ficam em `data/`, fora do Git. São criados na primeira abertura.

| Banco | Tabela | Conteúdo |
| --- | --- | --- |
| `megasena.sqlite` | `contests` | Concursos por fonte, `caixa` ou `exemplo` |
| | `experiments` | Fonte, seed, período e versão do motor de cada experimento |
| | `results` | Dezenas e acertos por experimento, concurso e estratégia |
| | `research_runs` | Relatórios do Estudo Laércio em JSON |
| | `registrations` | Previsões congeladas, com hash SHA-256, uma por concurso e regra |
| `ibge.sqlite` | `series` | Ano de referência, data de divulgação e fonte de cada série |
| | `observations` | Valores das séries |

Os testes de aleatoriedade, a análise da virada e o gerador não gravam nada.

### Importação da CAIXA

A importação começa depois do último concurso gravado. Baixa lotes de 30 concursos, com até seis consultas simultâneas, e grava cada lote numa transação. Cada consulta tem limite de 15 segundos e até três tentativas para falhas de rede, HTTP 429 e erros 5xx. Um lote com lacuna, data fora de ordem ou divergência do que já está gravado é cancelado inteiro, e os lotes anteriores continuam salvos.

## Aleatoriedade e reprodução

As simulações usam `randomFor(seed, chave)`. O par passa por SHA-256, e os primeiros 32 bits iniciam o Mulberry32. A chave separa os usos, de modo que a mesma seed gera sequências diferentes em cada um:

| Uso | Chave |
| --- | --- |
| Experimentos | `concurso=N` |
| Estudo Laércio | `laercio/concurso=N` |
| Bolões do Estudo Laércio | `laercio/fechamento/concurso=N` |
| Correção pela escolha | `laercio/selecao/simulacao=N` |
| Teste de pares | `aleatoriedade/simulacao=N` |
| Mega da Virada | `virada/simulacao=N` |
| Registro prévio | `registro/concurso=N` |

A regra **Data às 20h** usa o gerador do Delphi 7, e o [gerador de sorteio](gerador.md) usa o do sistema, sem seed.

## API local

O servidor escuta só em `127.0.0.1`, na porta 4173 por padrão. Ele recusa outros endereços no cabeçalho `Host` e, nos `POST`, outras origens. As respostas da API são JSON e não ficam em cache.

| Método e rota | Campos | Devolve |
| --- | --- | --- |
| `GET /api/estado` | — | Históricos, experimentos salvos e andamento da importação |
| `POST /api/importar` | `source` | Importa o exemplo ou inicia a atualização da CAIXA |
| `POST /api/experimentos` | `source`, `seed`, `from`, `through`, `fitThrough` | ID do experimento |
| `GET /api/experimentos/ID` | — | Experimento, resultados e resumo |
| `GET /api/laercio` | — | Séries do cache, limites e estudos salvos |
| `POST /api/laercio` | `seed`, `seedCount`, `mode`, `from`, `through`, `fitThrough`, `selectionSimulations` | ID do estudo |
| `GET /api/laercio/ID` | — | Relatório do estudo |
| `GET /api/aleatoriedade` | `fonte`, `de`, `ate`, `blocos`, `simulacoes`, `seed` na URL | Relatório dos testes |
| `GET /api/virada` | — | Ranking, comparação com o acaso e edições |
| `GET /api/registros` | — | Registros e desempenho por regra |
| `POST /api/registros` | `seed` | Concurso registrado e hashes |
| `POST /api/gerador` | `count`, de 1 a 20 | Jogos e horário |

Os campos dos `POST` vão num objeto JSON de até 8 KB. Os erros trazem `message` em português:

| Código | Situação |
| --- | --- |
| 400 | Campo inválido |
| 403 | Endereço ou origem fora da interface local |
| 404 | Página, experimento ou estudo inexistente |
| 409 | Histórico insuficiente ou concurso já registrado |
| 413 e 415 | Corpo grande demais ou que não é JSON |
| 500 | Erro interno, com detalhes no terminal |

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run web` | Inicia a interface. Aceita `--porta`, `--db` e `--ibge-db`. |
| `npm run mega -- importar` | Atualiza o histórico oficial, ou carrega o fictício com `--exemplo` |
| `npm run mega -- rodar` | Roda e grava um experimento |
| `npm run mega -- comparar` | Reabre um experimento |
| `npm run mega -- aleatoriedade` | Roda os testes de aleatoriedade |
| `npm run mega -- virada` | Analisa as Megas da Virada |
| `npm run mega -- gerar` | Sorteia jogos |
| `npm run mega -- registrar` e `registros` | Congela e avalia previsões |
| `npm run estudo:laercio` | Roda ou reabre um Estudo Laércio |

`npm run mega -- --help` lista as opções dos comandos `mega`.

## Testes

`npm run typecheck` confere os tipos e `npm test` roda a suíte com o executor do Node, sem rede e com bancos temporários ou em memória.

| Arquivo | Cobertura |
| --- | --- |
| [`history.test.ts`](../tests/history.test.ts) | Importação, lotes e validação |
| [`simulation.test.ts`](../tests/simulation.test.ts) | Estratégias, seeds, isolamento do futuro e gerador do Delphi |
| [`randomness.test.ts`](../tests/randomness.test.ts) | Estatísticas e testes de aleatoriedade |
| [`virada.test.ts`](../tests/virada.test.ts) | Edições, ranking, repetições e médias exatas |
| [`generator.test.ts`](../tests/generator.test.ts) | Jogos válidos, frequência, execuções diferentes e aviso |
| [`laercio.test.ts`](../tests/laercio.test.ts) | Fórmulas, amostragem, Brier e cache do IBGE |
| [`shrinkage.test.ts`](../tests/shrinkage.test.ts) | Frequência bayesiana |
| [`registration.test.ts`](../tests/registration.test.ts) | Congelamento, prazo, hash e pontuação |
| [`web.test.ts`](../tests/web.test.ts) | Fluxos HTTP da interface |

## Como acrescentar uma aba

1. Escreva o motor em `src/`, com uma função que recebe os dados e devolve o relatório.
2. Crie `web/nome.html` e `web/nome.js` e registre os dois em `assets`, no `src/web.ts`.
3. Acrescente a rota da API no `src/web.ts` e o comando equivalente no `src/cli.ts`.
4. Inclua o link no menu de todos os HTML de `web/`.
5. Cubra o motor e a rota com testes e atualize o README e esta página.
