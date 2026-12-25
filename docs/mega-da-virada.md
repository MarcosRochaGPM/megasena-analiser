# Mega da Virada

## A pergunta

Nas Megas da Virada, tem dezena que costuma se repetir? Tem, mas não mais do que o acaso faria. Em 17 sorteios de seis dezenas, algumas saem várias vezes e outras nunca aparecem, mesmo que todas tenham a mesma chance. Esta página mostra as contagens e o método de comparação.

## Quais concursos entram

O motor identifica a edição pela data do sorteio, sem lista fixa de concursos.

- **31/12** é a virada do próprio ano.
- **01/01** é a virada do ano anterior, sorteada com atraso. É o caso do concurso 2955, da Virada de 2025. [Resultado no SBT News](https://sbtnews.sbt.com.br/noticia/economia/resultado-mega-da-virada-mega-sena-2955-1-bilhao)
- **Antes de 2009** não havia Mega da Virada. O histórico tem seis concursos comuns em 31/12, entre 1998 e 2008, que ficam de fora.

Se houver mais de um concurso para a mesma edição, vale o primeiro. Novas viradas entram na conta assim que o histórico oficial é atualizado. Os concursos fictícios nunca entram.

## Os 17 sorteios

Em negrito, as dezenas que repetiram a virada do ano anterior.

| Virada | Concurso | Data do sorteio | Dezenas | Repetidas |
| --- | ---: | --- | --- | ---: |
| 2009 | 1.140 | 31/12/2009 | 10 27 40 46 49 58 | — |
| 2010 | 1.245 | 31/12/2010 | 02 **10** 34 37 43 50 | 1 |
| 2011 | 1.350 | 31/12/2011 | 03 04 29 36 45 55 | 0 |
| 2012 | 1.455 | 31/12/2012 | 14 32 33 **36** 41 52 | 1 |
| 2013 | 1.560 | 31/12/2013 | 20 30 **36** 38 47 53 | 1 |
| 2014 | 1.665 | 31/12/2014 | 01 05 11 16 **20** 56 | 1 |
| 2015 | 1.775 | 31/12/2015 | 02 18 31 42 51 **56** | 1 |
| 2016 | 1.890 | 31/12/2016 | 05 11 22 24 **51** 53 | 1 |
| 2017 | 2.000 | 31/12/2017 | 03 06 10 17 34 37 | 0 |
| 2018 | 2.110 | 31/12/2018 | 05 **10** 12 18 25 33 | 1 |
| 2019 | 2.220 | 31/12/2019 | 03 35 38 40 57 58 | 0 |
| 2020 | 2.330 | 31/12/2020 | 17 20 22 **35** 41 42 | 1 |
| 2021 | 2.440 | 31/12/2021 | 12 15 23 32 33 46 | 0 |
| 2022 | 2.550 | 31/12/2022 | 04 05 10 34 58 59 | 0 |
| 2023 | 2.670 | 31/12/2023 | 21 24 33 41 48 56 | 0 |
| 2024 | 2.810 | 31/12/2024 | 01 17 19 29 50 57 | 0 |
| 2025 | 2.955 | 01/01/2026 | 09 13 21 32 33 59 | 0 |

## Ranking das dezenas

| Saiu | Dezenas | Total | Esperado no acaso |
| --- | --- | ---: | ---: |
| 5 vezes | 10 33 | 2 | 1,3 |
| 4 vezes | 05 | 1 | 3,6 |
| 3 vezes | 03 17 20 32 34 36 41 56 58 | 9 | 9,3 |
| 2 vezes | 01 02 04 11 12 18 21 22 24 29 35 37 38 40 42 46 50 51 53 57 59 | 21 | 16,8 |
| 1 vez | 06 09 13 14 15 16 19 23 25 27 30 31 43 45 47 48 49 52 55 | 19 | 18,9 |
| Nunca | 07 08 26 28 39 44 54 60 | 8 | 10,0 |

O esperado é quantas das 60 dezenas ficariam em cada linha. Cada dezena tem chance de 6/60 em cada virada, então o número de aparições em `n` viradas segue a binomial, e o esperado para `k` aparições é `60 × C(n, k) × 0,1ᵏ × 0,9ⁿ⁻ᵏ`. A linha do topo soma também as contagens maiores que ela.

## Comparação com o acaso

O motor sorteia 10.000 históricos uniformes com o mesmo número de viradas e calcula as mesmas cinco medidas em cada um.

| Medida | Nas viradas | Média no acaso | Faixa de 95% no acaso | Igual ou maior no acaso |
| --- | ---: | ---: | ---: | ---: |
| Vezes que saiu a dezena mais sorteada | 5 | 5,1 | 4 a 7 | 77% |
| Dezenas que nunca saíram | 8 | 10,0 | 6 a 15 | 86% |
| Viradas com dezena do ano anterior | 8 de 16 | 7,7 | 4 a 12 | 55% |
| Dezenas repetidas do ano anterior | 8 | 9,6 | 4 a 15 | 77% |
| Desigualdade entre as dezenas | 49,2 | 59,1 | 40,2 a 81,4 | 84% |

- **Faixa de 95%** vai do percentil 2,5 ao 97,5 das simulações.
- **Igual ou maior** é a fração das simulações com valor igual ou maior que o das viradas. Um valor muito baixo, como 1%, indicaria repetição acima do comum.
- **Desigualdade** é a estatística qui-quadrado das 60 contagens, `Σ (c − E)² / E × 59/54`, com `E = 0,1 × n`. É a mesma do teste de frequência da aba [Aleatoriedade](aleatoriedade.md). Aqui ela é comparada com as simulações porque `E = 1,7` é pequeno demais para a aproximação da tabela.

Quatro médias têm valor exato conhecido, que serve para conferir a simulação:

| Medida | Conta | Valor exato |
| --- | --- | ---: |
| Dezenas que nunca saíram | `60 × 0,9¹⁷` | 10,01 |
| Viradas com dezena do ano anterior | `16 × (1 − C(54, 6) / C(60, 6))` | 7,75 |
| Dezenas repetidas do ano anterior | `16 × 0,6` | 9,60 |
| Desigualdade entre as dezenas | graus de liberdade | 59 |

## Leitura

As cinco medidas ficam dentro da faixa comum. A dezena mais sorteada sai cinco vezes em média num histórico aleatório desse tamanho, então o 10 e o 33 não chamam atenção. Em toda virada, cada dezena tem os mesmos 10% de chance, e o que saiu antes não muda o próximo sorteio.

- Com 17 sorteios, só um viés grande apareceria. O teste com os 3.096 concursos, na aba [Aleatoriedade](aleatoriedade.md), enxerga desvios bem menores.
- As cinco medidas usam os mesmos sorteios e se relacionam entre si. Elas não contam como cinco confirmações independentes.
- A comparação foi feita depois de ver os resultados, então é uma descrição do histórico e não um teste de previsão. Para testar previsões, use o registro prévio.

## Como reproduzir

```sh
npm run mega -- virada
npm run mega -- virada --detalhes
npm run mega -- virada --seed outra --simulacoes 50000
npm run --silent mega -- virada --json
```

A mesma seed com o mesmo histórico devolve os mesmos números. O padrão é a seed `virada-1` com 10.000 simulações, e o limite é 100.000. Na interface, a aba usa sempre o padrão. O relatório é calculado na hora e não é gravado. O código fica em [`src/virada.ts`](../src/virada.ts), e os testes, em [`tests/virada.test.ts`](../tests/virada.test.ts).
