"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Building2, Search, SlidersHorizontal } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { amendmentsCall, amendmentErrorMessage, AmendmentCallError, type AmendmentContext } from "@/lib/backend/amendments";
import { beneficiaryMetrics, beneficiaryCoverage, beneficiaryRows, combineBeneficiaryYears, filterBeneficiaryRows, groupBeneficiaryAmendments, maskBeneficiaryCnpj, validBeneficiaryProfile, type BeneficiaryProfile, type BeneficiaryFilters } from "@/lib/beneficiaries";

const control = "rounded-md atomic-border bg-light-surface dark:bg-dark-surface px-3 py-2 text-body-sm focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary disabled:opacity-50";
const muted = "text-light-on-surface-variant dark:text-dark-on-surface-variant";
const emptyFilters = (): BeneficiaryFilters => ({ search: "", years: [], amendments: [], sources: [], statuses: [], roles: [], municipalities: [] });
const money = (value: number | null) => value === null ? "Não informado" : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("pt-BR") : "Não informado";
const denied = (error: unknown) => error instanceof AmendmentCallError && ["permission-denied", "unauthenticated", "failed-precondition"].includes(error.code);
const safeUrl = (value: string) => { try { const url = new URL(value); return url.protocol === "https:" ? url.href : undefined; } catch { return undefined; } };

export function BeneficiariosEntidadesView() {
  const { user, accessContext, navigationContext, sessionRevoked } = useMandato();
  const params = useSearchParams();
  return <Beneficiaries key={JSON.stringify([user?.uid, accessContext?.workspace?.tenantId, navigationContext?.policyRevision, navigationContext?.memberRevision, sessionRevoked, params.toString()])} />;
}

