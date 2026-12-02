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

## Pesquisa na área do candidato

Administradores ativos do próprio cliente acessam **Pesquisa legislativa → Temas e fontes oficiais** e **Notícias por tema**. Os temas são escolhidos pelo usuário, sem uma lista fixa de assuntos. As novas abas consultam fontes em modo de leitura e não criam pesquisas salvas, configurações de monitor ou entregas. A aba de pesquisa/ideias mantém o fluxo anterior. Escopo, autorização, limites e distinção entre notícias e publicações oficiais: [especificação](../specs/emendas-e-pesquisa-legislativa.md#consulta-ativa-na-área-do-candidato-e-do-mandato--decisão-de-01122026) e [integrações](../integrations.md#consulta-interativa-de-fontes-na-área-do-candidato).

## Falhas e limites

- Emuladores não possuem dados iniciais.
- Links públicos precisam lidar com origem inativa, tenant pausado e convite inválido.
- Contagens derivadas podem exigir reconciliação; não são substituto dos registros de origem.

## Implementação e testes

- Interface e handlers centrais: `app/production-page.tsx` e `functions/src/index.ts`.
- Tipos: `lib/campaign-types.ts`.
- Escopo de tenant: `lib/tenant.ts`.
- Autorização: `firestore.rules` e testes de tenant em `functions/test/`.
