"use client";
import { SpatialButton } from "@/design-system";

import { useState } from "react";
import { Banknote, Calculator, Car, Download, Fuel, Gauge, LockKeyhole, Plus, Settings2, UsersRound, WalletCards } from "lucide-react";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";

const tabs = [
  { id: "overview", label: "Visão geral", icon: Gauge },
  { id: "forecast", label: "Previsão de custos", icon: Calculator },
  { id: "expenses", label: "Despesas", icon: WalletCards },
  { id: "contractors", label: "Contratados", icon: UsersRound },
  { id: "fuel", label: "Combustível", icon: Fuel },
  { id: "vehicles", label: "Veículos", icon: Car },
  { id: "payments", label: "Pagamentos", icon: Banknote },
] as const;
type Tab = (typeof tabs)[number]["id"];
const button = "inline-flex items-center gap-2 rounded-md border border-light-outline-variant bg-light-surface px-3 py-2 text-label-sm font-semibold text-light-on-surface-variant opacity-60 dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-on-surface-variant";
const metric = "font-headline text-headline-md font-bold tabular-nums text-light-on-surface dark:text-dark-on-surface";

function Metric({ label, detail, icon: Icon }: { label: string; detail?: string; icon: typeof Gauge }) {
  return <GlassPanel className="min-h-36 p-5"><Icon className="h-5 w-5 text-light-primary dark:text-dark-primary" /><p className="mt-4 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{label}</p><p className={`mt-1 ${metric}`}>—</p>{detail && <p className="mt-1 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{detail}</p>}</GlassPanel>;
}

function EmptySection({ title, description, action }: { title: string; description: string; action?: string }) {
  return <GlassPanel className="p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-headline text-title-md font-bold">{title}</h2><p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{description}</p></div>{action && <SpatialButton variant="outline" type="button" disabled title="Aguarda a API financeira autorizada" className={button}><Plus className="h-4 w-4" />{action}</SpatialButton>}</div><div className="mt-5 rounded-md border border-dashed border-light-outline-variant bg-light-surface-variant/40 p-8 text-center text-body-sm text-light-on-surface-variant dark:border-dark-outline-variant dark:bg-dark-surface-variant/40 dark:text-dark-on-surface-variant">Dados financeiros indisponíveis nesta prévia.</div></GlassPanel>;
}

