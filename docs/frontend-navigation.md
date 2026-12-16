# Navegação por módulos

O Next.js deve usar a URL para representar a página ativa e o contexto de navegação C02 v2 para decidir quais destinos privados apresentar. O identificador do destino e as permissões efetivas são retornados por `mandatoTeam` v2 com `action:'getNavigationContext'`. Revalide o contexto quando a sessão ou o gabinete mudar. A mesma restrição se aplica à navegação pelo menu, ao link direto e à recarga. As Callables e as regras do Firestore aplicam a autorização das operações. [Governança C02](specs/mandato-prime-governance-contract.md) · [Permissões](specs/mandato-prime-permission-matrix.md)

As áreas previstas são Gestão do Gabinete, Legislativo, Orçamento e Atuação Política. Administração da Plataforma usa autorização global própria. No modo Campanha, preserve os destinos de relacionamento, mobilização e finanças que pertencem ao tenant. A seleção visual de área não determina o escopo de dados.

O [mapa de integração do Next.js](specs/stitch-mapa-de-rotas.md) lista rotas, Callables, links externos e endereços públicos. Preserve a distinção entre Agenda Oficial e Eventos internos, Produção Legislativa e Planos Eleitorais, Recepção política e Portaria de eventos.


Durante a restauração da sessão e a leitura do contexto C02, as rotas privadas mostram o estado de verificação. Uma falha transitória de `getMandatoAccess` ou `getNavigationContext` apresenta erro de consulta com ação para tentar novamente. A ausência de autorização só é apresentada após o término da verificação. O link de convite de equipe continua acessível para o destinatário sem vínculo prévio.

As rotas privadas ainda em integração exibem esse estado dentro do shell, com barra superior e menu dos destinos autorizados. O estado de integração só aparece após confirmar o acesso ao destino; links diretos sem autorização continuam bloqueados.

No módulo Orçamento, o menu lateral e o menu móvel agrupam os destinos por tema:

- **Visão geral:** Dashboard Executivo.
- **Emendas:** Consulta & Filtros, Assistente Factual, Acompanhamento (Kanban), Beneficiários & Entidades e Registros Manuais (indisponível no menu lateral).
- **Programas e convênios:** Consulta de Programas e Alertas de Programas.
- **Alertas:** Alertas de Execução e Central de Alertas.
- **Financeiro do gabinete:** Financeiro do Gabinete, Pagamentos & Remessas e Reembolsos & Notas.

Os grupos são apresentados somente quando possuem itens visíveis após a aplicação dos filtros de acesso existentes. No menu recolhido, divisórias preservam a separação entre temas e os ícones mantêm seus títulos.
