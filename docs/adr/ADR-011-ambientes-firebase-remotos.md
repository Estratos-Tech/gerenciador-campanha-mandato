# ADR 011 — Ambientes Firebase remotos explícitos

- Estado: aceito
- Data: 2026-11-19
- Complementa: [ADR 004](ADR-004-plataforma-firebase-gerenciada.md) e [ADR 008](ADR-008-frontend-spa-react-vite.md). Substitui a possibilidade de emuladores como backend da aplicação no desenvolvimento; a plataforma Firebase e a SPA React/Vite permanecem vigentes.

## Contexto

O fluxo local iniciava Auth/Firestore/Functions em emuladores e aplicava dados demo. O usuário determinou que a nova base de `main` seja a `developer` atualizada, que homologação e produção sejam isoladas e que desenvolvimento use exclusivamente o Firebase remoto de homologação, sem seed. Configuração ausente não pode provocar acesso a produção.

## Opções consideradas

- Continuar com emuladores e seed: contraria o fluxo solicitado.
- Usar produção como fallback local: permite alterar dados reais por configuração incompleta.
- Exigir app web explícito e separar projetos/identidades/bundles: permite validar os destinos antes de iniciar ou publicar.

## Decisão

Usar `campanha-ulissis-lima-hml` em desenvolvimento e homologação e `campanha-ulissis-lima` em produção. Os identificadores conhecidos vêm do repositório; o JSON público real do app web deve ser fornecido explicitamente. Falta ou inconsistência interrompe a inicialização. Produção é bloqueada em modo desenvolvimento e hostname loopback.

Auth, Firestore, Functions e Storage usam a mesma identidade de projeto. O backend resolve contas e links a partir do projeto em execução, sem conta ou URL fixa de produção. Compose local tem apenas frontend com HMR; Compose de produção constrói um artefato separado e estático. Não há runtime de emuladores, seed, contas demo ou importação de snapshot no fluxo local.

`developer` corresponde ao environment GitHub `homologacao`; `main`, a `producao`. CD exige CI aprovado, ativação externa explícita, políticas de branch por environment e aprovação sem autoaprovação em produção. OIDC/WIF e destinos de deploy são exclusivos de cada projeto. Provisionamento remoto, cobrança e publicação exigem operações autorizadas separadamente.

Firestore efêmero continua permitido exclusivamente como ferramenta de testes isolados de regras/handlers no CI, sem servir a aplicação ou usar dados reais. Isso não reintroduz o backend de desenvolvimento emulado.

## Consequências

Complemento posterior: o [ADR 014](ADR-014-previa-assistente-emuladores.md) substitui parcialmente a restrição de emuladores para uma prévia isolada e explícita do Assistente, autorizada pelo usuário em 11/12/2026. A configuração padrão dos ambientes e o fluxo de publicação desta decisão permanecem vigentes.

- Desenvolvimento depende da disponibilidade, configuração e contas de homologação.
- Configuração incompleta impede iniciar a aplicação; nenhuma conta demo substitui o acesso.
- Homologação exige recursos e integrações próprios e não recebe credenciais/dados de produção.
- Builds de validação usam fixtures públicas apenas para compilação; publicação sempre recompila com a configuração real.
- Emuladores e seeds anteriores são removidos do runtime e dos scripts de operação; registros históricos permanecem como evidência datada.
- Serviços remotos e proteções externas precisam ser comprovados antes de declarar CI/CD operacional.