function Beneficiaries() {
  const { accessContext, hasPermission, sessionRevoked } = useMandato();
  const params = useSearchParams();
  const router = useRouter();
  const tenant = accessContext?.workspace?.tenantId ?? "";
  const canRead = !!tenant && !sessionRevoked && hasPermission("orcamento.emendas.read");
  const appliedCnpj = (params.get("cnpj") ?? "").replace(/\D/g, "");
  const requestedYears = [...new Set((params.get("exercicio") ?? "").split(",").filter(value => /^\d{4}$/.test(value)).map(Number))].sort((a, b) => b - a);
  const [cnpj, setCnpj] = useState(maskBeneficiaryCnpj(appliedCnpj));
  const [years, setYears] = useState<number[] | null>(requestedYears.length ? requestedYears : null);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const context = useQuery({ queryKey: ["beneficiaries", tenant, "context"], enabled: canRead, staleTime: 60_000,
    queryFn: () => amendmentsCall<AmendmentContext>(tenant, "context") });
  const availableYears = [...new Set(context.data?.years ?? [])].sort((a, b) => b - a);
  const selected = years ?? availableYears.slice(0, 1);
  const validLink = appliedCnpj.length === 14 && requestedYears.length > 0 && requestedYears.every(year => availableYears.includes(year));
  const queries = useQueries({ queries: (validLink && canRead && !context.isError ? requestedYears : []).map(year => ({
    queryKey: ["beneficiaries", tenant, context.data?.identityKey, appliedCnpj, year], staleTime: 5 * 60_000,
    queryFn: async () => {
      const value = await amendmentsCall<BeneficiaryProfile>(tenant, "beneficiaryProfile", { cnpj: appliedCnpj, year });
      if (!validBeneficiaryProfile(value, appliedCnpj, year)) throw new Error("A resposta não corresponde ao CNPJ e exercício consultados.");
      return value;
    },
  })) });
  const accessLost = !canRead || denied(context.error) || queries.some(query => denied(query.error));
  const loading = queries.some(query => query.isPending);
  const profiles = queries.flatMap(query => query.data ? [query.data] : []);
  const failedYears = requestedYears.filter((_, index) => queries[index]?.isError);
  const profile = !accessLost && !context.isError && !loading ? combineBeneficiaryYears(profiles, requestedYears, failedYears) : null;
  const rows = profile ? beneficiaryRows(profiles) : [];
  const groups = groupBeneficiaryAmendments(filterBeneficiaryRows(rows, filters));
  const pageCount = Math.max(1, Math.ceil(groups.length / 10));
  const company = profile?.company;
  const publishedName = rows.find(row => row.name);
  const pending = cnpj.replace(/\D/g, "") !== appliedCnpj || selected.join(",") !== requestedYears.join(",");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (cnpj.replace(/\D/g, "").length !== 14) return setError("Informe um CNPJ com 14 dígitos.");
    if (!selected.length || selected.some(year => !availableYears.includes(year))) return setError("Selecione pelo menos um exercício autorizado.");
    setError("");
    if (!pending && validLink) { queries.forEach(query => void query.refetch()); return; }
    router.replace(`/beneficiarios-entidades?${new URLSearchParams({ cnpj: cnpj.replace(/\D/g, ""), exercicio: selected.join(",") })}`, { scroll: false });
  }
  const dimensions = [
    ["years", "Exercício", (row: typeof rows[number]) => String(row.year)],
    ["amendments", "Emenda", (row: typeof rows[number]) => row.amendment],
    ["sources", "Fonte", (row: typeof rows[number]) => row.source],
    ["statuses", "Situação", (row: typeof rows[number]) => row.status ?? ""],
    ["roles", "Tipo de vínculo", (row: typeof rows[number]) => row.role ?? ""],
    ["municipalities", "Município", (row: typeof rows[number]) => row.municipality ?? ""],
  ] as const;
  return <div className="flex flex-col gap-gutter-lg">
    <PageHeader eyebrow="Orçamento · Emendas" title="Beneficiários e Entidades" description="Consulte o cadastro empresarial e os vínculos publicados para um CNPJ nos exercícios do gabinete." />
    {accessLost ? <GlassPanel className="p-gutter-lg"><p role="alert">{context.error ? amendmentErrorMessage(context.error) : "Acesso indisponível. É necessária permissão de leitura de emendas neste gabinete."}</p></GlassPanel> : <>
      <GlassPanel className="p-gutter-md sm:p-gutter-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex items-center gap-3"><Building2 className="h-6 w-6 text-light-primary dark:text-dark-primary"/><div><h2 className="font-headline text-title-lg">Consultar beneficiário</h2><p className={`text-body-sm ${muted}`}>CNPJ exato · cadastro e emendas consultados de forma independente</p></div></div>
          <div className="flex flex-wrap items-end gap-4"><label className="flex min-w-0 flex-1 flex-col gap-2 sm:max-w-sm"><span className="text-label-lg">CNPJ</span><input className={`${control} font-mono`} inputMode="numeric" autoComplete="off" value={cnpj} onChange={event => setCnpj(maskBeneficiaryCnpj(event.target.value))} placeholder="00.000.000/0000-00" aria-invalid={!!error} aria-describedby={error ? "beneficiary-error" : undefined}/></label><button className="prime-gradient text-white inline-flex items-center justify-center gap-2 rounded-md px-5 py-3 text-body-sm disabled:opacity-50" disabled={!context.data || context.isError || loading}><Search className="h-4 w-4"/>{loading ? "Consultando…" : "Consultar"}</button></div>
          <fieldset><legend className="mb-2 text-label-lg">Exercícios</legend><div className="flex flex-wrap gap-2">{availableYears.map(year => <label key={year} className={`${control} cursor-pointer ${selected.includes(year) ? "text-light-primary dark:text-dark-primary ring-1 ring-current" : ""}`}><input className="mr-2 accent-current" type="checkbox" checked={selected.includes(year)} onChange={event => setYears(event.target.checked ? [...selected, year].sort((a, b) => b - a) : selected.filter(value => value !== year))}/>{year}</label>)}</div></fieldset>
          {context.isPending && <p role="status" className={muted}>Carregando exercícios autorizados…</p>}
          {context.isError && <div role="alert"><p>{amendmentErrorMessage(context.error)}</p><button className={`${control} mt-2`} onClick={() => void context.refetch()} type="button">Tentar novamente</button></div>}
          {context.data && !availableYears.length && <p>Nenhum exercício disponível para a identidade do gabinete.</p>}
          {error && <p id="beneficiary-error" role="alert" className="text-light-error dark:text-dark-error">{error}</p>}
          {pending && profile && <p role="status" className={muted}>Seleção pendente. O resultado abaixo permanece no CNPJ e exercícios consultados até você consultar novamente.</p>}
          {context.data && appliedCnpj && !validLink && <p role="alert">O link não contém um CNPJ e exercícios válidos para este gabinete. Revise a seleção e consulte.</p>}
        </form>
      </GlassPanel>
      {loading && <GlassPanel className="min-h-48 p-gutter-lg"><p role="status">Consultando cadastro e vínculos dos exercícios selecionados…</p><div className="mt-5 h-16 rounded-md bg-light-surface-variant dark:bg-dark-surface-variant"/></GlassPanel>}
      {!loading && failedYears.length > 0 && <GlassPanel className="p-gutter-md"><div role="alert"><strong>Consulta indisponível em {failedYears.join(", ")}.</strong>{queries.filter(query => query.isError).map((query, index) => <p key={index} className="mt-2 text-body-sm">{amendmentErrorMessage(query.error)}</p>)}<button className={`${control} mt-3`} onClick={() => queries.filter(query => query.isError).forEach(query => void query.refetch())}>Tentar exercícios indisponíveis novamente</button></div></GlassPanel>}
      {profile && <>
        <GlassPanel className="p-gutter-lg">
          <div className="flex flex-wrap items-start justify-between gap-4"><div><p className={`font-mono text-body-sm ${muted}`}>{maskBeneficiaryCnpj(profile.cnpj)}</p><h2 className="mt-2 font-headline text-headline-md">{company?.legalName || publishedName?.name || "Cadastro empresarial indisponível"}</h2><p className={`mt-1 text-body-sm ${muted}`}>{company?.tradeName}{company?.municipality ? ` · ${company.municipality}${company.state ? `/${company.state}` : ""}` : ""}</p></div><Badge tone="neutral">{company?.registrationStatus || "Situação cadastral não informada"}</Badge></div>
          <p className={`mt-4 text-body-sm ${muted}`}>{company ? <>Cadastro: {safeUrl(company.sourceUrl) ? <a className="underline" href={safeUrl(company.sourceUrl)} target="_blank" rel="noreferrer">{company.sourceName}</a> : company.sourceName} · consultado em {date(company.checkedAt)}{company.stale ? " · retrato anterior; atualização indisponível" : ""}</> : profile.companyMessage || "A fonte empresarial não confirmou o cadastro. Os vínculos abaixo são independentes dela."}</p>
          {!company && publishedName && <p className={`mt-2 text-body-sm ${muted}`}>Nome publicado em {publishedName.source}, para o mesmo CNPJ; cadastro empresarial indisponível.</p>}
          <details className="mt-4"><summary className="cursor-pointer text-body-sm font-semibold">Dados cadastrais</summary><dl className="mt-3 grid gap-3 text-body-sm sm:grid-cols-2">{[["Natureza jurídica", company?.legalNature], ["Atividade principal", company?.primaryActivity], ["Endereço", company?.address], ["Abertura", company?.openedAt]].map(([label, value]) => <div key={label}><dt className={muted}>{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl></details>
        </GlassPanel>
        <GlassPanel className="p-gutter-md"><p className="text-body-sm">Exercícios consultados: <strong>{profile.selectedYears.join(", ")}</strong> · {profile.amendments.length} emendas vinculadas</p>{profile.scopePartial && <p className="mt-2 text-body-sm"><Badge tone="tertiary">Cobertura parcial</Badge> Outros vínculos ou valores podem estar indisponíveis.</p>}{profile.yearSnapshots.map(snapshot => <p key={snapshot.year} className={`mt-2 text-label-sm ${muted}`}>{snapshot.year}: {snapshot.status === "not_collected" ? "Retrato não coletado; ausência de vínculos não confirmada." : `Retrato de ${date(snapshot.generatedAt)}${snapshot.partial ? " · parcial" : ""}`}</p>)}</GlassPanel>
        <GlassPanel className="p-gutter-lg"><details><summary className="cursor-pointer font-headline text-title-lg">Resumo financeiro do CNPJ · {profile.selectedYears.join(", ")}</summary><p className={`my-4 text-body-sm ${muted}`}>Valores de cada etapa nos exercícios consultados. Os filtros de vínculos abaixo não alteram estes indicadores. Repasse publicado não confirma crédito em conta.</p><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{beneficiaryMetrics.map(([key, label]) => { const metric = profile.summary?.[key]; return <div key={key} className="rounded-md atomic-border p-4"><p className={`text-body-sm ${muted}`}>{label}</p><p className="my-2 font-headline text-title-lg tabular-nums">{money(metric?.amount ?? null)}</p><Badge tone={metric?.coverage === "confirmed" ? "secondary" : "neutral"}>{beneficiaryCoverage[metric?.coverage ?? "unavailable"]}</Badge><p className={`mt-2 text-label-sm ${muted}`}>{metric?.note || "Nenhum valor atribuível publicado."}</p></div>; })}</div></details></GlassPanel>
        <GlassPanel className="p-gutter-md"><label className="flex flex-col gap-2"><span className="text-label-lg">Buscar nos vínculos carregados</span><input className={control} placeholder="Emenda, proposta, nome ou objeto" value={filters.search} onChange={event => { setFilters({ ...filters, search: event.target.value }); setPage(1); }}/></label><details className="mt-4"><summary className="cursor-pointer text-body-sm"><SlidersHorizontal className="mr-2 inline h-4 w-4"/>Filtros avançados</summary><div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{dimensions.map(([key, label, read]) => <fieldset key={key} className="min-w-0"><legend className="mb-2 text-label-lg">{label}</legend><div className="max-h-40 overflow-y-auto rounded-md atomic-border p-2">{[...new Set(rows.map(read).filter(Boolean))].sort().map(value => <label key={value} className="flex items-start gap-2 p-1 text-body-sm"><input className="mt-1" type="checkbox" checked={filters[key].includes(value)} onChange={event => { setFilters({ ...filters, [key]: event.target.checked ? [...filters[key], value] : filters[key].filter(item => item !== value) }); setPage(1); }}/><span className="break-words">{value}</span></label>)}</div></fieldset>)}</div></details><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className={`text-body-sm ${muted}`}>{groups.length} emendas · filtros aplicados somente aos vínculos carregados</p><button className={control} onClick={() => { setFilters(emptyFilters()); setPage(1); }}>Limpar filtros</button></div></GlassPanel>
        {!groups.length && <GlassPanel className="p-gutter-lg"><h2 className="font-headline text-title-lg">{rows.length ? "Nenhum vínculo corresponde aos filtros" : "Nenhum vínculo disponível neste retrato"}</h2><p className={`mt-2 text-body-sm ${muted}`}>{rows.length ? "Revise ou limpe os filtros para ver os vínculos carregados." : "Este resultado não confirma a inexistência de beneficiário ou de vínculos em outras fontes."}</p></GlassPanel>}
        {groups.slice((page - 1) * 10, page * 10).map(group => <BeneficiaryCard key={`${group.year}:${group.amendment}`} group={group}/>)}
        {groups.length > 10 && <nav aria-label="Paginação de emendas" className="flex items-center justify-between gap-3"><button className={control} disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button><span className="text-body-sm">Página {page} de {pageCount}</span><button className={control} disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Próxima</button></nav>}
      </>}
      {!profile && !loading && !queries.length && <GlassPanel className="p-gutter-lg"><Building2 className="mb-3 h-8 w-8 text-light-primary dark:text-dark-primary"/><h2 className="font-headline text-title-lg">Encontre os vínculos de um beneficiário</h2><p className={`mt-2 text-body-sm ${muted}`}>Informe o CNPJ e selecione os exercícios para consultar as emendas do gabinete.</p></GlassPanel>}
    </>}
  </div>;
}

function BeneficiaryCard({ group }: { group: ReturnType<typeof groupBeneficiaryAmendments>[number] }) {
  const [page, setPage] = useState(1);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(group.records.length / 12)));
  return <GlassPanel className="overflow-hidden"><details><summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-gutter-md"><span className="font-headline text-title-md">Emenda <span className="font-mono">{group.amendment}</span> <Badge tone="primary">{group.year}</Badge></span><span className={`text-body-sm ${muted}`}>{group.records.length} vínculos · expandir</span></summary><div className="atomic-border border-x-0 border-b-0 p-gutter-md"><Link className="text-body-sm text-light-primary underline dark:text-dark-primary" href={`/detalhe-emenda?codigo=${encodeURIComponent(group.amendment)}&exercicio=${group.year}`}>Abrir dossiê da emenda</Link><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[960px] text-body-sm"><thead><tr className="text-left">{["Fonte", "Vínculo", "Nome publicado", "Proposta", "Situação", "Objeto", "Município", "Data", "Valor publicado"].map(label => <th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody>{group.records.slice((currentPage - 1) * 12, currentPage * 12).map((record, index) => <tr className="border-t border-light-outline-variant dark:border-dark-outline-variant" key={`${record.id}:${index}`}>{[record.source, record.role, record.name, record.proposalNumber, record.status, record.object, record.municipality, record.date].map((value, column) => <td className="p-3" key={column}>{value || "Não informado"}</td>)}<td className="p-3 tabular-nums">{money(record.amount)}{record.amountLabel && <span className={`mt-1 block text-label-sm ${muted}`}>{record.amountLabel}</span>}</td></tr>)}</tbody></table></div>{group.records.length > 12 && <div className="mt-3 flex items-center justify-between gap-2"><button className={control} disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Anteriores</button><span className="text-body-sm">Registros · {currentPage}/{Math.ceil(group.records.length / 12)}</span><button className={control} disabled={currentPage * 12 >= group.records.length} onClick={() => setPage(currentPage + 1)}>Próximos</button></div>}</div></details></GlassPanel>;
}
