'use client';
import type { CampaignExpense } from '@/lib/campaign-types';
import { Button } from '@/components/ui/button';
export function MandateOverview({ name, expenses, eventsCount, canManage, onNavigate }: { name: string; expenses: CampaignExpense[]; eventsCount: number; canManage: boolean; onNavigate: (section: string) => void }) {
  const cards = [ ['Compromissos na agenda', eventsCount], ...(canManage ? [['Despesas cadastradas', expenses.length], ['Despesas com nota informada', expenses.filter(e => e.invoiceNumber).length]] : []) ];
  return <section className="space-y-6"><div><p className="eyebrow">Gestão de mandato</p><h1 className="mt-2 text-3xl font-black">{name}</h1><p className="mt-2 text-muted-foreground">Acompanhe a agenda e a organização administrativa do gabinete.</p></div><div className="grid gap-4 md:grid-cols-3">{cards.map(([label, value]) => <article key={label} className="rounded-2xl border bg-card p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-3 text-3xl font-black">{value}</p></article>)}</div><div className="flex flex-wrap gap-3"><Button onClick={() => onNavigate('Agenda')}>Abrir agenda</Button>{canManage && <Button variant="outline" onClick={() => onNavigate('Financeiro')}>Abrir financeiro</Button>}</div></section>;
}
