# Arquitetura

## Visão geral

O sistema é uma aplicação web React/TypeScript multi-tenant, com frontend compilado pelo Vite e publicado no Firebase Hosting. Firebase Authentication identifica o usuário. O Firestore armazena dados operacionais e o Cloud Functions concentra operações privilegiadas, integrações externas e tarefas agendadas.

```mermaid
flowchart LR
  U[Usuário] --> H[Firebase Hosting]
  H --> F[React + Vite]
  F --> A[Firebase Auth]
  F --> D[(Firestore)]
  F --> C[Cloud Functions\nsouthamerica-east1]
  C --> D
  C --> S[(Cloud Storage)]
  C --> E[Serviços externos]
  Q[Cloud Scheduler / eventos] --> C
  W[Webhooks externos] --> C
```

## Componentes

| Componente | Responsabilidade | Fontes principais |
| --- | --- | --- |
| Frontend | navegação, formulários, consultas em tempo real e apresentação | `app/`, `components/`, `hooks/`, `lib/` |
| Entrada Vite | inicialização do aplicativo publicado | `firebase-app/main.tsx`, `vite.firebase.config.ts` |
| Autenticação | sessão e identidade do usuário | Firebase Auth, `lib/firebase.ts` |
| Dados | persistência operacional e isolamento por `tenantId` | Firestore, `lib/tenant.ts`, `firestore.rules` |
| Backend | autorização privilegiada, integrações e processamento | `functions/src/` |
| Arquivos | propostas públicas arquivadas e outros objetos controlados pelo backend | Cloud Storage, `storage.rules` |
| Publicação | Hosting, Functions, regras e índices | `firebase.json`, `.firebaserc` |

## Modos do produto

Um tenant pode operar em `campaign` ou `mandate`, conforme `Tenant.systemMode`.

- Campanha: apoiadores, rede, líderes, agenda, grupos, financeiro, pagamentos, resultados e mobilização.
- Mandato: resultado eleitoral, território, agenda pública/privada, emendas, pesquisa legislativa, propostas, comunicação e reembolsos.

O modo altera navegação e disponibilidade de seções, mas não substitui a autorização. Links diretos continuam sujeitos ao perfil, ao status do tenant e às verificações do backend.

## Fluxos de acesso

### Acesso direto ao Firestore

O frontend consulta algumas coleções diretamente. As regras exigem autenticação, tenant ativo, papel compatível e correspondência de `tenantId`. Coleções sensíveis são bloqueadas para o navegador e só podem ser acessadas pelo backend.

### Operações privilegiadas

O frontend chama Cloud Functions para criar usuários, importar dados, executar integrações, pesquisar fontes oficiais e operar pagamentos. Cada handler deve reconstruir a autorização a partir de `request.auth` e do perfil salvo; parâmetros enviados pelo navegador não são prova de identidade ou permissão.

### Processamento assíncrono

Monitores de emendas, alertas, Instagram e mobilização executam por agenda ou fila. Webhooks de WhatsApp e Banco do Brasil entram por endpoints HTTP e precisam validar assinatura, segredo ou vínculo antes de alterar estado.

## Fronteiras arquiteturais

- `tenantId` é a fronteira primária de dados do cliente.
- O navegador não recebe credenciais de integrações nem chaves de criptografia.
- Dados oficiais externos podem ser incompletos ou indisponíveis; falha técnica não equivale a ausência factual.
- Pagamento enviado, aceito ou consistente não equivale a crédito concluído.
- Catálogos públicos estáticos não devem conter CPF, contato ou outros campos pessoais desnecessários.
- O backend usa `southamerica-east1` como região principal das Functions.

## Implantação

`npm run deploy` compila frontend e backend e publica Hosting, Functions, regras e índices. O Firebase não garante atomicidade entre todos esses serviços. Em falha parcial, o operador deve conferir quais recursos foram publicados antes de repetir a operação.

Consulte [Operação](operations.md), [Modelo de segurança](security-model.md) e os [ADRs](adr/README.md).
