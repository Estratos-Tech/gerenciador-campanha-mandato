# ADR 014 — Credenciais de integrações no Firestore HML

- Estado: aceito
- Data: 2026-11-20
- Substitui: nenhum ADR integralmente; complementa o [ADR 004](ADR-004-plataforma-firebase-gerenciada.md) e o [ADR 005](ADR-005-monolito-modular-e-api-callable.md).

## Contexto

O usuário determinou que tokens e credenciais sejam lidos do Firestore remoto. O desenvolvimento executa Functions locais com Auth/Firestore/Storage HML reais. Configurações por tenant já usam envelopes cifrados nesse banco, enquanto tokens globais dependiam de Secret Manager. O recorte limitado de metadados HML inspecionado não contém envelopes de credenciais; a localização de outros cadastros permanece pendente de indicação do responsável e não se infere ausência universal; não é possível considerar uma referência a segredo ou estado operacional como valor recuperável.

## Opções consideradas

- Continuar resolvendo todos os tokens pelo ambiente/Secret Manager: não atende à origem pedida.
- Copiar valores para arquivos de cada branch ou usar produção como fallback: cria cópias e quebra o isolamento de ambiente.
- Ler configurações cifradas backend-only no Firestore HML, mantendo as dependências iniciais fora do banco: atende à origem e preserva as fronteiras existentes.

## Decisão

Usar o Firestore remoto HML para credenciais de integrações. Preservar os esquemas por tenant e introduzir envelopes privados para tokens globais que não possuem cadastro equivalente. Leitura e descriptografia ocorrem exclusivamente no backend; autorização precede leitura por tenant. Projeto, escopo, ativação e versão são explícitos, sem fallback e sem cache de valores.

A identidade que autentica o Admin SDK e a raiz de proteção `BB_BANK_CONFIG_KEY` permanecem externas ao banco. Não trocar a chave existente nem armazená-la junto aos envelopes. Ausência ou negação de acesso é erro explícito sanitizado. Não migrar valores, alterar IAM/APIs ou publicar automaticamente. Produção e testes demo preservam sua origem anterior. O contrato normativo fica em [Integrações](../integrations.md#credenciais-no-firestore-remoto-de-homologação).

## Consequências

- Os três ambientes locais de branches podem ler a mesma origem HML sem materializar tokens em overlays ou no navegador.
- Cada leitura observa a revisão corrente e exige acesso válido ao banco; indisponibilidade não usa valor antigo de ambiente/cache.
- A configuração remota exige provisionamento autorizado de credenciais próprias de HML e entrega independente da chave de proteção; o código não torna integrações operacionais sem esses pré-requisitos.
- As regras remotas vigentes não são atualizadas automaticamente por este patch; o novo caminho depende da negação padrão até publicação autorizada da negação explícita equivalente.
- A entrega de chave na nuvem precisa ser planejada antes de ativar este modo fora do emulador; nenhuma mudança de infraestrutura está incluída.

A revisão de implementação preserva esta decisão: consulta administrativa bancária pode representar ausência comprovada como `not_configured`, sem liberar operações e sem confundir negação com ausência. Projeto efetivo, concorrência da primeira gravação e erros de consumidores são restrições de implementação, documentadas em [Integrações](../integrations.md#cadastro-inicial-bancário-e-correções-da-revisão). A reprodução local de regras publicadas não altera infraestrutura nem autoriza provisionar dados.

O [ADR 062](ADR-062-credencial-siop-por-usuario.md) substitui somente o escopo por tenant da credencial SIOP GraphQL no C03; o Firestore protegido, a chave externa e os demais envelopes mantêm esta decisão.
