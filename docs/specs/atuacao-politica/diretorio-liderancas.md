# AP01 · Diretório de Lideranças

[Cartão AP01](https://trello.com/c/OtObxYGU) · RF-22/23 · [C07 v1](../mandato-prime-political-contract.md) · [C02](../mandato-prime-governance-contract.md)

## Referência e integração

A referência aprovada é o **Stitch AP01-01 v1.0 (16/12/2026)**, registrada na ficha de `remix-mandato-prime.zip`. O ZIP interno `diretorio-liderancas-stitch-ap01-01.zip` contém o mesmo HTML que `diretorio-liderancas-ap01-01.html` (SHA-256 do ZIP interno `5b20d0a2ba641dc083549118e8ebe73f8b66d2bc15fbb3a675774fd955bbbdd3`). O [Carômetro Stitch versionado](../../references/stitch/stitch_design_system_component_library/diret_rio_car_metro_de_lideran_as_mandato_prime/code.html) é a referência original de apresentação, comparada com a biblioteca ZIP e com a base Next.js `8c901bb`.

O [ZIP aprovado](evidencias/ap01/diretorio-liderancas-stitch-ap01-01.zip) e a [comparação em desktop e celular nos temas claro e escuro](evidencias/ap01/AP01-INT-comparacao-Stitch-Next.pdf) acompanham a entrega.

A integração traz a tabela, os cartões com avatar de iniciais e ação “Abrir perfil”, os filtros em grupo e a informação de escopo por página. Usa o shell, a tipografia e os tokens do Next.js, com rolagem horizontal apenas na tabela em telas estreitas. O clique abre o perfil básico do C07, com cargo, partido, localidade e situação declarados. “Modo recepção” e “Nova liderança” são sinalizados como em integração quando a pessoa tem as permissões correspondentes. Contatos, dossiê e cadastro têm entregas próprias (AP02 e AP03).

## Fluxo da rota

- `/diretorio-liderancas` e o alias `/liderancas` abrem a mesma tela de Atuação Política. O perfil básico usa `/liderancas/:id`. O login iniciado no diretório volta à rota de consulta, sujeito à autorização.
- Busca textual restrita aos itens da página. Cargo, partido, UF, código IBGE do município e situação seguem o contrato C07 e são combinados no servidor. Aplicar filtros parte da primeira página. O código do município precisa ser consistente com a UF quando ambos forem preenchidos.
- A lista usa `mandatoPolitical.listLeaders` v1 e continua pelo `nextAfterId`, inclusive quando a janela vem vazia. A paginação mostra quantos registros o servidor examinou naquela janela e quantas lideranças estão visíveis na página. O perfil consulta `getLeader` pelo identificador entregue na projeção. A tela diferencia erro de leitura, acesso negado, página vazia e cursor interrompido.
- Diretório e perfil básico não dependem de exercício orçamentário. O seletor de ano do shell não aparece nessas rotas.
- O retorno do perfil recupera consulta, filtros, modo, página, foco, rolagem da página e posição horizontal da tabela se o usuário veio do diretório na mesma sessão. A memória de navegação é descartada ao recarregar a página, atualizar a autorização, sair ou trocar de sessão. Resultados são relidos ao voltar.
- O frontend exige destino `political.leaders` e grant `politica.liderancas.read`. A Callable revalida a sessão e o alcance do gabinete e da árvore. A rota usa a projeção de leitura do C07 e rejeita respostas do diretório ou perfil básico que tragam campos fora do contrato.

## Teste local

Com as dependências instaladas na raiz, em `frontend/` e em `functions/`, use Node.js 22 e Java para iniciar `node scripts/ap01-local-preview.mjs`. O script exige as portas dedicadas livres, usa o projeto Firebase fictício `demo-mandato-ap01` e conecta Auth, Firestore e Functions a `127.0.0.1`. As flags C02 e C07 valem para o processo local. As contas fictícias e a senha temporária ficam em `.local/ap01-acessos-ficticios.json`.

Abra [o diretório local](http://127.0.0.1:5191/diretorio-liderancas), siga “Voltar à entrada” e faça login por e-mail com a conta Alfa descrita no arquivo. Aplique `TESTE` em Partido e `SP` na UF. A primeira janela é vazia e tem continuação. A página seguinte mostra dois nomes iguais. Cada perfil possui ID e município diferentes. Ao voltar, confirme que a página 2 e os filtros permanecem selecionados. A segunda conta permite reproduzir a negativa de acesso.

- Interface com respostas simuladas: [ap01-diretorio.spec.ts](../../../frontend/e2e/ap01-diretorio.spec.ts).
- Next.js com Auth, Functions e Firestore emulados: [ap01-emuladores.spec.ts](../../../frontend/e2e/ap01-emuladores.spec.ts), com `PRIME_E2E_BASE_URL=http://127.0.0.1:5191`. Capturas desktop e celular em ambos os temas são geradas em `.local/ap01-remix-*.png`; a referência aprovada está nas capturas locais `.local/ap01-stitch-*.png`.
- Contrato C07 e regras de autorização: [mandato-political.integration.cjs](../../../functions/test/mandato-political.integration.cjs).
