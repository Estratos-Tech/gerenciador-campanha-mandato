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

Os formulários usam os controles Soft Premium compartilhados de `app/globals.css`: inputs, seletores, datas, áreas de texto, seleção, anexos e estados de foco, erro e desabilitado. A camada altera apenas a apresentação; a validação, o vínculo à origem e o isolamento por cliente permanecem definidos pelos fluxos e regras existentes.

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

- Interface e handlers centrais: `app/production-page.tsx` e `functions/src/index.ts`.
- Tipos: `lib/campaign-types.ts`.
- Escopo de tenant: `lib/tenant.ts`.
- Autorização: `firestore.rules` e testes de tenant em `functions/test/`.

O diretório e a recepção aditivos preservam as origens e raízes existentes, com grants, revisão e recibos próprios do [contrato C07](../specs/mandato-prime-political-contract.md). Cargo e localidade declarados não comprovam eleição ou exercício atual. O recurso permanece desativado enquanto sua migração e ativação não forem concluídas.

O [C08](../specs/mandato-prime-events-contract.md) acrescenta backend local de eventos com convite opaco, consentimentos por finalidade, retirada/revogação e check-in interno único, além de acervo privado. Não cria pessoa ou liderança verificada a partir de inscrição autodeclarada. O [C09](../specs/mandato-prime-briefs-contract.md) inclui contagens internas autorizadas em relatórios factuais, sem nomes/contatos de participantes. Ativação e frontend continuam pendentes.

Visitas, demandas e vínculos C07 são registros administrativos versionados. A relação com evento/emenda exige grant do módulo e não transfere acesso; referência indisponível conserva o histórico sem expor alvo fora do escopo. Campos e efeitos estão no [C07](../specs/mandato-prime-political-contract.md#visitas-demandas-e-vínculos-autorizados).

A [captação C07 por assessor](../specs/mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06) recebe pedidos autodeclarados com origem no servidor, consentimento e retirada próprios; não promove cadastro a pessoa/liderança ou apoio. As [pesquisas C08](../specs/mandato-prime-events-contract.md#pesquisas-operacionais-rf-29) avaliam somente logística do evento pelo template vigente. QR/formulário visual, ativação e integração real permanecem pendentes.

A prévia de Atuação Política organiza Agenda oficial dentro de Agenda e eventos e apresenta QR Code Avulso separadamente para captação C07. Agenda, novo evento, portaria e inscrição pública usam dados demonstrativos; QR de evento aponta para a prévia pública e a emissão avulsa, leitura e check-in permanecem indisponíveis. A extensão de campos C08 está descrita no contrato e ainda não está integrada às telas.
