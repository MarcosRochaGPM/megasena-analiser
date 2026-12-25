# Gerador de sorteio

> **Aviso:** o jogo gerado não é garantia de vitória. Todo jogo de seis dezenas tem a mesma chance de acertar a sena, 1 em 50.063.860, na Mega-Sena comum e na Mega da Virada.

![Aba Gerador, com cinco jogos sorteados](imagens/gerador.webp)

## Como usar

Na aba **Gerador**, escolha a modalidade e de 1 a 20 jogos. Os jogos mais recentes aparecem primeiro, e a lista some ao recarregar a página. No terminal:

```sh
npm run mega -- gerar
npm run mega -- gerar --virada --jogos 5
```

A Mega-Sena comum e a Mega da Virada sorteiam seis dezenas entre 60 da mesma forma. A modalidade só identifica o jogo na tela.

## De onde vêm os números

O gerador embaralha as 60 dezenas e fica com as seis primeiras. Cada escolha usa [`crypto.randomInt`](https://nodejs.org/api/crypto.html#cryptorandomintmin-max-callback), o gerador criptográfico do Node, alimentado pela entropia do sistema operacional. A função descarta os valores que favoreceriam alguma dezena, então as 60 têm a mesma chance.

O gerador não recebe seed, não lê o histórico e não grava nada. Isso o separa do restante do projeto, em que a repetição é uma qualidade:

| Onde | Fonte dos números | Repete com a mesma seed? |
| --- | --- | --- |
| Experimentos, Estudo Laércio, testes e Mega da Virada | Mulberry32 iniciado pela seed | Sim, para que qualquer pessoa confira o resultado |
| Regra **Data às 20h** | Gerador do Delphi 7 iniciado pela data do concurso | Sim, só depende da data |
| **Gerador de sorteio** | Gerador criptográfico do sistema | Não há seed |

A ideia original do projeto, a "máquina do tempo" do Delphi, dependia de descobrir a semente de um sorteio feito por computador. Aqui essa semente não existe para ser descoberta, e o sorteio oficial é feito com bolas num globo.

## Os jogos podem se repetir?

Reiniciar o servidor não repete a sequência, porque não há estado guardado de uma execução para outra. Dentro de um mesmo pedido, os jogos são sempre diferentes entre si. Entre pedidos diferentes, um jogo igual é possível, como em qualquer sorteio de verdade. A chance de um jogo novo ser igual a um jogo anterior específico é de 1 em 50.063.860.

Com muitos jogos acumulados, cresce a chance de existir algum par igual entre todos eles:

| Jogos gerados ao todo | Chance de haver algum par igual |
| ---: | ---: |
| 100 | 0,01% |
| 1.000 | 1,0% |
| 8.331 | 50% |

Impedir toda repetição exigiria guardar os jogos e excluir combinações, o que deixaria o sorteio menos aleatório.

## Chance de cada resultado

Para um jogo de seis dezenas, com `C(6, k) × C(54, 6 − k)` combinações para cada número de acertos:

| Acertos | Combinações | Chance |
| ---: | ---: | ---: |
| 6 (sena) | 1 | 1 em 50.063.860 |
| 5 (quina) | 324 | 1 em 154.518 |
| 4 (quadra) | 21.465 | 1 em 2.332 |
| 3 | 496.080 | 1 em 101 |
| 2 | 4.743.765 | 9,5% |
| 1 | 18.975.060 | 37,9% |
| 0 | 25.827.165 | 51,6% |

Metade dos jogos, portanto, não acerta nenhuma dezena. Gerar mais jogos aumenta a chance na mesma proporção: vinte jogos diferentes têm 20 chances em 50.063.860 na sena.

## Código e testes

O gerador fica em [`src/generator.ts`](../src/generator.ts) e atende a web em `POST /api/gerador` e a CLI em `gerar`. Os [testes](../tests/generator.test.ts) conferem se cada jogo tem seis dezenas distintas de 1 a 60, se as 60 saem com a mesma frequência em 20.000 jogos, se duas execuções dão resultados diferentes e se o aviso aparece na página e no terminal.
