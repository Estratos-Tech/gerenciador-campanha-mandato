# ADR 060 — Leitura de planos eleitorais em homologação

- Estado: aceito para a operação administrativa descrita
- Data: 2026-12-15
- Substitui: a imutabilidade de `permissionIds` do termo C10 vigente exclusivamente para esta concessão em homologação; os demais limites do ADR 024 permanecem.

## Contexto

O responsável autorizou alterar o plano para tornar `legislativo.planos-eleitorais.read` delegável no gabinete Fernando Máximo em homologação. O guard já contém a ação, mas o teto do termo vigente não. A troca comercial regular de plano só pode produzir efeitos em competência futura.

## Opções consideradas

- Agendar a troca para competência futura: não libera a seleção agora.
- Acrescentar a ação ao teto do termo vigente em transação restrita e auditada: atende à autorização sem alterar preço ou demais ações.

## Decisão

Aplicar a segunda opção somente no projeto `campanha-ulissis-lima-hml` e no gabinete `fernando-maximo-mandato`. Conferir tenant, acordo, competência vigente, delegação do guard, revisões e instante de atualização antes da escrita. Acrescentar exclusivamente `legislativo.planos-eleitorais.read` ao `permissionIds` do termo vigente, incrementar a revisão do acordo e registrar recibo administrativo privado e auditoria na mesma transação. Preservar preço, vencimento, identidade e versão do plano, demais ações e todos os demais dados comerciais. Qualquer divergência interrompe a operação.

## Consequências

Esta exceção não altera o catálogo global de planos nem outros gabinetes. A inclusão no teto permite delegar a ação; o acesso operacional ainda depende de perfil atribuído e do gate próprio da Callable. O gate permanece desligado por solicitação do responsável. A exceção não muda o fluxo comercial regular de C10.
