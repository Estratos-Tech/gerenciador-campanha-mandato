# ADR 004 — Plataforma gerenciada pelo Firebase

**Status:** Aceito

## Contexto

O sistema precisa servir uma aplicação web, autenticar usuários, persistir dados multi-tenant, executar integrações privilegiadas, receber webhooks e agendar monitores. O repositório usa Firebase Hosting, Authentication, Firestore, Cloud Functions v2 e Cloud Storage; o primeiro commit público do projeto já contém essa composição.

**[INFERIDO]** Não há registro das alternativas avaliadas nem da razão econômica/operacional para escolher Firebase em vez de infraestrutura própria.

## Decisão

Usar Firebase como plataforma principal: Hosting para o frontend estático, Authentication para identidade, Firestore para persistência, Cloud Functions Node.js 22 em `southamerica-east1` para operações privilegiadas e integrações, e Storage para artefatos controlados pelo backend.

## Consequências

### Positivas

- autenticação, persistência, funções, eventos e deploy ficam integrados;
- regras do Firestore oferecem uma segunda camada para acessos diretos do navegador;
- emuladores permitem desenvolvimento local sem dados reais;
- Functions atendem callables, HTTP, eventos, tarefas e agendamentos no mesmo runtime.

### Negativas e dívidas

- configuração, conta de serviço, projeto e URLs estão parcialmente acoplados a `campanha-ulissis-lima`;
- segurança fica distribuída entre regras e handlers, favorecendo divergências;
- deploy de Hosting, Functions, regras e índices não é atômico;
- consultas e limites do Firestore influenciam o desenho do domínio;
- falta infraestrutura declarativa para provisionar outra instalação.

## Complemento posterior

O [ADR 011](ADR-011-ambientes-firebase-remotos.md) restringe o desenvolvimento a Firebase remoto de homologação e substitui o uso de emuladores como backend da aplicação. A decisão de plataforma/frontend deste ADR permanece vigente; emuladores são ferramenta de testes isolados no CI.
