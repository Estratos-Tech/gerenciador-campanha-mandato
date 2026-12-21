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

O cabeçalho, abas de macroáreas, seletor de exercício e navegação lateral devem corresponder ao App Shell do projeto original Stitch, conforme o [fluxo obrigatório](../DESIGN.md). A implementação herdada do menu Figma (Pesquisa Legislativa, nó `22:853`) registra a origem histórica e precisa ser comparada à referência Stitch nas mudanças visuais. O seletor de exercício fica oculto no Diretório, Cadastro e Perfil de Lideranças, pois suas consultas C07 não têm recorte por ano. `components/navigation/FigmaNavigationList.tsx` renderiza a mesma lista no desktop e na gaveta móvel, incluindo seleção pela URL, grupos e estados indisponíveis. O filtro de destinos e permissões permanece em `AppShell`. O rodapé ocupa a base do shell nas páginas curtas e segue o conteúdo nas páginas longas. Não há variante de menu por página.

Em **Atuação Política**, o [Diretório AP01](specs/atuacao-politica/diretorio-liderancas.md) abre `/diretorio-liderancas` e `/liderancas`. O [Cadastro AP02](specs/atuacao-politica/cadastro-lideranca.md) abre `/cadastro-lideranca` e `/liderancas/nova` com `politica.liderancas.write`. O [Perfil AP03](specs/atuacao-politica/perfil-lideranca.md) abre `/liderancas/:id` com `politica.liderancas.read`; o item `/perfil-lideranca` leva à seleção no Diretório. Contatos, eventos e emendas aplicam seus grants adicionais no momento da consulta.
