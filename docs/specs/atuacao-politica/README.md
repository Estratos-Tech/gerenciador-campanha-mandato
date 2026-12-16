# Atuação Política por rota

Cada rota possui um cartão no Trello com três checklists, executadas nesta ordem.

1. **Apresentação no Stitch (01).** Entregar o código do desenho aprovado em ZIP e registrar na ficha da rota o nome do arquivo, a versão e as interações previstas.
2. **Integração Stitch → Codex (INT).** O Codex incorpora a entrega ao frontend Next.js e compara a prévia local com a versão aprovada. O aceite exige evidência da tela e do percurso específico da rota.
3. **Engenharia no Codex (02).** Conectar a interface integrada aos dados e às permissões, testar o fluxo pela entrada operacional e conferir o resultado após recarga quando houver gravação.

Se o Stitch revisar uma tela após o aceite, reabrir a etapa INT da rota, registrar a nova versão e repetir a comparação e os testes afetados antes de encerrar a engenharia. A preparação dos contratos pode avançar em paralelo.

As fichas seguem a ordem do menu. Para a integração, começar pelo diretório antes do perfil e pela agenda de eventos antes de detalhe, ata, acervo e portaria. A Agenda Oficial tem autorização e calendário próprios.

- [Diretório de Lideranças](diretorio-liderancas.md)
- [Cadastro de Liderança](cadastro-lideranca.md)
- [Perfil da Liderança](perfil-lideranca.md)
- [Captação QR (Assessor)](cartao-qr-assessor.md)
- [Modo Recepção](modo-recepcao.md)
- [Agenda Oficial](agenda-oficial.md)
- [Agenda de Eventos](agenda-eventos.md)
- [Cadastro de Evento](cadastro-evento.md)
- [Detalhe de Evento](detalhe-evento.md)
- [Anotações do Evento](anotacoes-evento.md)
- [Acervo de Fotos](acervo-fotos.md)
- [Portaria & Check-in](portaria-checkin.md)

## Integração do ZIP e commit por task

O Codex identifica o ZIP recebido e a task, confere o estado do Git e extrai o pacote em diretório temporário. Quando a base da exportação anterior estiver disponível, compara as duas versões do Stitch para identificar a mudança solicitada. Em seguida, compara esses arquivos com o frontend atual, inclusive alterações locais. Se a base anterior estiver indisponível, registra esse limite e usa o diff com a árvore atual e os critérios do cartão para delimitar a entrega.

No etapa INT, o Codex aplica apenas os trechos necessários à rota, inclusive em componentes compartilhados. Um arquivo ausente de um ZIP parcial não autoriza apagar seu equivalente no projeto. A revisão do diff final deve confirmar a preservação das adaptações locais de navegação, autorização e acesso a dados. Quando um ZIP abranger várias tasks, cada uma recebe sua própria integração e verificação.

Ao encerrar **cada etapa**, o Codex informa o ID, o resultado entregue, os arquivos ou trechos que pertencem à task, as verificações executadas com seus resultados e eventuais pendências. Entrega também uma mensagem de commit pronta para copiar, baseada no diff efetivo. A pessoa que acompanha revisa esses trechos e faz **um commit por task**. Na etapa Stitch, o registro da versão entregue na ficha pode compor o commit de apresentação. A incorporação ao frontend pertence à etapa INT.

Exemplo de mensagem para uma integração que entregou o diálogo descrito na ficha de recepção:

`feat(recepcao): integrar diálogo de retirada justificada do Stitch [AP05-INT]`

## Transferência para o Trello

Os 12 cartões foram publicados no [quadro do projeto](https://trello.com/b/11eShvKH/gerenciador-de-campanha-e-mandato), com 36 checklists e 152 critérios pendentes. Conferência individual realizada em 14/12/2026.

- [AP01](https://trello.com/c/OtObxYGU/92-ap01-diret%C3%B3rio-de-lideran%C3%A7as)
- [AP02](https://trello.com/c/JU8JhnRy/93-ap02-cadastro-de-lideran%C3%A7a)
- [AP03](https://trello.com/c/muoD3RBy/94-ap03-perfil-da-lideran%C3%A7a)
- [AP04](https://trello.com/c/PzCuS4RN/95-ap04-capta%C3%A7%C3%A3o-qr-assessor)
- [AP05](https://trello.com/c/n6MQEExx/96-ap05-modo-recep%C3%A7%C3%A3o)
- [AP06](https://trello.com/c/opnt3Twb/97-ap06-agenda-oficial)
- [AP07](https://trello.com/c/5w5Jzl6h/98-ap07-agenda-de-eventos)
- [AP08](https://trello.com/c/FQcLkXTu/99-ap08-cadastro-de-evento)
- [AP09](https://trello.com/c/IrkVQ2Gz/100-ap09-detalhe-de-evento)
- [AP10](https://trello.com/c/zeaQfSoZ/101-ap10-anota%C3%A7%C3%B5es-do-evento)
- [AP11](https://trello.com/c/KRYVJmzN/102-ap11-acervo-de-fotos)
- [AP12](https://trello.com/c/d1RJDE1r/103-ap12-portaria-check-in)

O [backlog JSON](cartoes-trello.json) contém 12 cartões, contendo 36 etapas. Cada cartão contém três checklists. O esquema version 2 usa cards para as rotas, stages para as tasks originais e checklists para os critérios de cada etapa. Os IDs das etapas e dependsOn preservam a sequência e a identificação dos commits. O executor identifica quem conduz cada etapa.

No quadro, os cartões usam as listas existentes de **Pendentes → Em andamento → Em validação → Concluídas**, com **Aguardando acesso ou integração** quando houver dependência. As três etapas são acompanhadas pelas checklists do cartão. Uma etiqueta pode indicar a etapa atual quando solicitada. Ao encerrar uma etapa, o Codex registra a entrega e sugere a mensagem para o commit individual da pessoa que acompanha.
