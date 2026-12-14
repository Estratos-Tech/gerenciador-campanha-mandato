# ADR 041 — Administração global vinculada ao IAM

- Estado: aceito
- Data: 2026-12-12
- Substitui, após o corte: autenticação de plataforma exclusivamente por `platformRole` dos ADRs 020, 021, 024 e do bootstrap inicial anterior. Mantém os limites de isolamento e de suporte.

## Contexto

A administração global deve começar novamente por uma conta humana proprietária do projeto e permitir que ela ative outras pessoas já administradoras do Firebase. A remoção do papel IAM deve impedir novas operações administrativas, sem alterar usuários ou gabinetes operacionais. O usuário aceitou começar a administração global do zero, preservando esses dados.

## Opções consideradas

- Continuar usando `platformRole` e e-mail fixo: não acompanha revogação do IAM.
- Conceder plataforma a qualquer conta Firebase Auth: confunde autenticação com autorização.
- Usar IAM, conta Auth verificada e grant global separado: permite bootstrap controlado e ativação explícita, com dependência de consulta IAM a cada operação.

## Decisão

Admitir somente atribuições diretas, incondicionais e individuais no projeto para `roles/owner` e `roles/firebase.admin`. Grupos, herança e papéis condicionais não são inferidos. A conta Firebase Auth precisa estar ativa, com e-mail verificado correspondente ao membro IAM. A primeira conta owner autenticada pode inicializar o grant, com marcador transacional exclusivo. Superadmins podem ativar candidatos elegíveis. Grants globais não modificam `users/{uid}` ou gabinete. IAM e Auth são relidos no início de cada operação global; o grant é relido na transação. Falha de IAM bloqueia a operação. Leitura IAM e commit Firestore são sistemas distintos, sem garantia de atomicidade entre eles; tratar a janela de revogação de forma explícita na revisão de segurança.

O sistema não concede acesso global direto ao Firestore/Storage com `platformRole` antigo nem por endereço fixo. Administração operacional entre gabinetes requer sessão de suporte autorizada e escopo próprio. Ao migrar, confirmar bootstrap e disponibilidade operacional antes de remover exclusivamente os marcadores de superadmin anteriores, com inventário, auditoria e preservação de perfis, vínculos e dados. Nunca publicar, habilitar gate, mudar permissões IAM da identidade de execução ou executar limpeza como efeito implícito do código.

## Consequências

O console lista candidatos sem criar conta Auth. A runtime service account necessita de leitura IAM explicitamente provisionada, além de acesso Auth/Firestore; não precisa alterar IAM. Gates e App Check mantêm suas próprias condições. Remoção e posterior devolução do papel IAM atualmente tornam o grant respectivamente ineficaz e novamente eficaz; revogação permanente exige desativação explícita do grant ou evolução do contrato. O código ainda está em desenvolvimento: testes de fronteiras, migração, publicação e homologação são etapas distintas.

O [ADR 042](ADR-042-gestao-iam-delegada.md) define a revogação explícita de grants e a gestão de vínculos diretos com autorização Google do proprietário.
