# Paridade em 27 blocos de 100 concursos

## Seleção dos blocos

Os recortes de avaliação das fórmulas dos estudos anteriores do Laércio cobriam os concursos 2797 a 3096. Esse intervalo inclui o 2897, que motivou as dezenas fixas. A seleção deste lote partiu do último concurso elegível, 2796, e percorreu o histórico oficial para trás em grupos consecutivos de 100, sem sobreposição. Os 27 blocos cobrem os concursos 97 a 2796. Os concursos 1 a 96 ficaram de fora porque formam um bloco incompleto. Um experimento anterior do MVP já havia percorrido todo o histórico com outras estratégias.

O motor aplicou as duas regras do [estudo #6](laercio-seeds.md#paridade-sem-reajuste-em-outro-período) sem ajuste, com a mesma lista de 64 seeds, de `laercio-1` a `laercio-1:64`. Cada regra e o uniforme usaram 6.400 simulações por bloco, totalizando 172.800 por fórmula. As comparações de cada bloco foram feitas com os totais antes de arredondar. Os estudos #7 a #33 estão no SQLite e podem ser reabertos na aba Estudo Laércio.

## Comparação com o uniforme

| Regra | Média maior | Menos zeros | As duas no mesmo bloco | Blocos com empate em alguma métrica |
| --- | ---: | ---: | ---: | ---: |
| Seis fixas · três pares e três ímpares | 13 | 13 | 12 | 0 |
| Cinco fixas · sexta ímpar variável | 13 | 13 | 12 | 0 |

Em 11 dos 27 blocos, as duas regras superaram o uniforme nas duas métricas.

Um teste do sinal mede se essas contagens se afastam do esperado por acaso. Se cada regra tivesse chance de 50% de superar o uniforme em cada bloco, 13 vitórias em 27 teriam p bilateral de **1,00**. As 12 vitórias nas duas métricas teriam p bilateral de **0,70**. Os blocos não indicam vantagem das regras de paridade.

| Regra | Média de acertos nas 172.800 simulações | Frequência de zero acertos |
| --- | ---: | ---: |
| Uniforme | 0,6005 | 51,49% |
| Seis fixas · três pares e três ímpares | 0,5941 | 51,74% |
| Cinco fixas · sexta ímpar variável | 0,6013 | 51,46% |

Os resultados descrevem um teste retrospectivo. As 64 seeds reaplicam as regras aos mesmos concursos. Para a regra de seis fixas, todas as seeds geram a mesma combinação em cada concurso.

## Resultados por bloco

| Concursos | Estudo | Uniforme · média | Uniforme · zeros | Seis fixas · média | Seis fixas · zeros | Cinco fixas · sexta ímpar · média | Cinco fixas · sexta ímpar · zeros |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2697–2796 | #7 | 0,6091 | 50,97% | 0,5800 | 52,00% | 0,5925 | 51,08% |
| 2597–2696 | #8 | 0,6067 | 50,73% | 0,5200 | 56,00% | 0,5333 | 56,09% |
| 2497–2596 | #9 | 0,6033 | 51,27% | 0,5400 | 55,00% | 0,5106 | 56,83% |
| 2397–2496 | #10 | 0,5988 | 50,89% | 0,4600 | 60,00% | 0,4630 | 60,59% |
| 2297–2396 | #11 | 0,5966 | 51,72% | 0,5100 | 57,00% | 0,4730 | 61,16% |
| 2197–2296 | #12 | 0,5794 | 52,77% | 0,6400 | 46,00% | 0,6953 | 45,28% |
| 2097–2196 | #13 | 0,5967 | 52,02% | 0,6100 | 53,00% | 0,6539 | 49,06% |
| 1997–2096 | #14 | 0,5916 | 52,03% | 0,6000 | 52,00% | 0,6417 | 49,02% |
| 1897–1996 | #15 | 0,5967 | 52,00% | 0,5500 | 56,00% | 0,5750 | 54,23% |
| 1797–1896 | #16 | 0,5991 | 50,95% | 0,7300 | 40,00% | 0,6848 | 42,98% |
| 1697–1796 | #17 | 0,5995 | 51,97% | 0,5800 | 52,00% | 0,5964 | 51,91% |
| 1597–1696 | #18 | 0,5952 | 52,23% | 0,7100 | 43,00% | 0,7350 | 43,80% |
| 1497–1596 | #19 | 0,6025 | 51,77% | 0,5700 | 58,00% | 0,6028 | 54,97% |
| 1397–1496 | #20 | 0,6088 | 50,61% | 0,7100 | 48,00% | 0,7069 | 47,06% |
| 1297–1396 | #21 | 0,6117 | 51,02% | 0,6100 | 50,00% | 0,6097 | 51,78% |
| 1197–1296 | #22 | 0,6091 | 51,39% | 0,4600 | 61,00% | 0,4538 | 61,28% |
| 1097–1196 | #23 | 0,6013 | 51,00% | 0,6900 | 47,00% | 0,6586 | 47,84% |
| 997–1096 | #24 | 0,6013 | 52,14% | 0,7700 | 40,00% | 0,7503 | 39,69% |
| 897–996 | #25 | 0,6195 | 49,95% | 0,5500 | 54,00% | 0,5581 | 53,80% |
| 797–896 | #26 | 0,6213 | 50,03% | 0,5300 | 55,00% | 0,5309 | 54,70% |
| 697–796 | #27 | 0,6025 | 50,98% | 0,6100 | 47,00% | 0,5772 | 52,77% |
| 597–696 | #28 | 0,5911 | 51,52% | 0,6000 | 50,00% | 0,6244 | 47,86% |
| 497–596 | #29 | 0,5758 | 53,36% | 0,6100 | 50,00% | 0,6009 | 50,94% |
| 397–496 | #30 | 0,6064 | 51,56% | 0,6400 | 49,00% | 0,6255 | 50,02% |
| 297–396 | #31 | 0,5969 | 51,89% | 0,5200 | 59,00% | 0,5923 | 53,22% |
| 197–296 | #32 | 0,5889 | 52,14% | 0,5000 | 57,00% | 0,5330 | 54,56% |
| 97–196 | #33 | 0,6042 | 51,41% | 0,6400 | 50,00% | 0,6572 | 46,89% |
