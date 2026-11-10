# Módulo Emendas e Pesquisa Legislativa

## Objetivo

Consolidar evidências oficiais sobre emendas do parlamentar vinculado ao tenant, monitorar atualizações e permitir pesquisa legislativa sem afirmar mais do que as fontes comprovam.

## Identidade e autorização

O módulo é destinado a administradores autorizados do tenant. O backend resolve a identidade parlamentar e o código orçamentário do cliente. Um nome ou código enviado pelo navegador não autoriza consulta de outro parlamentar.

## Fontes

- Portal da Transparência: execução e documentos de pagamento.
- SIOP: orçamento, autoria, beneficiários, impedimentos, bloqueios e histórico de pedidos.
- Transferegov: planos e instrumentos relacionados.
- Câmara, Senado e referências legais: pesquisa legislativa.

Valores de fontes distintas não devem ser somados sem equivalência semântica comprovada.

## Consolidação

- Preservar a fonte e o identificador de cada evidência.
- Código, ano e autor devem ser validados antes da união.
- Campo ausente não equivale a zero.
- Falha de uma fonte mantém resultado parcial e aviso explícito.
- Pagamento documentado tem prioridade sobre explicações orçamentárias, sem provar crédito em conta.
- Remanejamento só pode ser rotulado quando a evidência do histórico satisfizer todas as condições implementadas; casos ambíguos permanecem sem inferência.
- Impedimento ou bloqueio parcial não comprova ausência total de execução.

## Monitor e alertas

O monitor consulta escopos configurados por tenant. A primeira coleta forma linha de base e não deve disparar alertas históricos. Notificações usam chave de deduplicação e respeitam ativação do tenant, identidade, contato e configuração.

## Programas, chamamentos e prazos do Transferegov

O painel consulta o catálogo público de Transferências Discricionárias e Legais para o exercício e a UF vinculada ao parlamentar do tenant. Registros repetidos pela fonte são agregados por programa, instrumento e janela de proposta. A interface permite filtrar situação, RP, instrumento, público elegível, órgão, programa e ação orçamentária.

- Prazos voluntários, de emenda e de beneficiário específico permanecem separados.
- Programas com até 30 dias para o encerramento são destacados como prazo próximo.
- RP publicado no nome, descrição ou qualificação é preservado. Proposta voluntária sem indicação de emenda pode ser classificada como RP2 com rótulo explícito de inferência.
- Quando a fonte informa apenas que se trata de emenda, sem distinguir autoria individual ou de comissão, o sistema exibe RP6/RP8 como possibilidades, sem fabricar uma classificação única.
- Quando há credencial SIOP e ação orçamentária compatível, o painel cruza o programa com as emendas indicadas do tenant e usa o RP confirmado nesse item orçamentário.
- A primeira sincronização automática forma baseline. Consultas posteriores criam alertas para programa recém-aberto, prazo alterado ou transição para até 30 dias do encerramento.
- A elegibilidade exibida reproduz a natureza jurídica publicada; não substitui a conferência dos critérios completos do programa.

## Pesquisa legislativa

Consultas possuem limites de fonte e paginação. Análise automatizada deve citar somente IDs presentes no conjunto validado. O resultado não confirma ineditismo, vigência, constitucionalidade ou viabilidade jurídica.

## Configuração sensível

CPF/senha SIOP e demais credenciais são cifrados. Sessões obtidas no login ficam apenas em memória durante a consulta. Respostas de login não devem ser registradas nem devolvidas integralmente. Credencial principal inválida não deve causar fallback silencioso para credencial antiga.

## Implementação e testes

- Backend: `functions/src/amendments*.ts`, `functions/src/transfer-programs.ts`, `legislative-research*.ts`, `amendment-*.ts`.
- Interface: `app/amendments-view.tsx`, `app/transfer-programs-view.tsx`, `app/legislative-research-view.tsx` e painéis relacionados.
- Testes: `functions/test/amendment*.test.cjs`, `amendments*.test.cjs`, `transfer-programs.test.cjs`, `siop-auth.test.cjs`, `legislative-research*.test.cjs`.
- Registro detalhado existente: [emendas-e-pesquisa-legislativa.md](../emendas-e-pesquisa-legislativa.md).
