# Propostas e Comunicação

> Referência detalhada de fontes e validações. A especificação vigente está em [Módulo Mandato](modules/mandate.md).

## Propostas

O catálogo e os planos vêm dos arquivos oficiais do TSE (`consulta_cand` e `proposta_governo`). A candidatura é validada por ano, cargo, território e identificador antes de obter o PDF. O arquivo fica em `public-proposals/` no Firebase Storage; não há importação de planilha nesta integração.

O download do PDF permanece disponível mesmo quando seu texto não pode ser extraído. A pesquisa por tema funciona sobre o texto extraído e não interpreta imagens. Planos de governo registrados no TSE são esperados para presidente, governador e prefeito; não se deve inventar um plano para cargos legislativos.

O bucket padrão deve estar provisionado. `storage.rules` bloqueia listagem, envio e leitura direta pelos clientes. O backend usa Firebase Admin e fornece uma URL de download por documento público. Certificados e dados bancários não são armazenados nesse caminho.

## Comunicação

A função `mandatePublicData` resolve o parlamentar pelo cadastro do cliente e valida o vínculo do usuário. O nome enviado pelo navegador não pode substituir essa identidade.

Fontes: discursos individuais da API v2 da Câmara, transcrições do serviço oficial de sessões, notas taquigráficas de eventos encerrados no ESCRIBA e textos integrais dos pronunciamentos publicados na API do Senado. A busca de menções usa o nome parlamentar normalizado no texto integral, sem depender do resumo. Referências indiretas, apelidos e conteúdo ainda não transcrito não têm cobertura garantida.

Consultas abrangem até 32 dias e avançam em blocos de 24 documentos, com progresso e possibilidade de interrupção. O identificador do catálogo impede continuar silenciosamente quando a fonte muda no meio da consulta. Falhas e publicações sem notas são informadas; uma consulta parcial não significa ausência de falas. Falas equivalentes publicadas em dois serviços são agrupadas na interface.

A seção de assinatura abre o serviço oficial “Siga por e-mail”. Esse boletim exige inscrição na Câmara e não substitui a pesquisa de menções. Nenhuma inscrição é criada automaticamente.

## Validação

- `node scripts/test-mandate-content.cjs`
- `node scripts/test-mandate-publication.cjs`
- TypeScript do frontend e de `functions`, testes unitários e build do Vite.
- Testar PDF completo, filtro temático sem ocultar o anexo, autoria, menção fora do resumo, paginação e avisos de cobertura.

Fontes oficiais: https://dadosabertos.tse.jus.br/dataset/candidatos-2026 e https://www2.camara.leg.br/atividade-legislativa/discursos-e-notas-taquigraficas/pesquisa/como-pesquisar

### Verificação publicada em 26/10/2026

Frontend, `mandatePublicData` e regras de Storage publicados. No Safari autenticado, a proposta de Celina Leão/DF/2026 retornou o PDF completo com 42 páginas. A consulta de Comunicação de Fernando Máximo em 02/09/2026 percorreu 179 documentos e apresentou uma fala integral, agrupando as versões duplicadas. Treze notas do ESCRIBA retornaram HTTP 403 ao backend; a interface lista os links e a falha de cada publicação. Isso é cobertura parcial de comissões, não evidência de ausência de menções. O conteúdo pode ser acessível no portal da Câmara mesmo quando a requisição do servidor é recusada.
