# Testes de aleatoriedade

## Por que testar os sorteios

As fórmulas do MVP e do Estudo Laércio testam a hipótese de um globo enviesado de forma indireta. Cada fórmula aposta num tipo de viés, e a comparação entre muitas fórmulas exige correções pela escolha. Os testes desta página medem os próprios sorteios oficiais contra o sorteio uniforme de seis dezenas distintas entre 60. Se o globo favorecer ou evitar dezenas, o desvio aparece aqui antes de aparecer em qualquer fórmula.

## Testes

| Teste | Estatística | Referência sob o sorteio uniforme |
| --- | --- | --- |
| Frequência das 60 dezenas | `Σ (c − E)² / E × 59/54`, com `E = 0,1 × N` | Qui-quadrado com 59 gl. O fator 59/54 corrige a dependência entre as dezenas de um mesmo sorteio sem reposição. |
| Pares por sorteio | Contagem de sorteios com 0 a 6 dezenas pares | Hipergeométrica (60, 30, 6). Categorias com esperado abaixo de 5 são agrupadas com a vizinha. |
| Dezenas de 1 a 30 por sorteio | Contagem de sorteios com 0 a 6 dezenas baixas | Mesma hipergeométrica. |
| Sorteios com dezenas consecutivas | Sorteios com ao menos um par vizinho | Binomial com `p = 1 − C(55, 6) / C(60, 6) ≈ 42,1%`, aproximação normal. |
| Soma das seis dezenas | Soma total no período | Média 183 e variância `6 × (60² − 1)/12 × 54/59 ≈ 1.647` por sorteio, aproximação normal. |
| Dezenas repetidas do concurso anterior | Repetições somadas nas transições do período | Média 0,6 e variância `0,54 × 54/59 ≈ 0,494` por transição, aproximação normal. |
| Frequência dos 1.770 pares de dezenas | `Σ (n − E)² / E` sobre os pares | Monte Carlo: o mesmo cálculo em históricos uniformes simulados com a seed. O p é `(k + 1) / (S + 1)`. |

Os p dos testes z são bilaterais. O **p ajustado** aplica a correção de Holm aos sete testes rodados juntos. A tabela por bloco repete o teste de frequência em blocos consecutivos de pelo menos 100 concursos. O teste de pares também reage a dezenas individualmente mais frequentes, pois elas formam pares mais frequentes.

```sh
npm run mega -- aleatoriedade
npm run mega -- aleatoriedade --de 2000 --ate 3096 --blocos 4 --detalhes
npm run --silent mega -- aleatoriedade --json
```

Na interface, a aba **Aleatoriedade** roda os mesmos testes. O relatório é calculado na hora e não é gravado no SQLite, pois depende apenas do histórico, do período e da seed.

## Resultado no histórico completo

Em 09/12/2026, com os 3.096 concursos oficiais (11/03/1996 a 08/12/2026), a seed `aleatoriedade-1` e 500 simulações:

| Teste | Estatística | Observado | Esperado | p | p ajustado |
| --- | ---: | ---: | ---: | ---: | ---: |
| Frequência das 60 dezenas | 92,89 (gl 59) | maior desvio 59,6 | — | 0,0032 | 0,0225 |
| Pares por sorteio | 8,51 (gl 6) | 3,02 | 3 | 0,2030 | 0,8120 |
| Dezenas de 1 a 30 por sorteio | 6,96 (gl 6) | 2,98 | 3 | 0,3241 | 0,9724 |
| Sorteios com dezenas consecutivas | z = −0,08 | 1.301 | 1.303,25 | 0,9348 | 1,0000 |
| Soma das seis dezenas | z = +0,08 | 183,06 | 183 | 0,9393 | 1,0000 |
| Dezenas repetidas do concurso anterior | z = −1,51 | 1.798 | 1.857 | 0,1314 | 0,6571 |
| Frequência dos pares | 1.889,39 | 1.889,39 | 1.753,15 (média simulada) | 0,0359 | 0,2156 |

A frequência das dezenas é o único teste abaixo de 0,05 depois da correção de Holm. A 10 saiu 365 vezes e a 53, 352, ante 309,6 esperadas. A 26 saiu 250 vezes, a 21, 262, e a 55, 265. Nenhum dos seis blocos de 516 concursos fica abaixo de 0,01 sozinho. O menor p por bloco é 0,0370, nos concursos 2.065 a 2.580.

| Concursos | Qui-quadrado (gl 59) | p |
| --- | ---: | ---: |
| 1–516 | 65,78 | 0,2539 |
| 517–1.032 | 43,37 | 0,9366 |
| 1.033–1.548 | 66,28 | 0,2402 |
| 1.549–2.064 | 64,55 | 0,2889 |
| 2.065–2.580 | 79,79 | 0,0370 |
| 2.581–3.096 | 57,31 | 0,5382 |

## Leitura

O desvio agregado é pouco provável num sorteio uniforme, mas é pequeno e não se concentra num período. Uma verificação cronológica feita na revisão escolheu, antes de cada concurso de 501 a 3.096, as seis dezenas mais sorteadas até a véspera. A média foi de **0,599 ± 0,027** acerto por concurso (IC de 95%), indistinguível dos 0,6 do uniforme. O desvio observado no histórico inteiro, portanto, não se converteu em previsão. Um teste novo com a regra congelada antes dos próximos concursos é o caminho para separar um viés persistente de uma flutuação.
