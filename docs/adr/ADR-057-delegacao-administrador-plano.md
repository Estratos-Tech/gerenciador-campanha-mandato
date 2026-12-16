# ADR 057 — Delegação pelo administrador do plano

- Estado: aceito
- Data: 2026-12-14
- Substitui: parcialmente a exigência de posse da ação para delegação pelo administrador do plano no ADR 020; complementa os ADRs 024 e 054.

## Contexto

O administrador do plano precisa configurar perfis usando ações contratadas, inclusive ações que não possui. Exigir a posse prévia impede configurar essas ações.

## Opções consideradas

- Manter a posse prévia: impede a configuração desejada.
- Autorizar delegação baseada no plano vigente, na lista delegável e no vínculo C10: permite configurar sem conceder acesso operacional automático.

## Decisão

Adotar a segunda opção exclusivamente para o administrador ativo vinculado ao acordo C10 e portador de `plan_administrator`. A delegação exige ação administrativa correspondente, plano vigente e lista delegável do gabinete. As operações continuam transacionais e autorizadas por tenant. Os demais atores conservam a exigência de posse.

## Consequências

- Configurar uma ação não concede acesso operacional até sua atribuição efetiva.
- Revogar o plano ou a delegação impede novas concessões imediatamente.
- O perfil Meu Resultado não é necessário para configurar suas ações.