export function FinanceLegacyPreview() {
  const [tab, setTab] = useState<Tab>("overview");
  return <div className="flex flex-col gap-gutter-lg">
    <PageHeader eyebrow="Prestação de contas e orçamento" title="Controle de gastos" description="Despesas, previsões, fases, limites, contratados, combustível e veículos em uma visão financeira." />
    <GlassPanel className="flex items-start gap-3 border-l-4 border-l-light-tertiary p-4" ><LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-light-tertiary dark:text-dark-tertiary" /><div><Badge tone="tertiary">Prévia da interface</Badge><p className="mt-2 text-body-sm">A consulta e a gravação dos dados do gabinete aguardam a API financeira C02. Nenhum valor ou pagamento é confirmado nesta página.</p></div></GlassPanel>
    <div className="flex flex-wrap gap-2"><SpatialButton variant="outline" type="button" disabled title="Aguarda integração financeira" className={button}><Download className="h-4 w-4" />Exportar para o contador</SpatialButton><SpatialButton variant="outline" type="button" disabled title="Aguarda integração financeira" className={button}><Settings2 className="h-4 w-4" />Limites</SpatialButton><SpatialButton variant="outline" type="button" disabled title="Aguarda integração financeira" className={button}><Plus className="h-4 w-4" />Nova despesa</SpatialButton></div>
    <GlassPanel className="p-4"><h2 className="font-headline text-title-md font-bold">Categorias de despesas</h2><p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Categorias serão carregadas do gabinete quando o serviço estiver disponível.</p><div className="mt-3 flex flex-wrap gap-2"><input aria-label="Nova categoria" placeholder="Ex.: Material de campanha" disabled className="min-w-0 flex-1 rounded-md border border-light-outline-variant bg-light-surface px-3 py-2 text-body-sm disabled:opacity-60 dark:border-dark-outline-variant dark:bg-dark-surface" /><SpatialButton variant="outline" type="button" disabled className={button}><Plus className="h-4 w-4" />Cadastrar categoria</SpatialButton></div></GlassPanel>
    <div role="tablist" aria-label="Seções do Financeiro" className="flex gap-2 overflow-x-auto pb-1">{tabs.map(({ id, label, icon: Icon }) => <SpatialButton variant="primary" key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className="inline-flex shrink-0 items-center gap-2 rounded-md border border-light-outline-variant bg-light-surface px-4 py-2 text-label-sm font-semibold text-light-on-surface hover:bg-light-surface-variant focus-visible:outline-2 focus-visible:outline-light-primary aria-selected:border-light-primary aria-selected:bg-light-primary aria-selected:text-white dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-on-surface dark:hover:bg-dark-surface-variant dark:aria-selected:bg-dark-primary dark:aria-selected:text-dark-on-primary"><Icon className="h-4 w-4" />{label}</SpatialButton>)}</div>
    <div role="tabpanel">
      {tab === "overview" && <div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5"><Metric label="Recursos" icon={Banknote} /><div className="sm:col-span-2 xl:col-span-3"><GlassPanel className="h-full p-5"><WalletCards className="h-5 w-5 text-light-primary dark:text-dark-primary" /><p className="mt-3 text-body-sm font-semibold">Totais da campanha</p><div className="mt-4 grid grid-cols-3 gap-3"><div><p className="text-label-sm">Pago internamente</p><p className={metric}>—</p></div><div><p className="text-label-sm">Previsão</p><p className={metric}>—</p></div><div><p className="text-label-sm">Fora da campanha</p><p className={metric}>—</p></div></div></GlassPanel></div><Metric label="Saldo após previsão" icon={Gauge} /></div><div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]"><EmptySection title="Orçamento por fase" description="Recursos, previsão e saldo das 1ª e 2ª fases." /><EmptySection title="Conferências automáticas" description="Limites e divergências serão avaliados após a leitura dos lançamentos." /></div><div className="grid gap-4 sm:grid-cols-3"><Metric label="Pessoas contratadas" icon={UsersRound} /><Metric label="Locação de veículos" icon={Car} /><Metric label="Combustível" icon={Fuel} /></div><EmptySection title="Próximos pagamentos" description="Compromissos e vencimentos do gabinete." /></div>}
      {tab === "forecast" && <div className="grid gap-4 lg:grid-cols-2"><EmptySection title="Previsão" description="Parcelas previstas dentro dos recursos da campanha." action="Cadastrar previsão" /><EmptySection title="Previsão fora da campanha" description="Parcelas previstas com outra origem de recursos." /></div>}
      {tab === "expenses" && <div className="space-y-4"><GlassPanel className="grid gap-3 p-4 sm:grid-cols-3"><label className="text-label-sm font-semibold">Período das despesas<select disabled className="mt-2 w-full rounded-md border border-light-outline-variant bg-light-surface p-2 disabled:opacity-60 dark:border-dark-outline-variant dark:bg-dark-surface"><option>Todo o período</option></select></label><label className="text-label-sm font-semibold">Filtrar pela data de<select disabled className="mt-2 w-full rounded-md border border-light-outline-variant bg-light-surface p-2 disabled:opacity-60 dark:border-dark-outline-variant dark:bg-dark-surface"><option>Vencimento</option></select></label><label className="text-label-sm font-semibold">Situação<select disabled className="mt-2 w-full rounded-md border border-light-outline-variant bg-light-surface p-2 disabled:opacity-60 dark:border-dark-outline-variant dark:bg-dark-surface"><option>Todos os status</option></select></label><p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant sm:col-span-3">Os filtros da lista não alteram os totais globais da visão geral.</p></GlassPanel><EmptySection title="Despesas" description="Lançamentos com fornecedor, categoria, fases, situação e evidência de origem." action="Nova despesa" /></div>}
      {tab === "contractors" && <EmptySection title="Contratados" description="Prestadores ativos, contrato e valores por fase." />}
      {tab === "fuel" && <EmptySection title="Combustível" description="Abastecimentos, veículo, documento e valor declarado." action="Novo abastecimento" />}
      {tab === "vehicles" && <EmptySection title="Veículos vinculados" description="Placa, modelo, proprietário e período de vínculo." action="Novo veículo" />}
      {tab === "payments" && <EmptySection title="Pagamentos" description="Lotes bancários e conferência têm autorização e estados próprios. Despesa cadastrada não confirma pagamento." />}
    </div>
  </div>;
}
