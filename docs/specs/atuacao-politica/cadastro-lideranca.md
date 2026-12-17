# AP02 · Cadastro de Liderança

[C07 v1](../mandato-prime-political-contract.md#cadastro-de-liderança-independente-de-conta) · [Diretório AP01](diretorio-liderancas.md)

## Referência aprovada

O Remix registra **AP02-01 v1.0, de 16/12/2026**. O ZIP interno `cadastro-lideranca-stitch-ap02-01.zip` contém o mesmo HTML que `cadastro-lideranca-ap02-01.html`. SHA-256 do ZIP interno `00da4ca4470fac8c788c8fa2c8f714e4eee85d79683f64b150e33bf24140eb65`. A [tela original da biblioteca Stitch](../../references/stitch/stitch_design_system_component_library/cadastro_de_nova_lideran_a_mandato_prime/code.html) serviu de referência para a comparação.

O [ZIP aprovado](evidencias/ap02/cadastro-lideranca-stitch-ap02-01.zip) e a [comparação em desktop e celular nos dois temas](evidencias/ap02/AP02-INT-comparacao-Stitch-Next.pdf) acompanham a entrega.

O Next.js mantém preenchimento por grupos, revisão com edição e recibo. A interface usa o shell existente, oferece todas as UFs e inicia cargo e UF como não declarados. O recibo aparece no destino do cadastro para abrir a liderança pelo identificador atribuído pelo backend. Foto, pautas, assessor e campos de organização da biblioteca original não fazem parte do contrato de cadastro.

## Integração

- `/cadastro-lideranca` e `/liderancas/nova` abrem a mesma tela. Entrada pelo menu ou pelo botão **Nova liderança** no Diretório. O destino C02 é `political.leaders` e o acesso ao formulário exige `politica.liderancas.write`.
- A tela valida nome, partido, telefone, e-mail e o prefixo do código IBGE em relação à UF antes da revisão. **Editar dados** volta com todos os valores preenchidos. Os contatos são opcionais e só são enviados quando preenchidos.
- **Confirmar cadastro** usa `mandatoPolitical.createLeader` e uma operação UUID. A conclusão exige recibo compatível com essa operação. A navegação abre `/liderancas/:id` a partir de `resourceId`. A leitura do perfil continua sujeita a `politica.liderancas.read`. Um operador sem leitura pode ver o recibo do cadastro que acabou de realizar, durante a mesma sessão autorizada.
- Em falha confirmada, o rascunho continua disponível para editar. Em resultado incerto, consulte `inspectOperation`. Se o recibo estiver em aberto, a tela permite reenviar apenas o mesmo payload com o mesmo UUID. A operação pendente e o recibo ficam em memória na sessão autorizada.
- O backend vigente aplica escopo de gabinete e árvore, além dos grants. A criação não provisiona acesso nem expõe contatos no perfil básico.

## Ensaio local

Inicie `node scripts/ap01-local-preview.mjs` e abra [o cadastro local](http://127.0.0.1:5191/cadastro-lideranca). A conta fictícia AP02 está no arquivo `.local/ap01-acessos-ficticios.json`. O ensaio usa Auth, Functions e Firestore emulados.

- [Testes da interface](../../../frontend/e2e/ap02-cadastro.spec.ts)
- [Teste com Firebase emulado](../../../frontend/e2e/ap02-emuladores.spec.ts)
