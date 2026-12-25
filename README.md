# Mega-Sena Analiser

Laboratório local em TypeScript e SQLite para comparar regras de simulação com o histórico oficial da Mega-Sena. A interface web e a CLI usam os mesmos motores e bancos. O projeto funciona no computador do usuário, sem login, hospedagem ou integração com apostas. Seu objetivo é medir coincidências e avaliar hipóteses em concursos já realizados. Um gerador à parte sorteia jogos ao acaso, sem usar o histórico.

## Origem do projeto

A ideia original era ler os concursos desde o primeiro e tentar reproduzi-los, sorteio a sorteio, com regras computacionais. O código Delphi está no projeto `MegaSena Analiser`, ao lado de `D_MEGA.HTM`. O MVP reaproveita as ideias identificadas no código com uma arquitetura própria.

| No Delphi | O que o código fazia |
| --- | --- |
| Importação | `BitBtn1Click` lia o HTML local, preenchia a grade com resultados e premiação e gerava gráficos. Também havia ações para salvar e reabrir os dados locais. |
| Estatísticas | Contava as dezenas mais sorteadas e cruzava frequência e premiação com mês, semana do mês e dia da semana. O código atribuía um peso por número de ganhadores, mas a lista usada para ordenar aquele gráfico era incrementada por contagem simples. |
| Teste de Fé | `BitBtn2Click` tentava usar a data de cada concurso às 20h como semente. Chamava `Randomize` logo após definir `RandSeed`, permitia repetições e tinha uma condição de saída que impedia o fluxo normal de terminar. A aba e o botão estavam ocultos. |

A estratégia **Data às 20h** preserva a hipótese explicitamente tentada no Delphi. A estratégia **Frequência** é uma regra nova a partir do gráfico de dezenas mais sorteadas. O sorteio **Uniforme** e a avaliação cronológica foram introduzidos no MVP.

## Interface web local

Na raiz do projeto, use Node.js 24.10 ou superior e inicie o servidor.

```sh
npm run web
```

