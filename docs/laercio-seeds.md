# Seeds no Estudo Laércio

## Como rodar e interpretar

Na aba **Estudo Laércio**, preencha a **Seed base** e o **Número de seeds**, entre 1 e 256. Ao rodar com a base `laercio-1` e 64 seeds, o motor usa `laercio-1` e as derivações `laercio-1:2` a `laercio-1:64`. Todas as fórmulas, incluindo o uniforme, recebem a mesma sequência pseudoaleatória para cada par de seed e concurso. O SQLite guarda a lista de seeds e os resultados da execução. Quando um estudo antigo é reaberto, suas métricas de amostragem usam a única seed registrada na execução.

- **Amostras por seed** mostra uma combinação por fórmula, concurso e seed. A média é o total de dezenas coincidentes dividido pelo número de combinações simuladas na fase. A frequência de zero acertos é a porcentagem dessas combinações que ficaram sem nenhuma dezena coincidente.
- **Média esperada** considera as probabilidades de todas as combinações de cada fórmula. A seed pode mudar as dezenas simuladas e os acertos observados. Ela deixa a média esperada e a escolha da fórmula no ajuste iguais.
- **Δ vs. uniforme** compara os valores da mesma fase. Na coluna de zeros, a diferença aparece em pontos percentuais. No concurso a concurso, as dezenas e a pontuação exibidas são as da seed base.
- **IC 95% do Δ**, a partir da versão 6, trata cada concurso como uma observação. Para cada concurso, tira a média das seeds da fórmula e do uniforme e calcula a diferença. O intervalo vem dessas diferenças. As 6.400 amostras de 64 seeds em 100 concursos não são 6.400 observações independentes: todas comparam os mesmos 100 resultados oficiais. Mais seeds reduzem o ruído da simulação, mas o intervalo continua limitado pelo número de concursos. A média esperada já é o limite exato de infinitas seeds.

No uniforme, o valor teórico da média é `6 × 6/60 = 0,6` acerto por concurso. A chance de zero acertos é `C(54, 6) / C(60, 6) ≈ 51,59%`, pois há 54 dezenas fora do resultado oficial. Os valores amostrados variam com as seeds.

```sh
npm run estudo:laercio -- --seed laercio-1 --seeds 64
npm run estudo:laercio -- --id 4
```

## O que mudou com a seed no concurso 3095

O concurso 3095 sorteou **33, 36, 44, 46, 47 e 60**. No estudo #3, nenhuma das 26 fórmulas acertou uma dezena com a seed `laercio-1`. Executar as mesmas fórmulas com outras seeds base mudou as combinações de algumas delas.

| Seed usada individualmente | Fórmulas com ao menos um acerto | Maior número de acertos |
| --- | ---: | ---: |
| `laercio-1` | 0 de 26 | 0 |
| `laercio-2` | 14 de 26 | 1 |
| `laercio-3` | 16 de 26 | 2 |
| `laercio-4` | 3 de 26 | 1 |

Essas seeds foram informadas individualmente. A seed `laercio-2`, por exemplo, é diferente da derivação `laercio-1:2`. As fórmulas que compartilham combinações também compartilham seus acertos. A regra de seis fixas com três pares e três ímpares, por exemplo, sempre usou **01, 03, 06, 24, 27 e 28**. Escolher a seed pelo resultado do 3095 favoreceria uma combinação que coincidiu com um resultado já conhecido.

## Estudo #4 com 64 seeds

O ajuste permaneceu nos concursos **2997 a 3066** e o teste, nos concursos **3067 a 3096**. Cada fórmula gerou **4.480** combinações simuladas no ajuste e **1.920** no teste. A execução fica salva em `data/megasena.sqlite` como Estudo Laércio #4.

| Fórmula | Ajuste · média | Ajuste · zeros | Teste · média | Teste · zeros |
| --- | ---: | ---: | ---: | ---: |
| Uniforme | 0,6100 | 50,94% | 0,6307 | 50,57% |
| Repetir seis fixas | 0,7286 | 44,29% | 0,7667 | 36,67% |
| Seis fixas · três pares e três ímpares | 0,6429 | 50,00% | 0,7667 | 33,33% |
| Cinco fixas · sexta ímpar variável | 0,6795 | 48,37% | 0,7672 | 37,97% |
| Cinco fixas · sexta de calendário | 0,6962 | 46,61% | 0,7641 | 39,69% |
| Cinco fixas · sexta livre | 0,6882 | 47,61% | 0,7594 | 38,91% |
| Demografia + quentes · 25 | 0,6355 | 49,24% | 0,6063 | 52,24% |

