# ADR 016 — Frontend e Functions FNS no Docker Compose

A parte referente ao frontend foi revista pelo [ADR 039](ADR-039-retirada-vite-transicao-nextjs.md).

- Estado: aceito
- Data: 2026-11-22
- Substitui: nenhuma decisão integralmente; complementa ADRs 004, 005, 008 e 014 quanto à execução local.

## Contexto

O usuário solicitou iniciar a branch FNS com Docker Compose incluindo o emulador, em lugar do preview Vite/Functions no host. O Compose legado de demonstração divergia do resolvedor atual, que exige HML remoto e permite somente Functions locais.

## Opções consideradas

- Manter processos separados no host: não atende ao comando solicitado.
- Reutilizar o Compose demo com Auth/Firestore e seed: diverge da identidade e da origem HML vigentes.
- Executar frontend e Functions no Compose com identidade temporária: preserva os contratos existentes e atende ao fluxo solicitado.

## Decisão

`npm run dev` inicia os serviços frontend e Functions pelo Compose, incluindo Emulator UI. Auth, Firestore e Storage continuam remotos HML. O launcher valida projeto/identidade antes de iniciar Docker e remove sua credencial temporária no encerramento. O arquivo backend HML existente é montado somente para leitura, sem copiar valores ou alterar a origem do ADR 014. A imagem exclui arquivos de configuração, credenciais e dados do host.

## Consequências

O modo requer Linux/Docker Engine, Node.js 22 e conta CLI autorizada. As portas locais são: frontend 5173, Functions 5011 e UI 4011. Alterações no backend exigem reconstrução. Ações locais podem gravar no HML; inicialização não executa sincronização, seed, scheduler ou deploy. Operação e limites estão em [Operação](../operations.md#desenvolvimento-com-docker-compose).
