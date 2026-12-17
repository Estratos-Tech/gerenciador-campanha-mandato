# AP03 · Perfil da Liderança

[C07 v1](../mandato-prime-political-contract.md) · [Diretório AP01](diretorio-liderancas.md) · [Cadastro AP02](cadastro-lideranca.md)

## Referência aprovada

O Remix registra **AP03-01 v1.0, de 17/12/2026**. Seu ZIP interno `perfil-lideranca-stitch-ap03-01.zip` contém o mesmo HTML que `perfil-lideranca-ap03-01.html`. SHA-256 do ZIP interno `7fee8595656269721840f0ff5801099049bd3a45788cdedc7cd0b87f23dd6256`. A [biblioteca original do Stitch](../../references/stitch/stitch_design_system_component_library/perfil_da_lideran_a_feed_dossi_mandato_prime/code.html) orientou a comparação.

O [ZIP aprovado](evidencias/ap03/perfil-lideranca-stitch-ap03-01.zip) e a [comparação em desktop e celular nos temas claro e escuro](evidencias/ap03/AP03-INT-comparacao-Stitch-Next.pdf) acompanham a entrega.

A integração mantém o cabeçalho por identidade, a ação explícita de contatos e sete abas. No Next.js, o shell controla a navegação e o tema. A edição abre um formulário no perfil. Para vincular um alvo, a tela recebe o ID do evento ou o exercício e código da emenda, e o servidor valida a referência no escopo autorizado. Os simuladores de grants, alvos, valores e cenários do protótipo ficam apenas na referência.

## Operação

- O caminho `/liderancas/:id` abre a identidade retornada por `getLeader`. O item `/perfil-lideranca` ajuda a encontrar uma liderança pelo Diretório quando não há ID. O retorno do AP01 preserva filtros, página, foco e posição. A confirmação do AP02 continua abrindo o ID do recibo.
- A rota usa `political.leaders` e `politica.liderancas.read`. O telefone e o e-mail só são consultados mediante ação explícita com `politica.liderancas.write`. A edição dos dados declarados preserva os contatos existentes.
- Notas, visitas e demandas consultam o servidor ao abrir a seção e paginam pelo cursor. Anotações são aditivas. Visitas e demandas usam revisão. A resolução anterior permanece na versão da demanda depois de reabri-la.
- Eventos e emendas exigem também permissão no módulo de origem. A desvinculação revalida essa permissão e conserva versões. Emendas vinculadas aparecem como **Declaração do gabinete**. A projeção do perfil não apresenta valores financeiros.
- O histórico consulta versões por registro e permite filtrar vínculos ativos e desvinculados. Um alvo indisponível conserva o histórico autorizado sem expor dados antigos do alvo. A aba identifica que retiradas e recolocações da recepção aguardam contrato. Fotos ficam em integração até existir uma consulta de acervo autorizado por liderança.
- As alterações enviam UUID e revisão. Em caso de resultado incerto, o formulário permanece aberto e a tela consulta o recibo no serviço correspondente. Se o recibo ainda não existir, o reenvio conserva o UUID, a revisão e o conteúdo.

## Prévia e testes

Com Node.js 22, Java e as dependências da raiz, do frontend e das Functions instaladas, execute `node scripts/ap01-local-preview.mjs --ap03`. O projeto fictício `demo-mandato-ap03` usa portas locais próprias. Abra [o perfil AP03 na prévia](http://127.0.0.1:5195/liderancas/ap03-lideranca). As contas fictícias ficam em `.local/ap01-acessos-ficticios.json`.

[Teste de ponta a ponta](../../../frontend/e2e/ap03-perfil.spec.ts) · [Testes de relações C07](../../../functions/test/mandato-political-relations.integration.cjs)
