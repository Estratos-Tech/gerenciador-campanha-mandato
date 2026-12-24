# ADR 052 — Candidatura do parlamentar por exercício

- Estado: aceito
- Atualização: a distribuição municipal histórica é ampliada pelo [ADR 053](ADR-053-meu-resultado-territorio-e-instagram.md); os demais limites deste ADR permanecem.
- Data: 2026-12-14
- Substitui: a configuração manual independente e o limite exclusivo de 2026 do ADR 050 para gabinetes com identidade parlamentar oficial. As demais decisões do ADR 050 permanecem vigentes.

## Contexto

Meu Resultado deve pertencer ao parlamentar oficial do gabinete. O responsável solicitou o número eleitoral preenchido por padrão e um seletor de exercício, inicialmente na eleição mais recente disponível para essa pessoa. A identidade parlamentar e a candidatura TSE usam identificadores diferentes; número, partido e nome de urna podem mudar entre eleições.

## Opções consideradas

- Manter escolha livre de candidatura pelo membro: permite associar resultado de outra pessoa ao gabinete.
- Inferir por nome parlamentar, partido ou número: não comprova equivalência de identidade.
- Cruzar detalhes oficiais da Câmara/Senado com o cadastro TSE por nome civil completo, nascimento, UF e cargo, exigindo uma candidatura única no exercício.

## Decisão

Adotar a terceira opção. O servidor obtém a identidade exclusivamente do gabinete autenticado, consulta o cadastro oficial pelo identificador parlamentar e confirma nome civil e nascimento no registro TSE. Esses dados pessoais são transitórios: não entram em persistência, respostas, auditoria, cache ou logs. Preservar apenas identificadores eleitorais, URLs, datas e fingerprints da correspondência. Suplentes do Senado não herdam número nem votação do titular.

O recorte cobre 2018, 2022 e 2026. Sem ano explícito, consultar em ordem decrescente e usar a candidatura mais recente confirmada. Falha de um ano durante essa busca fica indicada como lacuna de cobertura. Com ano explícito, não consultar nem substituir por outro exercício. Histórico reutiliza a projeção do acervo legado, confrontando sequência, ano, UF, cargo, tipo nominal, turno e fonte dos votos; não inventar percentual nem distribuição territorial histórica.

O [ADR 055](ADR-055-percentual-eleitoral-historico.md) acrescenta posteriormente o denominador oficial para o percentual de 2018/2022. O percentual continua indisponível se esse recorte não for confirmado.

O [ADR 056](ADR-056-cargo-eleitoral-por-exercicio.md) permite posteriormente que o cargo parlamentar da candidatura varie por exercício, mantendo a correspondência civil estrita.

C10 tenta provisionar o padrão ao criar a implantação, sem transformar falha eleitoral em falha do cadastro do gabinete. O primeiro acesso autorizado pode completar ou renovar o vínculo automaticamente: é enriquecimento da identidade já definida pela plataforma, sem escolha de pessoa pelo leitor. A escrita revalida autorização e identidade em transação, usa revisão e registra evidência/auditoria. Repetição concorrente não duplica a gravação. Evidência válida é reutilizada por até 24 horas. Vínculos por exercício coexistem; selecionar ano anterior não substitui o padrão mais recente nem seu número. Cadastro legado sem parlamentar oficial conserva o fluxo manual de 2026.

## Consequências

A tela não oferece troca manual da pessoa em gabinete com parlamentar oficial. Ausência, ambiguidade e falha da fonte ficam visíveis, sem usar vínculo anterior não comprovado. A primeira confirmação depende das fontes externas; alterações ficam preparadas localmente até publicação autorizada. Contrato e roteiro no [contrato de Meu Resultado](../specs/mandato-prime-my-result-contract.md).