As duas regras de paridade tiveram média acima do uniforme e menos zeros no ajuste e no teste. A regra de seis fixas com paridade zerou em **10 dos 30 concursos** de teste. Como a combinação é fixa, repetir 64 seeds reproduziu esses dez zeros em todas as seeds. Novas seeds ajudam a medir a variação da amostragem das regras que usam aleatoriedade. O histórico continua com os mesmos 100 concursos, já examinados em estudos anteriores. Para testar poder preditivo, seria preciso fixar a regra antes de consultar outro período.

A reexecução local com o histórico oficial e o cache do IBGE reproduziu o relatório salvo pela interface web. As dezenas e os acertos da seed base e as médias esperadas das 26 fórmulas também coincidiram com os do estudo #3. O [README](../README.md) descreve a origem no Delphi, as fórmulas demográficas, as táticas da imprensa, a análise de dezenas repetidas e os estudos anteriores.

## Paridade sem reajuste em outro período

O modo **Paridade sem reajuste** compara o uniforme com as duas regras de três pares e três ímpares dos estudos #3 e #4. A primeira usa sempre **01, 03, 06, 24, 27 e 28**. A segunda conserva **01, 06, 24, 27 e 28** e sorteia a sexta entre as 28 ímpares restantes. O modo avalia todo o intervalo oficial informado em **Concurso inicial** e **Concurso final**, sem fase de ajuste. As duas regras podem ser avaliadas em qualquer ano importado, pois suas combinações usam apenas as dezenas fixas e a aleatoriedade da seed.

O estudo #5 usou o bloco de 100 imediatamente anterior ao recorte original, de 2897 a 2996. No primeiro concurso do bloco, as cinco dezenas fixas saíram juntas. O projeto adotou essas dezenas a partir da reportagem sobre as quinas do 2897. O estudo #5 fica registrado como exploratório, e a interface sinaliza quando um teste de paridade contém esse concurso. [Reportagem do Mais Goiás sobre o concurso 2897](https://www.maisgoias.com.br/brasil/homem-aposta-numeros-com-datas-de-aniversario-da-familia-e-ganha-bolada-na-mega-sena/)

O estudo #6 usou os 100 concursos consecutivos imediatamente anteriores ao concurso da reportagem, de **2797 a 2896** (16/11/2024 a 02/08/2025). Aplicou a mesma lista de 64 seeds do estudo #4, com base `laercio-1`. Cada fórmula teve **6.400 amostras**, incluindo as repetições geradas pela regra fixa.

| Fórmula | Acertos somados | Média simulada | Amostras com zero | Frequência de zeros | Δ média | Δ zeros |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Uniforme | 3.968 | 0,6200 | 3.189 | 49,83% | — | — |
| Seis fixas · três pares e três ímpares | 4.096 | 0,6400 | 3.072 | 48,00% | +0,0200 | −1,83 pp |
| Cinco fixas · sexta ímpar variável | 4.247 | 0,6636 | 2.939 | 45,92% | +0,0436 | −3,91 pp |

As duas regras ficaram acima do uniforme em acertos médios e abaixo em zeros. As diferenças foram menores que as observadas nos 30 concursos de teste do estudo #4. Com o intervalo pareado por concurso da versão 6, o Δ da média vai de **−0,1213 a +0,1613** para as seis fixas e de **−0,0859 a +0,1730** para a sexta ímpar variável. Os dois intervalos incluem zero. Com seis fixas, as 3.072 amostras com zero correspondem a **48 dos 100 concursos**, repetidos em todas as seeds. O teste #6 é retrospectivo e usa um bloco separado do recorte original e do concurso que motivou as dezenas fixas. As 64 seeds medem a variação das simulações sobre os mesmos resultados oficiais. A capacidade de prever concursos futuros permanece em aberto.

```sh
npm run estudo:laercio -- --paridade --de 2797 --ate 2896 --seed laercio-1 --seeds 64
npm run estudo:laercio -- --id 6
```
