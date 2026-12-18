# ADR 040 — Next.js em containers de desenvolvimento e produção

- Estado: aceito
- Data: 2026-12-12
- Substitui: somente a composição provisória sem frontend no Docker Compose do ADR 039; complementa ADRs 004 e 016. Não substitui a decisão de preservar o Hosting publicado até o corte autorizado.

## Contexto

O frontend Next.js recebido foi integrado ao backend e o usuário solicitou sua inclusão no Docker Compose em desenvolvimento e produção. Os contratos Firebase e o modo Functions locais/Auth, Firestore e Storage remotos HML precisam permanecer compatíveis. O container de frontend não precisa de credenciais administrativas.

## Opções consideradas

- Manter Next somente no host: não atende ao pedido de Compose para ambos os ambientes.
- Executar `next dev` em ambos: permite editar fontes, mas não produz runtime de produção isolado.
- Alvos Docker distintos para desenvolvimento e build standalone de produção: preserva o código e separa dependências, configurações e montagem de fontes.

## Decisão

`frontend/Dockerfile` usa Node.js 22, com alvos `development` e `production`, executados como usuário `node`. `compose.yaml` acrescenta o frontend ao modo de desenvolvimento existente, com bind mounts dos fontes, Turbopack padrão da versão instalada, cache de desenvolvimento separado e espera pela saúde das Functions. A porta padrão no host é 5173, configurável; a aplicação escuta em 3000 no container.

O frontend de desenvolvimento encaminha somente Functions para o emulador na porta 5011, a partir do navegador. Auth, Firestore e Storage permanecem remotos HML. O launcher rejeita configuração do frontend apontando para outro projeto antes de adquirir a credencial administrativa temporária do backend. A opção legada de Auth e Functions emulados continua disponível para execução demo fora desse Compose. Nenhum modo dispensa autorização ou App Check no servidor.

`compose.prod.yaml` é independente: executa somente o frontend standalone, assets estáticos e `public`, sem bind mount de fontes, emulador ou credencial administrativa. O backend de produção continua gerenciado no Firebase. O padrão é porta 8080 vinculada ao loopback do host, configurável para a infraestrutura que o publicar. O runtime tem healthcheck, política de reinício e redução de privilégios.

As variáveis públicas Firebase/reCAPTCHA de produção são argumentos explícitos de build. Next incorpora `NEXT_PUBLIC_*` no bundle; mudar projeto ou chave exige reconstruir a imagem. Emuladores são desabilitados nesse build. Arquivos `.env`, credenciais, dependências/cache do host e chaves privadas ficam fora do contexto Docker permitido. Não existe configuração secreta de backend no frontend.

## Consequências

- `npm run dev` passa a iniciar frontend e Functions conforme o fluxo documentado em [Operação](../operations.md#desenvolvimento-com-docker-compose).
- A imagem de produção pode ser construída e verificada localmente, sem publicar Hosting, Functions ou dados remotos.
- TLS, domínio, proxy, preservação de links/webhooks da release vigente e corte público continuam dependendo da infraestrutura e da autorização de publicação. Este ADR define empacotamento/execução, sem escolher um provedor de hospedagem ou publicar a nova aplicação.
- E2e com respostas sintéticas podem usar uma imagem Docker em uma porta loopback explícita; não homologam Firebase, App Check, identidade ou fontes oficiais reais.
- Alterar dependências exige reconstruir a imagem; fontes do desenvolvimento atualizam por hot reload. Desenvolvimento e produção não compartilham o cache `.next`.

O [ADR 064](ADR-064-nextjs-hosting-cloud-run-hml.md) resolve posteriormente o destino público apenas para HML; este ADR continua definindo o empacotamento e o Compose local.
