# ADR 0002 — Isolamento multi-tenant

- Estado: aceito
- Data: 2026-10-31

## Contexto

O mesmo sistema atende vários clientes, contém dados pessoais e executa integrações sensíveis. Parâmetros de rota e payloads do navegador são controláveis pelo usuário e não podem definir autorização.

## Decisão

`tenantId` é a fronteira primária de isolamento. O perfil autenticado e o cadastro do tenant determinam o alcance do usuário. O frontend filtra consultas por tenant; as regras do Firestore validam tenant, papel e estado; Cloud Functions repetem a autorização antes de operações privilegiadas.

Identidades de candidato e parlamentar são obtidas do tenant. Coleções internas e configurações sensíveis não têm acesso direto pelo navegador.

## Consequências

- Documentos operacionais precisam carregar `tenantId` ou estar sob caminho cuja fronteira seja verificada explicitamente.
- Atualizações não podem trocar o tenant de um documento.
- Todo handler novo precisa de testes negativos entre tenants.
- Filtros de interface não são controles de segurança.
- Migrações devem preencher e validar tenant antes de liberar acesso.
- O fallback legado de tenant existente no frontend não autoriza operações de backend e deve ser removido somente após migração dos perfis antigos.
