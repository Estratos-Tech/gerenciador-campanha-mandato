# Mandato Prime no Next.js

A Jornada 1 usa o frontend Stitch da revisão `c9dfa26`. Instale as dependências com `npm --prefix frontend ci`, copie `frontend/.env.example` para `frontend/.env.local` e preencha a configuração pública do Firebase. Execute `npm run dev:frontend` para abrir `/entrar` na porta 5173. O Compose de desenvolvimento também inicia o emulador de Functions.

## Como validar a Jornada 1

Com uma conta de plataforma autorizada, entre em `/superadmin-console`. Escolha **Implantar gabinete**, selecione um parlamentar do catálogo e um plano ativo. Informe os dados da implantação e um destinatário de teste. Revise o parlamentar, o plano e o endereço antes de confirmar. Copie o convite e abra o link em janela privativa. A tela de ativação deve mostrar o destinatário validado.

Uma conta comum deve receber acesso negado ao console. Se a emissão perder a resposta, consulte o recibo. Um recibo confirmado sem token orienta a reemissão explícita. A suíte cobre esses cenários com transporte Firebase sintético.

```bash
npm --prefix frontend run test:e2e -- e2e/jornada-1-stitch.spec.ts
```
