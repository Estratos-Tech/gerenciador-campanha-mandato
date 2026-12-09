import React from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { MoneyInput } from '../../components/ui/money-input';
import { InputGroup, InputGroupInput } from '../../components/ui/input-group';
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
        <form aria-label="Controles nativos" className="grid gap-3">
          <label>Campo nativo<input placeholder="Campo nativo" /></label>
          <label>Seleção nativa<select defaultValue="one"><option value="one">Primeira opção</option><option value="two">Segunda opção</option></select></label>
          <label>Data nativa<input type="date" /></label>
          <label>Nota nativa<textarea placeholder="Escreva uma nota" /></label>
          <label>Busca combinada<InputGroup><InputGroupInput placeholder="Busca combinada" /></InputGroup></label>
          <label><input type="checkbox" /> Seleção nativa</label>
        </form>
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
