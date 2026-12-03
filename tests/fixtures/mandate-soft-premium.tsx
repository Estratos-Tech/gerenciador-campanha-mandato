import React from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { MoneyInput } from '../../components/ui/money-input';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '../../components/ui/dialog';
import { Skeleton } from '../../components/ui/skeleton';
import '../../app/globals.css';

createRoot(document.getElementById('root')!).render(
  <main className="mandate-shell" style={{ padding: 24, maxWidth: 720, margin: 'auto' }}>
    <Card>
      <CardHeader><CardTitle>Componentes do Mandato</CardTitle></CardHeader>
      <CardContent className="grid gap-4">
        <label>Pesquisar emendas<Input placeholder="Número ou município" /></label>
        <label>Identificador oficial<Input value="202600000001" readOnly /></label>
        <label>Valor previsto<MoneyInput type="number" value="1450" readOnly /></label>
        <code>202600000001</code>
        <label>Campo indisponível<Input disabled value="Indisponível" readOnly /></label>
        <label>Documento inválido<Input aria-invalid="true" aria-describedby="document-error" /></label>
        <p id="document-error">Confira o documento informado.</p>
        <Button disabled>Atualizando…</Button>
        <Button variant="outline">Limpar filtros</Button>
        <Skeleton aria-label="Carregando dados" className="h-5 w-full" />
        <Dialog>
          <DialogTrigger render={<Button />}>Ver detalhes</DialogTrigger>
          <DialogContent>
            <DialogTitle>Fonte oficial</DialogTitle>
            <p>Consulta com cobertura parcial. Pagamento não confirmado.</p>
            <Input aria-label="Anotação interna" />
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  </main>,
);