Abra o painel local. A aba **Experimentos** lista as execuções do MVP, a aba **Estudo Laércio** lista as análises demográficas, a aba **Aleatoriedade** testa os sorteios oficiais, a aba **Mega da Virada** compara as repetições das viradas com o acaso, a aba **Registro prévio** congela previsões antes do sorteio e a aba **Gerador** sorteia jogos aleatórios. Os comandos aceitam `--porta`, `--db` e `--ibge-db` para indicar os caminhos ou a porta. [Experimentos](http://127.0.0.1:4173/) · [Estudo Laércio](http://127.0.0.1:4173/laercio) · [Aleatoriedade](http://127.0.0.1:4173/aleatoriedade) · [Mega da Virada](http://127.0.0.1:4173/virada) · [Registro prévio](http://127.0.0.1:4173/registro) · [Gerador](http://127.0.0.1:4173/gerador)

- Em **Histórico**, escolha os resultados oficiais ou o exemplo fictício. A atualização da CAIXA roda em segundo plano e mostra o progresso dos lotes gravados.
- Em **Novo experimento**, informe a seed e, se quiser, os limites do período. O painel mostra o corte cronológico antes de rodar e abre a comparação quando a execução é salva.
- Em **Concurso a concurso**, cada página mostra até quatro concursos, do mais recente ao mais antigo. Escolha a fase, busque um número ou use a primeira, a última e até duas páginas vizinhas de cada lado da atual. As reticências indicam páginas omitidas. As dezenas em verde coincidem com o resultado observado.
- Em **Estudo Laércio**, informe a **Seed base**, o **Número de seeds** (de 1 a 256) e os números do **Concurso inicial** e do **Concurso final**. Em **Ajuste e teste**, você pode escolher até qual concurso vai o ajuste. Em **Paridade sem reajuste**, o período inteiro entra no teste das duas regras fixas e do uniforme. **Amostras por seed** mostra a média de acertos e a frequência de zero acertos. Abra uma fórmula para ver as dezenas e os acertos da seed base ao lado do uniforme, concurso a concurso. [Metodologia e resultados das seeds](docs/laercio-seeds.md)
- Em **Aleatoriedade**, escolha a fonte, o período, o número de blocos e as simulações do teste de pares. Os testes rodam na hora e não ficam gravados. [Testes de aleatoriedade](docs/aleatoriedade.md)
- Em **Mega da Virada**, veja o ranking das dezenas, a comparação com o acaso e os sorteios de cada ano. A página usa só o histórico oficial.
- Em **Gerador**, escolha **Mega-Sena** ou **Mega da Virada** e de 1 a 20 jogos. A lista some ao recarregar a página.
- A lista **Estudo salvo** mostra primeiro os períodos que terminam nos concursos mais recentes. Se dois estudos terminam no mesmo concurso, o último a ser salvo aparece primeiro.

Mantenha o terminal aberto durante o uso. Se a página perder a conexão, execute `npm run web` novamente e clique em **Reconectar**. Use `Ctrl+C` no terminal para parar o servidor.

## Linha de comando

Use Node.js 24.10 ou superior e rode os comandos na raiz do projeto. O Node executa o TypeScript diretamente e inclui o SQLite. `npm ci` instala as dependências usadas na checagem de tipos.

```sh
npm run mega -- importar
npm run mega -- rodar --seed estudo-1
npm run mega -- comparar --id 1 --detalhes
```

O banco padrão é `data/megasena.sqlite`. Use `--db CAMINHO` em qualquer comando para escolher outro arquivo. `rodar` exibe o ID que `comparar` usa para reabrir uma execução. `--detalhes` mostra data, estratégia, dezenas simuladas, dezenas observadas e número de coincidências por concurso. Use `--help` para ver as opções.

Para experimentar sem rede, importe e avalie os dez concursos fictícios integrados.

```sh
npm run mega -- importar --exemplo
npm run mega -- rodar --exemplo --seed demonstracao --ajuste-ate 7 --detalhes
```

## Histórico e persistência

- Na primeira importação, a CLI ou a web consulta a API oficial desde o concurso 1. As atualizações acrescentam concursos ao mesmo arquivo. A carga usa lotes transacionais e retoma do último lote gravado se houver falha. `importar --ate 100` limita a busca ao concurso 100 e usa o banco local se o trecho já estiver completo. A primeira carga real recebeu HTTP 403 e completou os 3.096 concursos ao repetir o comando. [Portal da Mega-Sena](https://loterias.caixa.gov.br/Paginas/Mega-Sena.aspx) · [API oficial, concurso 1](https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/1)
- Cada concurso tem número, data válida e seis dezenas distintas entre 1 e 60. O importador verifica a numeração contínua desde o concurso 1 e a ordem das datas. Reimportações idênticas são idempotentes. Um registro divergente em um lote cancela o lote. A reconciliação de retificações oficiais fica pendente.
- O SQLite separa as fontes `caixa` e `exemplo`. A interface e a CLI identificam os concursos de demonstração como **fictícios**. O histórico da CAIXA já gravado continua disponível durante falhas de rede.
- Em `data/megasena.sqlite`, `contests` guarda os sorteios, `experiments` e `results` guardam as execuções do MVP, e `research_runs` guarda as execuções detalhadas do Estudo Laércio. Uma execução registra seus limites, seed, regras ou versão do motor, dezenas simuladas e pontuações. A versão 4 do estudo também salva a lista de seeds e os totais de acertos e de zeros por fórmula e fase. Os dois tipos de execução têm seus próprios IDs de consulta.

## Regras do MVP

| Estratégia | Regra |
| --- | --- |
| `uniforme` | Sorteia seis dezenas sem reposição. O gerador é inicializado pela seed e pelo número do concurso. Cada combinação tem a mesma chance de ser simulada em um sorteio uniforme. |
| `data-20h` | A partir do motor v2, emula o gerador do Delphi 7. Usa como `RandSeed` os 16 bits baixos dos segundos entre 30/12/1899 e a data do concurso às 20h, como o `BitBtn2Click`, e sorteia `Random(60) + 1` até reunir seis dezenas distintas. A seed do experimento não entra nesta regra, como no Delphi. No motor v1, a regra passava a data e a seed por SHA-256 e Mulberry32 e era equivalente a mais um sorteio uniforme. |
| `frequencia` | Escolhe as seis dezenas mais frequentes entre os concursos anteriores. A seed desempata no limite das seis dezenas. Com histórico vazio, as 60 empatam e a combinação coincide com a do uniforme. |

O motor do MVP está na versão 2. Experimentos gravados com o motor v1 mantêm suas dezenas e pontuações. O gerador com seed e a avaliação ficam em [`src/simulation.ts`](src/simulation.ts). Repetir a seed e o período com a mesma versão e o mesmo histórico reproduz as dezenas e os acertos.

## Avaliação e leitura dos números

Por padrão, os primeiros 80% dos concursos do recorte, arredondados para baixo, formam o ajuste, e o trecho final forma o teste. Escolha o corte antes de consultar os resultados da avaliação. Por exemplo, este comando mede os concursos 1000 a 2000, com teste a partir de 1801. Os concursos 1 a 999 também entram no histórico disponível para o primeiro sorteio do recorte.

```sh
npm run mega -- rodar --seed estudo-1 --de 1000 --ajuste-ate 1800 --ate 2000
```

Para cada concurso, as três estratégias geram uma combinação. A pontuação é calculada depois, pela interseção com as dezenas observadas, e só então o resultado passa a compor o histórico da rodada seguinte. A regra fica fixa durante o teste. A frequência é recalculada conforme saem os resultados, inclusive dentro do trecho de teste. Na estratégia `data-20h`, a data oficial é o único dado de calendário do concurso avaliado e as 20h são uma convenção fixa herdada do Delphi.

### Gerador do Delphi (motor v2)

O `Random` do Delphi é um gerador congruencial linear de 32 bits: `RandSeed := RandSeed × $08088405 + 1`, e `Random(n)` devolve `(Cardinal(RandSeed) × n) shr 32`. O motor v2 reproduz essa aritmética em [`src/simulation.ts`](src/simulation.ts). Os testes conferem a sequência conhecida a partir de `RandSeed = 0` (1/2³² e depois 134.775.814/2³²). A semente segue o `BitBtn2Click` de `UMain.pas`, compilado no Delphi 7 com `{$R-}`. A linha `mSec := Trunc(StrToDateTime(FormatDateTime('dd/mm/yyyy', DataSorteio) + ' 20:00:00') * 86400)` dá os segundos desde 30/12/1899, e `mSec` é um `Word`, que guarda só os 16 bits baixos. A semente do concurso 1 (11/03/1996) é 42.944, e só existem 65.536 sementes possíveis. Cada dezena vinha de `RandomFrom(aDEZENAS)`, que no Delphi 7 é `Random(60)`.

O código original tinha dois desvios que a emulação não copia. Ele fazia `RandSeed := pnSemente` antes de cada uma das seis dezenas, o que repetiria a mesma dezena seis vezes. Logo depois, chamava `Randomize`, que trocava a semente pelo relógio e tornava o resultado irreproduzível. A emulação define a semente uma vez por concurso, sorteia em sequência e descarta repetições. É o que o teste pretendia fazer.

Em 09/12/2026, um experimento com a seed `estudo-1`, ajuste até 2.476 e teste de 2.477 a 3.096 deu **0,584** acerto médio no ajuste e **0,577** no teste para a regra do Delphi. O uniforme deu 0,612 e 0,569. Nos 3.096 concursos, a regra do Delphi nunca acertou mais de quatro dezenas. Um gerador determinístico alimentado pela data não tem relação com o globo físico, e o resultado é compatível com o acaso.

- **Acertos da seed** é a quantidade de dezenas em comum entre uma combinação simulada e o resultado oficial. Varia de 0 a 6. No MVP, as médias e os histogramas vêm dessas combinações.
- **Brier** é a métrica principal do Estudo Laércio a partir da versão 6. Para um concurso, soma `(p − y)²` nas 60 dezenas, em que `p` é a probabilidade de inclusão que a fórmula dá à dezena e `y` vale 1 se ela saiu e 0 se não saiu. Menor é melhor. O uniforme marca 5,4 em todo concurso. É uma regra de pontuação própria: o valor esperado só melhora quando as probabilidades se aproximam das verdadeiras. O **ganho vs. uniforme** é `1 − Brier / 5,4`.
- **Acertos esperados** era a métrica principal até a versão 5 e continua no relatório. Para um concurso, soma as probabilidades de inclusão das seis dezenas oficiais ao considerar todas as combinações que a fórmula poderia gerar. A tabela de comparação usa a média dessa pontuação por concurso. A seed altera a combinação de demonstração, e a média esperada permanece a mesma.
- **Amostras por seed** usa uma combinação por seed, concurso e fórmula. Em cada fase, a média de acertos divide o total de dezenas coincidentes pelo número de combinações simuladas, e a frequência de zero acertos divide a contagem de combinações sem coincidências pelo mesmo total. A diferença na frequência de zeros aparece em pontos percentuais.
- **0,6 no uniforme** vem de seis dezenas oficiais com probabilidade individual de inclusão de `6/60`, somando `6 × 6/60 = 0,6` acerto esperado por concurso. Na escala de coincidências, divide-se pelo máximo de seis acertos. Assim, **0 acerto equivale a 0%**, **0,3 a 5%**, **0,6 a 10%** e **6 a 100%**. Essa porcentagem mede a fração média de dezenas coincidentes. A chance de acertar as seis de uma vez é outra métrica.
- **Δ vs. uniforme** subtrai a média do uniforme da média da fórmula na mesma fase. A CLI do MVP também mostra a distribuição de 0 a 6 acertos. Para interpretar o teste fora da amostra, mantenha as escolhas feitas no ajuste.

## Testes de aleatoriedade

A aba **Aleatoriedade** e o comando `npm run mega -- aleatoriedade` medem os próprios sorteios contra o sorteio uniforme, sem passar por fórmulas de previsão. Os sete testes cobrem a frequência das 60 dezenas, a paridade, as dezenas de 1 a 30, as dezenas consecutivas, a soma, as repetições do concurso anterior e a frequência dos 1.770 pares. Os p são corrigidos pelo método de Holm. O teste de frequência também é repetido em blocos consecutivos do período. O motor fica em [`src/randomness.ts`](src/randomness.ts).

No histórico completo de 09/12/2026, só a frequência das dezenas ficou abaixo de 0,05 após a correção (p ajustado 0,0225). O desvio não aparece de forma consistente nos blocos, e a escolha cronológica das seis mais sorteadas teve 0,599 acerto médio por concurso. [Método, resultados e leitura](docs/aleatoriedade.md)

```sh
npm run mega -- aleatoriedade
npm run mega -- aleatoriedade --de 2000 --ate 3096 --blocos 4 --detalhes
```

## Mega da Virada

A aba **Mega da Virada** e o comando `npm run mega -- virada` contam as dezenas dos sorteios de fim de ano desde 2009, a primeira edição, e comparam as repetições com o acaso. A edição é identificada pela data: 31/12, ou 01/01 do ano seguinte quando o sorteio atrasa. O concurso 2955, da Virada de 2025, foi sorteado em 01/01/2026. Novas edições entram na conta quando o histórico é importado. O motor fica em [`src/virada.ts`](src/virada.ts).

O **esperado no acaso** do ranking vem da distribuição binomial, com chance de 6/60 por dezena em cada virada. As outras medidas são comparadas com 10.000 históricos simulados, com o mesmo número de sorteios uniformes e a seed `virada-1`. A **faixa de 95%** vai do percentil 2,5 ao 97,5 das simulações.

Nas 17 edições de 2009 a 2025, as dezenas 10 e 33 saíram cinco vezes cada, a 05 saiu quatro e oito nunca saíram (07, 08, 26, 28, 39, 44, 54 e 60).

| Medida | Nas viradas | Média no acaso | Faixa de 95% no acaso |
| --- | ---: | ---: | ---: |
| Vezes que saiu a dezena mais sorteada | 5 | 5,1 | 4 a 7 |
| Dezenas que nunca saíram | 8 | 10,0 | 6 a 15 |
| Viradas com dezena do ano anterior | 8 de 16 | 7,7 | 4 a 12 |
| Dezenas repetidas do ano anterior | 8 | 9,6 | 4 a 15 |
| Desigualdade entre as dezenas (qui-quadrado) | 49,2 | 59,1 | 40,2 a 81,4 |

Todas as medidas ficam dentro da faixa comum do acaso. As dezenas mais sorteadas não têm vantagem na próxima virada.

```sh
npm run mega -- virada
npm run mega -- virada --detalhes
```

## Gerador de sorteio

A aba **Gerador** e o comando `npm run mega -- gerar` sorteiam jogos de seis dezenas para a Mega-Sena ou para a Mega da Virada. **O jogo gerado não é garantia de vitória.** Todo jogo de seis dezenas tem a mesma chance de acertar a sena, 1 em 50.063.860, nas duas modalidades. Como as duas sorteiam seis dezenas entre 60 da mesma forma, a modalidade só identifica o jogo na tela.

Os números vêm de `crypto.randomInt`, o gerador criptográfico do Node, alimentado pela entropia do sistema operacional. Diferente das simulações do projeto, ele não tem seed, não consulta o histórico e não grava os jogos. Por isso, reiniciar o servidor não repete a sequência. Os jogos de um mesmo pedido são sempre distintos. Entre pedidos diferentes, uma repetição continua possível, com a chance de qualquer outra combinação. O código fica em [`src/generator.ts`](src/generator.ts).

```sh
npm run mega -- gerar
npm run mega -- gerar --virada --jogos 5
```

## Registro prévio

Todos os testes acima olham para concursos já sorteados, e muitos períodos já foram consultados mais de uma vez. O registro prévio congela as regras antes do próximo concurso. `npm run mega -- registrar`, ou o botão da aba **Registro prévio**, grava para o concurso seguinte ao último importado as 60 probabilidades de inclusão e seis dezenas de demonstração de cada regra, com a hora e um hash SHA-256 do conteúdo. As regras são uniforme, frequência bayesiana, quentes e frias de 25 concursos, quentes de 100 e cinco fixas com sexta ímpar. Todas usam só o histórico até a véspera. O motor fica em [`src/registration.ts`](src/registration.ts).

Depois do sorteio, importe o histórico e rode `npm run mega -- registros`. Cada registro recebe acertos, acertos esperados e Brier. Ficam de fora os registros gravados a partir das 20h de Brasília do dia do sorteio e os que tiverem o conteúdo alterado, detectados pelo hash. O resumo acumula o ganho de Brier de cada regra em relação ao uniforme, com IC 95% por concurso. Cada concurso aceita um registro. Repetir o registro a cada sorteio é o que acumula evidência.

```sh
npm run mega -- registrar
npm run mega -- importar
npm run mega -- registros --detalhes
```

## Estudo Laércio

Laércio é o personagem do relato que motivou o estudo. Sua história dizia que a máquina poderia identificar as bolas pelo peso e dar menos chance a dezenas muito apostadas, talvez associadas a aniversários, idades, nascimentos, óbitos e datas comemorativas. O estudo trata isso como uma hipótese e mede associações com **aproximações populacionais**. O peso físico das bolas e as escolhas reais dos apostadores por dezena exigiriam evidências próprias. A CAIXA descreve um globo com 60 bolas e acompanhamento por auditores. Em nota à imprensa, informou que a análise metrológica verifica a equivalência de peso e medida. [Regras da CAIXA](https://loterias.caixa.gov.br/Paginas/regras-sorteios.aspx) · [Checagem da Lupa com a nota da CAIXA](https://www.agencialupa.org/jornalismo/2025/01/06/policia-federal-nao-esta-investigando-sorteio-da-mega-da-virada/)

O recorte padrão reúne os 100 concursos que eram os mais recentes em 09/12/2026. O **ajuste vai de 2997 a 3066** e escolhe a fórmula pelo menor Brier médio nos 70 concursos. Estudos salvos até a versão 5 usavam a maior média esperada e são reabertos com esse critério. O **teste vai de 3067 a 3096**, com 30 concursos. As outras fórmulas exibidas no teste servem como comparação exploratória.

Em **Ajuste e teste**, os limites são inclusivos. Se o corte ficar em branco, os primeiros 70% dos concursos, arredondados para baixo, entram no ajuste. O modo usa o calendário de 2026, exige que as séries do cache já estivessem publicadas antes do primeiro concurso do recorte e precisa de 100 concursos anteriores e pelo menos dois em cada fase. Em **Paridade sem reajuste**, qualquer intervalo contínuo do histórico oficial importado pode ser avaliado com as duas regras fixas e o uniforme. As regras de paridade usam as dezenas da seção abaixo e dispensam o cache demográfico.

```sh
npm run estudo:laercio -- --somente-cache
npm run estudo:laercio
npm run estudo:laercio -- --seed minha-demonstracao
npm run estudo:laercio -- --seed laercio-1 --seeds 64
npm run estudo:laercio -- --de 3000 --ate 3090 --ajuste-ate 3050
npm run estudo:laercio -- --paridade --de 2797 --ate 2896 --seed laercio-1 --seeds 64
npm run estudo:laercio -- --id 1
npm run estudo:laercio -- --id 4
npm run estudo:laercio -- --id 6
npm run --silent estudo:laercio -- --id 1 --json
```

### Cache demográfico

| Série nacional | Referência | Registros no cache |
| --- | --- | ---: |
| SIDRA 2680, nascimentos | Registro Civil 2024 | 12 meses |
| SIDRA 2681, óbitos | Registro Civil 2024 | 12 meses |
| SIDRA 9514, população por idade simples | Censo 2022, idades de 14 a 56 anos | 43 idades |
| Feriados nacionais | Calendário federal de 2026 | 10 datas |

As tabelas `series` e `observations` de `data/ibge.sqlite` armazenam os 77 registros, seus anos de referência, datas de divulgação e URLs. A primeira abertura inicializa o cache a partir da [cópia verificada](research/laercio-ibge.json). Os estudos consultam o SQLite local e verificam se as fontes foram publicadas antes do recorte. Use `--ibge-db CAMINHO` para selecionar outro arquivo. [Registro Civil 2024](https://www.ibge.gov.br/estatisticas/sociais/populacao/9110-estatisticas-do-registro-civil) · [Censo 2022](https://www.ibge.gov.br/estatisticas/sociais/populacao/22827-censo-demografico-2022.html?edicao=38166&t=resultados) · [Calendário federal de 2026](https://legis.sigepe.gov.br/sigepe-bgp-ws-legis/legis-service/download/?id=0026440285-ALPDF%2F2025)

### Como as fórmulas funcionam

- **Frequência de 25 ou 100 concursos.** Para uma janela de `W` concursos anteriores, padroniza a contagem `c` de cada dezena como `(c − 0,1 × W) / √(0,09 × W)` e limita o valor a ±2. Coeficiente positivo favorece as mais frequentes. Coeficiente negativo favorece as menos frequentes.
- **Nascimentos.** Converte os totais mensais de 2024 em registros por dia. Soma essas médias para cada dia do mês que existe em 2026 e cria também um perfil mensal para as dezenas de 1 a 12. A fórmula usa 0,6 do perfil padronizado do dia, 0,25 do perfil padronizado do mês e reforços de 0,75 e 0,4 para o dia e o mês do concurso. Os reforços são ajustados pela razão entre a média diária do mês e a média diária anual.
- **Idades.** Aproxima a quantidade de pessoas que completariam idades de 18 a 60 anos em 2026 deslocando em quatro anos as idades observadas no Censo de 2022. Atribui zero antes da padronização às dezenas fora dessa faixa.
- **Óbitos.** Usa 0,5 do perfil padronizado de óbitos diários por mês, com os mesmos reforços de 0,75 e 0,4 para o dia e o mês do concurso, ajustados pela razão sazonal de óbitos.
- **Feriados.** Até três dias antes ou depois do feriado, soma um peso para o seu dia e metade desse peso para o seu mês. O peso é `1 − distância em dias / 4`.

Os perfis demográficos padronizados usam a média e o desvio-padrão das 60 dezenas, com limite de ±2. O peso de uma dezena é a exponencial da soma dos perfis multiplicados pelos coeficientes da fórmula. A probabilidade de um conjunto de seis dezenas distintas é proporcional ao produto dos seis pesos. A amostragem calcula as probabilidades de inclusão por programação dinâmica. As fórmulas compartilham a mesma sequência de números aleatórios por concurso para comparar a amostra da seed em condições semelhantes. A regra e seu cálculo completo ficam em [`src/laercio.ts`](src/laercio.ts).

### Fórmulas e resultado do estudo #1

A **penalidade demográfica** aplica `−0,18` individualmente a nascimentos, idades, óbitos e feriados. Coeficientes ausentes valem zero. Os resultados abaixo são acertos esperados por concurso com o recorte fixo.

| Fórmula | Coeficientes ativos | Ajuste | Teste |
| --- | --- | ---: | ---: |
| Uniforme | Todos zero | 0,6000 | 0,6000 |
| Quentes · 25 anteriores | 25 com +0,45 | 0,6239 | 0,6028 |
| Frias · 25 anteriores | 25 com −0,45 | 0,5824 | 0,5936 |
| Quentes · 100 anteriores | 100 com +0,45 | 0,6025 | 0,6003 |
| Frias · 100 anteriores | 100 com −0,45 | 0,5924 | 0,6007 |
| Evitar datas de nascimento | Nascimentos com −0,45 | 0,5952 | 0,5909 |
| Evitar idades mais numerosas | Idades com −0,45 | 0,6055 | 0,5925 |
| Evitar números associados aos óbitos | Óbitos com −0,45 | 0,6003 | 0,6007 |
| Evitar datas de feriados | Feriados com −0,45 | 0,6002 | 0,6011 |
| Demografia · reduzir peso | Penalidade demográfica | 0,6005 | 0,5941 |
| Demografia · aumentar peso | Cada perfil demográfico com +0,18 | 0,6000 | 0,6056 |
| **Demografia + quentes · 25** | Penalidade demográfica e 25 com +0,45 | **0,6260** | **0,5954** |
| Demografia + frias · 25 | Penalidade demográfica e 25 com −0,45 | 0,5815 | 0,5893 |
| Demografia + quentes · 100 | Penalidade demográfica e 100 com +0,45 | 0,6029 | 0,5949 |
| Demografia + frias · 100 | Penalidade demográfica e 100 com −0,45 | 0,5928 | 0,5957 |
| Demografia + frias · 25 e 100 | Penalidade demográfica e −0,225 para cada janela | 0,5872 | 0,5906 |

A regra escolhida no ajuste ficou **0,0046 acerto por concurso abaixo do uniforme no teste**. A melhor média observada depois de abrir o teste foi 0,6056, apenas 0,0056 acima do uniforme. O recorte oferece evidência insuficiente de uma vantagem consistente.

Na amostra da seed `laercio-1`, a regra escolhida fez **0, 0 e 0 acertos** nos concursos 3094, 3095 e 3096. No 3094, dez das 16 fórmulas tiveram um acerto, incluindo a referência uniforme. No 3095 e no 3096, todas as combinações simuladas ficaram em zero. Como as regras compartilham os mesmos números aleatórios por concurso, esses zeros representam amostras relacionadas.

### Táticas simuladas no estudo #2

O estudo #2, versão 2, mantém as 16 regras anteriores e adiciona oito ao recorte 2997–3096. Os cortes de ajuste e teste seguem em 3066 e 3096. Como os dois blocos já tinham sido analisados no estudo #1, os resultados da versão 2 são exploratórios em um teste cronológico cujo período já foi consultado. A Surpresinha é representada pelo uniforme e as regras de dezenas quentes e frias continuam usando os 25 ou 100 sorteios anteriores.

| Fórmula | Regra | Ajuste | Teste |
| --- | --- | ---: | ---: |
| Uniforme | Seis dezenas distintas com chances iguais | 0,6000 | 0,6000 |
| Preferir datas de nascimento | Coeficiente +0,45 para o perfil de nascimentos | 0,6051 | 0,6063 |
| **Repetir seis fixas** | 01, 06, 24, 27 e 28 do relato, mais 02 fixada como controle | **0,7286** | **0,7667** |
| Cinco fixas, sexta livre | As cinco do relato mais uma dentre as 55 restantes, com chances iguais | 0,6982 | 0,7636 |
| Cinco fixas, sexta de calendário | As cinco do relato mais uma dentre as 26 restantes de 1 a 31, com chances iguais | 0,6995 | 0,7679 |
| Três pares e três ímpares | Três de cada grupo, sem reposição | 0,6000 | 0,6000 |
| Sem dezenas consecutivas | Combinação uniforme entre os conjuntos com intervalo mínimo de dois entre dezenas | 0,6002 | 0,5993 |
| Reduzir peso das seis anteriores | Coeficiente −0,45 para as dezenas do concurso anterior | 0,5985 | 0,6047 |
| Reduzir peso das duas últimas na saída | Coeficiente −0,45 apenas para as duas últimas bolas que saíram no concurso anterior | 0,5995 | 0,6000 |

O núcleo fixo vem do relato público sobre um apostador de Maringá, de 2025. As duas listas possíveis para a sexta são controles da simulação. O filtro de paridade e a ausência de consecutivas tornam testáveis os critérios citados nas matérias sobre IA. A regra de seis fixas foi a escolhida no ajuste. Fez 23 acertos nos 30 concursos de teste, ante 18 esperados pelo uniforme. Para uma combinação fixa em 30 sorteios uniformes, a chance de 23 acertos ou mais é de aproximadamente 12,3%. [Relato de Maringá, Mais Goiás](https://www.maisgoias.com.br/brasil/homem-aposta-numeros-com-datas-de-aniversario-da-familia-e-ganha-bolada-na-mega-sena/) · [Critérios citados pela CAIXA Notícias](https://caixanoticias.caixa.gov.br/Paginas/Not%C3%ADcias/2025/12-DEZEMBRO/Mega-da-Virada-2025-quais-numeros-a-Inteligencia-Artificial-aconselha.aspx)

#### Verificação da repetição

A [ordem de saída em cache](research/laercio-ordem-caixa.json) guarda o campo oficial `dezenasSorteadasOrdemSorteio` dos concursos 2996 a 3095. Cada ordem foi conferida contra o conjunto oficial local. A fórmula das duas últimas é avaliada quando todas as ordens necessárias estão disponíveis e coerentes com o histórico. No sorteio uniforme, cada dezena do concurso anterior tem chance de inclusão de 6 em 60 no próximo. O teste unilateral abaixo calcula a chance de observar tantas repetições ou menos sob essa referência.

| Grupo | Transições | Repetições / dezenas analisadas | Esperado | Taxa | p unilateral |
| --- | ---: | ---: | ---: | ---: | ---: |
| Seis dezenas anteriores, recorte | 100 | 59 / 600 | 60 | 9,83% | 0,4779 |
| Duas últimas a sair, recorte | 100 | 21 / 200 | 20 | 10,50% | 0,6492 |
| Seis dezenas anteriores, histórico desde o concurso 1 | 3.095 | 1.798 / 18.570 | 1.857 | 9,68% | 0,0669 |

Entre as duas últimas a sair, o ajuste registrou 15 repetições em 140 dezenas e o teste registrou 6 em 60. O recorte oferece evidência insuficiente de uma chance menor. [Regras oficiais da CAIXA](https://loterias.caixa.gov.br/Paginas/regras-sorteios.aspx)

#### Cobertura de sete bilhetes

O modelo de fechamento sorteia um grupo de sete dezenas e monta todos os sete bilhetes possíveis de seis dezenas daquele grupo. O controle também usa sete bilhetes distintos por concurso, escolhidos uniformemente entre todas as combinações. A métrica é a quantidade de acertos do melhor bilhete por concurso. As duas primeiras colunas abaixo são médias das amostras com a mesma seed. As colunas esperadas usam as distribuições exatas sob o sorteio uniforme.

| Cobertura | Ajuste | Teste | Melhor bilhete esperado | Pelo menos um bilhete com 4+ |
| --- | ---: | ---: | ---: | ---: |
| Sete bilhetes uniformes | 1,6714 | 1,7333 | 1,6039 | 0,304% |
| Fechamento de sete dezenas | 0,6429 | 0,8333 | 0,7000 | 0,099% |

### Dezenas fixas com paridade no estudo #3

A versão 3 mantém as fórmulas do estudo #2 e acrescenta duas regras que garantem três pares e três ímpares. O núcleo fixo é **01, 06, 24, 27 e 28**. O estudo usa a seed `laercio-1`, os concursos 2997 a 3066 no ajuste e os concursos 3067 a 3096 no teste. As médias são descritivas para esse recorte já consultado.

| Fórmula | Regra | Ajuste | Teste |
| --- | --- | ---: | ---: |
| Uniforme | Seis dezenas distintas, com chances iguais | 0,6000 | 0,6000 |
| Seis fixas · três pares e três ímpares | Acrescenta 03, a menor ímpar fora do núcleo, e mantém as seis | 0,6429 | 0,7667 |
| Cinco fixas · sexta ímpar variável | Escolhe a sexta entre as 28 ímpares fora do núcleo, com chances iguais | 0,6934 | 0,7667 |

As duas ficaram **0,1667 acerto esperado por concurso acima do uniforme no teste**. Na amostra da seed, foram 23 acertos para as seis fixas, 21 para a sexta ímpar variável e 21 para o uniforme.

### Várias seeds no estudo #4

O estudo #4 repetiu as 26 fórmulas nos concursos 2997 a 3096 com a seed base `laercio-1` e 63 seeds derivadas. Por fórmula, foram 4.480 combinações simuladas no ajuste e 1.920 no teste. No teste, a regra de seis fixas com três pares e três ímpares obteve média de **0,7667** e **33,33%** de zeros. O uniforme obteve **0,6307** e **50,57%**. Como o recorte já havia sido consultado, a comparação descreve o desempenho nesse histórico. [Resultados, interpretação e análise do concurso 3095](docs/laercio-seeds.md)

### Paridade sem reajuste em outros 100 concursos

O estudo #6 aplicou as mesmas duas regras e as mesmas 64 seeds aos concursos **2797 a 2896**. O período inteiro entrou no teste. Ele exclui o concurso 2897, cuja reportagem motivou a escolha do núcleo fixo. O uniforme obteve **0,6200** acerto médio e **49,83%** de zeros. A regra de seis fixas obteve **0,6400** e **48,00%**, e a de cinco fixas com sexta ímpar, **0,6636** e **45,92%**. [Método, resultados e ressalvas do recorte](docs/laercio-seeds.md#paridade-sem-reajuste-em-outro-período)

### Paridade sem reajuste em 27 blocos históricos

Os estudos #7 a #33 reaplicaram as duas regras e as mesmas 64 seeds em 27 blocos de 100 concursos, de 97 a 2796. Cada regra superou o uniforme em média de acertos em 13 blocos, teve menos zeros em 13 e obteve as duas vantagens no mesmo bloco em 12. [Seleção dos blocos e resultados completos](docs/laercio-blocos.md)

### Brier no lugar da média esperada (versão 6)

A média esperada é uma pontuação linear. Ela premia quem concentra toda a chance numa única combinação. Por isso, as regras de seis e de cinco dezenas fixas lideravam sempre que suas dezenas saíam um pouco mais no recorte. O Brier compara as 60 probabilidades de inclusão com o resultado, então uma combinação fixa paga pelas dezenas que deixou de cobrir. Para uma combinação fixa, o Brier é `12 − 2 × acertos`, com esperança de 10,8 num sorteio uniforme, ante 5,4 do próprio uniforme.

Reexecutar o recorte padrão (2997–3066 no ajuste, 3067–3096 no teste, seed `laercio-1`) com a versão 6 mudou a escolha. A tabela inclui a fórmula de frequência com encolhimento, descrita mais abaixo:

| Fórmula | Ajuste · Brier | Teste · Brier | Ganho vs. uniforme no teste | Teste · média esperada |
| --- | ---: | ---: | ---: | ---: |
| Uniforme | 5,4000 | 5,4000 | 0,00% | 0,6000 |
| **Frequência bayesiana · histórico completo** (escolhida) | **5,3995** | **5,3973** | **+0,049%** | 0,6014 |
| Evitar datas de feriados | 5,3997 | 5,3980 | +0,038% | 0,6011 |
| Quentes · 25 anteriores | 5,4619 | 5,4911 | −1,69% | 0,6028 |
| Demografia + quentes · 25 | 5,4712 | 5,5104 | −2,04% | 0,5954 |
| Cinco fixas · sexta ímpar variável | 9,6490 | 9,5024 | −75,97% | 0,7667 |
| Repetir seis fixas | 10,5429 | 10,4667 | −93,83% | 0,7667 |

A escolhida no ajuste fica a 0,05% do uniforme no teste. Nenhuma fórmula se afasta do uniforme para melhor de forma relevante. Regras que preservam a chance de 6/60 por dezena, como três pares e três ímpares, empatam com o uniforme no Brier. O Brier avalia as probabilidades de cada dezena e não as restrições sobre o conjunto.

### Intervalo por concurso nas amostras por seed

Várias seeds repetem os mesmos concursos. A versão 6 calcula o IC 95% do Δ em relação ao uniforme com uma observação por concurso, pareada com o uniforme, em vez de tratar cada amostra como independente. No estudo #6 (2797–2896, 64 seeds), os intervalos do Δ da média incluem zero para as duas regras de paridade. [Detalhes](docs/laercio-seeds.md)

### Frequência com encolhimento (versão 6)

As fórmulas de quentes e frias usam janelas fixas de 25 ou 100 concursos e um coeficiente de ±0,45 escolhido de antemão. A fórmula **Frequência bayesiana · histórico completo** usa todos os concursos anteriores com uma priori Dirichlet simétrica. O peso de cada dezena é a média a posteriori `(c + α/60) / (M + α)`, em que `c` é a contagem da dezena e `M` o total de dezenas sorteadas até a véspera. A concentração `α` é estimada por máxima verossimilhança marginal com os concursos anteriores ao período e fica fixa durante o estudo. Se nenhum `α` finito explica as contagens melhor que o uniforme, a fórmula vira o uniforme. O código fica em [`src/shrinkage.ts`](src/shrinkage.ts).

Até o concurso 2996, o `α` estimado foi de cerca de **50 mil**, ante cerca de 18 mil dezenas sorteadas. A fórmula, portanto, aproveita cerca de 26% do desvio bruto de cada dezena. Ela foi a escolhida no ajuste do recorte padrão, com ganho de +0,049% no teste. O desvio agregado das frequências, visto na aba Aleatoriedade, aparece aqui como uma inclinação pequena, sem ganho prático: são cerca de 0,0014 acerto a mais por concurso.

### Correção pela escolha entre fórmulas

Escolher a melhor entre 26 ou 27 fórmulas no ajuste favorece a que teve sorte no recorte. Cada estudo da versão 6 repete o processo inteiro em históricos uniformes sintéticos: troca os sorteios do período e dos 100 concursos anteriores por sorteios uniformes com seed, mantém as datas, recalcula as fórmulas, escolhe a de menor Brier no ajuste e mede o ganho dela no teste. O relatório compara o ganho observado com essas simulações. O p é a fração das simulações com ganho igual ou maior. O padrão são 200 simulações. `--simulacoes-selecao N` na CLI muda esse número, e `0` desliga a correção.

No recorte padrão com a seed `laercio-1`, a melhor fórmula do ajuste teve ganho de **+0,009%**, abaixo da média de **+0,028%** que a melhor de 27 obtém por acaso (p = 0,70). No teste, a escolhida teve **+0,049%**, perto do limite do que as simulações produzem (p = 0,080). Os históricos sintéticos substituem todos os concursos desde o primeiro, para que a fórmula bayesiana também parta de um histórico uniforme. Os blocos de paridade também passaram por um teste do sinal. [Resultado dos 27 blocos](docs/laercio-blocos.md)

```sh
npm run estudo:laercio -- --seed laercio-1 --simulacoes-selecao 500
```

## Táticas de apostadores descritas na imprensa

São relatos de uso na Mega-Sena ou na Mega da Virada. Eles documentam comportamentos individuais e de grupos. A frequência de cada tática na população de apostadores segue sem uma estimativa neste levantamento.

| Tática | Exemplo documentado |
| --- | --- |
| Datas pessoais | Um entrevistado de Manaus contou que usa aniversários da esposa e de familiares. Outro relato descreve usar datas especiais e até o número do prédio onde a apostadora trabalha. [A Crítica](https://www.acritica.com/manaus/manauaras-apostam-e-contam-o-que-fariam-com-o-premio-r-300-milh-es-da-mega-sena-1.282729) · [Folha de S.Paulo](https://www1.folha.uol.com.br/cotidiano/2019/12/mega-sena-da-virada-lota-lotericas-em-sao-paulo-e-alimenta-sonhos-e-expectativas.shtml) |
| Repetir números ou variar só uma dezena | Um apostador de Maringá relatou manter cinco dezenas em diferentes volantes e trocar a sexta. Também há entrevistados que conservam a mesma combinação por anos. [Mais Goiás](https://www.maisgoias.com.br/brasil/homem-aposta-numeros-com-datas-de-aniversario-da-familia-e-ganha-bolada-na-mega-sena/) · [A Crítica](https://www.acritica.com/manaus/manauaras-apostam-e-contam-o-que-fariam-com-o-premio-r-300-milh-es-da-mega-sena-1.282729) |
| Consultar dezenas mais e menos sorteadas | O coordenador de um bolão de Hortolândia contou que o grupo usava um programa para estudar o histórico e observar os dois extremos da frequência. [Tribuna Liberal](https://www.tribunaliberal.com.br/index.php/geral/Sonho-de-ficar-milion%C3%A1rio-com-a-Mega-da-Virada-movimenta-casas-lot%C3%A9ricas) |
| Delegar a escolha à lotérica | Na cobertura da Virada de 2024, um entrevistado disse que sempre deixava o computador da lotérica escolher. É a lógica da Surpresinha. [Agência Brasil, republicada pelo Jornal Correio MS](https://jornalcorreioms.com.br/noticia/88803-apostadores-falam-sobre-sonho-de-embolsar-os-r-600-milhoes-da-mega) |
| Usar sonhos e placas | Uma apostadora relatou à Folha que anotou números de placas que apareceram num sonho e os incorporou às suas escolhas. [Folha de S.Paulo](https://www1.folha.uol.com.br/cotidiano/2019/12/mega-sena-da-virada-lota-lotericas-em-sao-paulo-e-alimenta-sonhos-e-expectativas.shtml) |
| Pedir números à IA | A CAIXA entrevistou um apostador que pediu combinações a ferramentas de IA. Na entrevista, ele também declarou preferir evitar números em sequência. [CAIXA Notícias](https://caixanoticias.caixa.gov.br/Paginas/Not%C3%ADcias/2024/12-DEZEMBRO/Mega-da-Virada-2024-o-uso-da-Inteligencia-Artificial-como-aliada-na-escolha-dos-numeros.aspx) |
| Organizar bolão e usar fechamento combinatório | Uma reportagem descreveu um organizador que recorre a programadores e a modelos de fechamento para distribuir combinações por muitos bilhetes. O fechamento diz respeito à cobertura do conjunto de bilhetes. [Metrópoles](https://www.metropoles.com/brasil/quem-sao-os-brasileiros-que-se-intitulam-reis-dos-boloes-da-mega-sena) |
| Apostar em concursos acumulados | Alguns entrevistados disseram jogar quando souberam que o prêmio havia acumulado. Isso diz respeito a quando participar. [A Crítica](https://www.acritica.com/manaus/manauaras-apostam-e-contam-o-que-fariam-com-o-premio-r-300-milh-es-da-mega-sena-1.282729) |

Sob o sorteio uniforme, cada combinação simples de seis dezenas tem chance de **1 em 50.063.860** de acertar a sena. A popularidade de uma combinação afeta a possibilidade de dividir o prêmio quando ela é sorteada. [Probabilidades da CAIXA](https://loterias.caixa.gov.br/Paginas/Mega-Sena.aspx) · [IMPA](https://impa.br/notices/e-uma-disputa-de-voce-contra-o-sorteio-diz-imbuzeiro-a-folha/)

## Execuções de referência e validação

Em 09/12/2026, o banco continha **3.096 concursos oficiais**, de 11/03/1996 a 08/12/2026. O experimento MVP **#1** usou a seed `estudo-1` e os concursos 1 a 2.476 para ajuste e 2.477 a 3.096 para teste.

| Estratégia do MVP | Ajuste | Teste |
| --- | ---: | ---: |
| Uniforme | 0,612 | 0,569 |
| Data às 20h | 0,594 | 0,556 |
| Frequência | 0,601 | 0,632 |

Foram reproduzidas 9.288 combinações e pontuações do MVP, 1.600 resultados por concurso e fórmula do Estudo Laércio #1 e 2.400 do Estudo Laércio #2. As reexecuções do estudo usaram dados locais. A interface web foi conferida para execução, reabertura, troca de fase, busca, ordenação decrescente, paginação e o hint da média esperada.

```sh
npm ci
npm run typecheck
npm test
```

Os testes cobrem importação idempotente e incremental, atomicidade de lotes, sorteios sem duplicatas, reprodução com seed, isolamento do concurso corrente e dos futuros, persistência, probabilidades exatas da amostragem ponderada, cache do IBGE, contagens das Megas da Virada, gerador de sorteio e fluxos HTTP da interface. A validação da versão 4 confirmou os agregados contra execuções de seeds individuais, a leitura de estudos antigos e a reprodução integral do estudo #4 salvo pela interface web.
