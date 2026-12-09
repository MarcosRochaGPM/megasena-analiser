# Orientações para agentes

Antes de alterar o projeto, leia o [README.md](README.md). Ele documenta a origem no Delphi, as regras do MVP, as fórmulas e o recorte do Estudo Laércio, as fontes de dados e os comandos de execução e validação.

- Mantenha a interface e a CLI sobre os mesmos motores e bancos locais. Use o cache SQLite do IBGE nas análises demográficas.
- Separe o histórico oficial dos exemplos fictícios. Preserve a importação incremental e os experimentos já gravados.
- Em avaliações cronológicas, use resultados anteriores ao concurso avaliado. Escolha regras e parâmetros no ajuste e preserve a ordem de avaliação no teste. Identifique como exploratórias as comparações feitas depois de consultar o teste.
- Atualize o README quando uma mudança alterar uma regra, uma fonte de dados, o período de referência, uma métrica ou um comando de uso.
- Para alterações de código, rode `npm run typecheck` e `npm test`. Para alterações de interface, confira também o fluxo afetado no navegador local.
