# ADR 024 — Planos, implantação e faturamento do Mandato

- Estado: aceito
- Data: 2026-12-06
- Substitui: requisito de aceite do administrador antes da ativação para novas implantações C10; complementa ADR 023 e estende a exceção de App Check do ADR 022 à Callable administrativa C10. Fluxos antigos C02 permanecem compatíveis.

## Contexto

A implantação inteira pertence ao superadmin. O aceite verificado do administrador pode ocorrer depois da ativação. Planos personalizados limitam ações operacionais; cobranças SaaS são registros manuais, separados de confirmação bancária. Mudanças comerciais não devem apagar atribuições nem histórico financeiro.

## Opções consideradas

- Manter implantação dependente do aceite e conferir planos apenas no menu: impediria ativação independente e permitiria bypass por API.
- Integrar gateway e provisionar contas automaticamente: ampliaria o escopo e confundiria declaração manual com pagamento bancário confirmado.
- Separar implantação, vínculo verificado e faturamento em módulo interno Firebase, com snapshots e interseção transacional das permissões: atende o fluxo autorizado sem trocar plataforma.

## Decisão

Adotar a terceira opção. [C10 v1](../specs/mandato-prime-platform-billing-contract.md) define os DTOs, calendário civil America/Sao_Paulo, reajustes, cancelamentos, revisões, recibos e limites. `mandatoPlatformBilling` exige Auth e autorização persistida de plataforma, sem App Check, como console administrativo do ADR 022. `mandatoDeploymentActivation` exige Auth/App Check no aceite. Não há concessão de plataforma por plano, criação Auth, gateway, envio de convite ou automação financeira externa.

Novos gabinetes C10 recebem política v2 diretamente, sem migrar legado. Guard com zero gestores não permite operação antes do primeiro aceite. Ativação verifica configuração/convite, sem simular identidade ou aceite. Convite vincula UID livre, destinatário verificado e credencial atual. Integrações autenticadas continuam exigindo configuração própria e nunca são simuladas por preferência de implantação.

Snapshots versionados de plano/acordo preservam termos passados e transições futuras. A política comum intersecta grants atuais com o plano vigente, incluindo suporte e navegação. SDK legado fica fechado para tenants C10. Pagamentos/estornos são lançamentos imutáveis e serializados por revisão. Cancelamento preserva competência corrente e saldos. Nenhuma nova regra financeira especial para pausa é introduzida.

## Consequências

- Catálogo e contratos de gabinetes são independentes: editar preço de plano não reajusta gabinetes não selecionados.
- Redução de plano não destrói atribuições e a inclusão posterior pode restaurar sua eficácia.
- Reajuste mantém o primeiro vencimento estritamente posterior e começa no segundo, diferentemente de troca de plano por competência explícita.
- Operações têm limites explícitos e atômicos. Listagens extensas exigirão evolução paginada; o servidor recusa totais parciais.
- Emissão mensal é operação explícita reexecutável por gabinete/competência; não há scheduler financeiro autônomo nesta versão.
- Instalação remota, gates, índices, regras e homologação continuam etapas separadas não executadas por este ADR.

O [ADR 025](ADR-025-destinatario-recuperavel-implantacao.md) evolui a persistência do destinatário para permitir recuperação cifrada exclusiva dos detalhes administrativos; preserva os demais limites deste ADR.

O [ADR 026](ADR-026-cadastro-auth-pelo-convidado.md) permite que o convidado crie sua identidade pelo SDK Auth na página do convite; o backend deste ADR continua sem provisionar contas.

O [ADR 029](ADR-029-app-check-ativacao-emulador.md) cria uma exceção de App Check apenas para os endpoints de convite no emulador HML explícito. Ambientes remotos e requisitos de identidade permanecem preservados.

O [ADR 030](ADR-030-ativacao-automatica-apos-aceite.md) permite ativação automática no aceite verificado ou retomada autenticada, quando o superadmin já deixou a implantação pronta.

O [ADR 031](ADR-031-reutilizacao-conta-gabinete-cancelado.md) permite substituir o vínculo do administrador C10 após cancelamento, somente por novo aceite verificado e com histórico preservado; a regra de UID livre mantém-se para os demais casos.

A autoridade global de plataforma foi revista pelo [ADR 041](ADR-041-superadmin-iam.md); os demais limites deste ADR permanecem. O corte remoto ocorre separadamente.

O [ADR 061](ADR-061-antecipacao-acesso-plano.md) substitui parcialmente a simultaneidade entre competência comercial e teto de acesso quando o próximo plano agendado amplia permissões. Preço, faturas e calendário deste ADR permanecem vigentes.

O [ADR 068](ADR-068-permissoes-atuais-do-plano.md) substitui o teto funcional baseado na revisão contratada pelas permissões atuais do plano. Os snapshots comerciais e o calendário de cobrança deste ADR permanecem vigentes.
