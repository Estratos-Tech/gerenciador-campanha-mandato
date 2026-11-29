# Módulo Campanha

## Objetivo

Organizar aquisição, rede de lideranças, apoiadores, agenda, grupos, engajamento, território e operação de campanha com isolamento por cliente.

## Usuários e acesso

- Administrador do tenant: visão administrativa do próprio cliente ativo.
- Líder: acesso limitado à própria árvore de origem.
- Escopo `territory_agenda`: acesso às áreas territoriais e de agenda permitidas, sem finanças.
- Administrador da plataforma: administração global conforme autorização do backend.

## Dados principais

`sources`, `people`, `groups`, `engagements`, `events`, `communityNotes` e o perfil em `users`. Todos os registros operacionais devem permanecer vinculados ao tenant.

## Fluxos principais

1. Uma origem/liderança é criada por usuário autorizado.
2. Pessoas entram por fluxo público ou administrativo e recebem origem, tenant e árvore.
3. Grupos organizam públicos e capacidade.
4. Engajamentos registram mensagens, enquetes e notas.
5. Agenda e território apoiam mobilização e cobertura.

## Regras

- CPF duplicado não pode ser silenciosamente associado a outra pessoa ou origem.
- Slugs, IDs e parâmetros públicos identificam o fluxo, mas o backend resolve o tenant e a origem válidos.
- Líder só enxerga dados com vínculo compatível à sua raiz.
- Atualizações não podem trocar `tenantId` ou reatribuir árvore sem operação autorizada.
- Exclusão ou inativação deve preservar a rastreabilidade necessária; não usar remoção para esconder inconsistências.

## Falhas e limites

- Emuladores não possuem dados iniciais.
- Links públicos precisam lidar com origem inativa, tenant pausado e convite inválido.
- Contagens derivadas podem exigir reconciliação; não são substituto dos registros de origem.

## Implementação e testes

A apresentação da visão geral e da rede fica em `app/campaign-overview.tsx`, sem acesso a Firebase. O shell continua fornecendo dados e ações autorizados. As demais telas usam o [escopo visual B2](../design-system.md), preservando os formulários e filtros do domínio. A consulta em lista da rede inclui níveis ocultos pelo zoom; a prioridade do resumo recebido, exclusão de pessoas inativas e alternativa textual possuem regressão em `tests/campaign-presentation.test.mjs`.

A Agenda de Campanha recebe a identidade curta do candidato a partir da marca do tenant. Sem identidade, usa “candidato”; não mostra o nome de outro cliente. Essa apresentação não altera os tipos internos de calendário nem o corte de datas. A agenda isolada tem h1; a composição de um dia dentro da Agenda de Mandato conserva h2. O link de entrada do grupo mantém rótulo persistente e a submissão existente.

- Interface e handlers centrais: `app/production-page.tsx` e `functions/src/index.ts`.
- Tipos: `lib/campaign-types.ts`.
- Escopo de tenant: `lib/tenant.ts`.
- Autorização: `firestore.rules` e testes de tenant em `functions/test/`.
