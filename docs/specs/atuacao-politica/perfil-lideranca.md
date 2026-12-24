# Perfil da Liderança

**Entrada no menu** `/perfil-lideranca`. **Destino da jornada** `/liderancas/:id`.

## Integração AP03 no Next.js

O [ZIP aprovado](evidencias/ap03/perfil-lideranca-stitch-ap03-01.zip) e a [comparação visual](evidencias/ap03/AP03-INT-comparacao-Stitch-Next.pdf) da branch de origem acompanham esta integração. `/liderancas/:id` abre a identidade recebida do backend. O item de menu **Atuação Política → Perfil da Liderança** conduz ao Diretório para escolher o ID; o retorno preserva filtros, página, foco e rolagem.

O perfil exige `politica.liderancas.read`. Contatos são consultados somente por ação explícita com `politica.liderancas.write`. Notas, visitas, demandas, eventos, emendas e histórico consultam o C07 por aba. Eventos e emendas exigem também os grants dos respectivos módulos; a desvinculação revalida o grant do módulo de origem. As mudanças usam UUID, revisão e inspeção de recibo quando a resposta é incerta. O vínculo de emenda é identificado como declaração do gabinete. A consulta detalhada de emendas já existente neste checkout foi preservada em um painel separado, com a permissão de orçamento; valores publicados são distinguidos da declaração do vínculo. O histórico persistido da recepção aparece no perfil com `politica.recepcao.history.read`, incluindo estado, data, hora e justificativa de retirada.

Perfis criados por aceite da Captação QR conservam o vínculo de origem. Uma retirada posterior da captura sinaliza o perfil com **Captação retirada · Revisão necessária**, conforme o [contrato C07](../mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06).

As referências visuais foram trazidas da branch de origem. A comparação visual não foi refeita neste checkout; os ensaios locais estão registrados no [log de validação](../../validation-log.md).

## Cartão do Trello e checklists por etapa

Um cartão **AP03 · Perfil da Liderança** reúne as três etapas abaixo. Cada ID continua identificando a task e seu commit.

### AP03-01 · Perfil da Liderança · Stitch

**Executor:** Stitch.
Desenhar cabeçalho por identidade e abas de notas, visitas, demandas, eventos, emendas, histórico e fotos.

**Critérios de aceitação**

- [ ] Uma emenda vinculada aparece como declaração do gabinete.
- [ ] Uma retirada continua no histórico da liderança após recolocação.
- [ ] Entregar o código aprovado do Stitch em ZIP e registrar na ficha da rota o arquivo, a versão e as interações entregues.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP03-INT · Perfil da Liderança · Integração Stitch → Codex

**Executor:** Codex. **Depende de:** AP03-01.

Incorporar a versão aprovada de Perfil da Liderança aos componentes Next.js, preservando navegação, permissões e integrações existentes.

**Critérios de aceitação**

- [ ] O Codex comparou o ZIP com a base do Stitch e a árvore atual do projeto, integrou os trechos da task e registrou arquivos alterados, divergências e decisões.
- [ ] Na prévia local, a tela corresponde à referência em desktop e celular. Anexar evidência da comparação nos temas claro e escuro.
- [ ] Reproduzir na prévia o seguinte aceite de apresentação: Uma emenda vinculada aparece como declaração do gabinete.
- [ ] Ações que aguardam contrato ficam identificadas na prévia. O acesso operacional continua sujeito às permissões e à disponibilidade da integração.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

### AP03-02 · Perfil da Liderança · Engenharia

**Executor:** Codex. **Depende de:** AP03-INT.
Ligar getLeader, getLeaderContacts e mandatoPoliticalRelations por aba. Integrar retiradas quando o contrato da recepção estiver disponível.

**Critérios de aceitação**

- [ ] Leitor básico abre o perfil sem receber dados de contato.
- [ ] Alvo indisponível conserva o histórico autorizado, sem mostrar valores financeiros ilustrativos.
- [ ] O Codex entregou o resumo da task, arquivos, verificações e mensagem sugerida para a pessoa responsável fazer o commit individual.

## Referências de implementação

[Comparação visual](../atuacao-politica-stitch.md) · [Integração e permissões](../atuacao-politica-backend.md) · [Contrato C07](../mandato-prime-political-contract.md)
