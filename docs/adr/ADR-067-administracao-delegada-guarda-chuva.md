# ADR 067 — Administração delegada Guarda-Chuva

- Estado: proposto
- Data: 2026-12-20
- Substitui: nenhum; complementa ADR 0002, 021, 024 e 041. Amplia a implantação C10 com autorização restrita por plano e rede.

## Contexto

O administrador do gabinete administrador precisa implantar e convidar gabinetes, exercer administração operacional integral dentro dos planos individuais e escolher quem assume as cobranças, conforme autorização e aceite do vínculo.

## Opções consideradas

- Privilégio de plataforma no administrador: ampliaria a autoridade para fora da rede e dependeria de IAM.
- Reassociação do perfil: perderia a identidade original e permitiria interferência entre abas.
- Contexto delegado revogável por vínculo: preserva tenant, plano, identidade e trilha de auditoria.

## Decisão

Adotar contexto delegado, com validação transacional dos dois gabinetes, vínculo, plano efetivo e identidade do administrador a cada ação. A rede é de um nível e cada membro tem um único gabinete administrador. Convite e aceite explícito estabelecem o vínculo. A responsabilidade comercial é versionada por competência. Os poderes globais de IAM e catálogo de planos permanecem da plataforma. Os limites, interfaces e estados estão no [contrato C12](../specs/mandato-prime-umbrella-contract.md).

## Consequências

Callables operacionais e jobs precisam aceitar e validar explicitamente o contexto; SDK permanece fechado. Cada gabinete mantém seus dados, planos e faturas. Revogação, suspensão e downgrade não dependem do frontend. A implantação delegada reutiliza C10 com autorização própria e preço de tabela. Homologação e liberação exigem testes dos limites multi-tenant.

O [ADR 069](ADR-069-guarda-chuva-sem-confirmacao-email.md) retira a confirmação de e-mail como requisito dos fluxos C12, preservando autenticação, destinatário e autorização por gabinete.
