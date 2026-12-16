# ADR 048 — Desativação do App Check nas Callables

- Estado: aceito
- Data: 2026-12-14
- Substitui: somente as exigências de App Check dos ADRs 021, 022, 024, 026, 029, 033, 039, 040, 041, 042, 043 e 045; preserva as demais decisões desses documentos. Referências históricas em outros ADRs também passam a ser lidas conforme esta decisão.

## Contexto

A atestação do navegador por reCAPTCHA Enterprise impediu o aceite de convites válidos no ambiente de homologação. O fluxo já exige token de convite, identidade Firebase Auth correspondente e autorização de servidor para ações privadas. O App Check também era exigido em outras Callables, inclusive públicas, com configuração e depuração distintas por navegador.

## Opções consideradas

- Manter App Check e corrigir provedor, origens e tokens de depuração por ambiente.
- Retirar a exigência de App Check de todas as Callables e do cliente web, mantendo as outras fronteiras de acesso.

## Decisão

As Callables não exigem nem consomem token App Check. O frontend não inicializa o SDK de App Check, não requer chave reCAPTCHA e não bloqueia requisições pela ausência de atestação. A inspeção pública de convite continua pública somente mediante token válido; o aceite exige Firebase Auth e a validação do destinatário prevista em C10/C02. IAM, grants C02, isolamento de tenant, gates, quotas e idempotência permanecem nos contratos de cada operação. A alteração é local até publicação explicitamente solicitada.

## Consequências

O navegador não precisa obter atestação para entrar, consultar ou aceitar convite. Requisições automatizadas deixam de ser filtradas por App Check; limites, monitoramento, autorização e proteção das capacidades públicas ganham mais importância. A implantação remota de uma versão antiga pode continuar recusando chamadas sem token até receber as Functions atualizadas. Registros de apps e tokens de depuração existentes no Firebase não são removidos por esta alteração de código.
