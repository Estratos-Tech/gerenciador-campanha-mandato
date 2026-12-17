"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ChevronRight, LayoutGrid, List, MapPin } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { LeaderCreationReceipt } from "@/components/screens/LeaderRegistrationView";
import { leadershipWrite } from "@/lib/backend/leader-registration";
import { AvatarInitials, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import {
  directoryError, getLeader, listLeaders, offices, stateCodes,
  type DirectoryFilters, type DirectoryPage, type DirectoryPosition, type Leader,
} from "@/lib/backend/political-directory";

const initialFilters: DirectoryFilters = {
  active: true, officeDeclared: "", partyDeclared: "", uf: "", municipalityCodeDeclared: "",
};
const initialPosition: DirectoryPosition = {
  draft: initialFilters, filters: initialFilters, cursors: [null], query: "", view: "grid",
};
const subdued = "text-light-on-surface-variant dark:text-dark-on-surface-variant";
const control = "w-full min-w-0 rounded px-3 py-2 atomic-border text-body-sm bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface dark:text-dark-on-surface focus-visible:outline-2 focus-visible:outline-offset-2";
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded px-3 py-2 text-label-sm atomic-border focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";
const primaryButton = `${button} prime-gradient text-light-on-primary dark:text-dark-on-primary`;
const selected = "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container";
const stateOptions = Object.keys(stateCodes).sort() as Array<keyof typeof stateCodes>;

const officeLabel = (leader: Leader) => leader.officeDeclared ? offices[leader.officeDeclared] : "Cargo não declarado";
const officeAndParty = (leader: Leader) => `${officeLabel(leader)} · ${leader.partyDeclared || "Sem partido declarado"}`;
const statusLabel = (leader: Leader) => leader.active ? "Ativa" : "Inativa";
const location = (leader: Leader) =>
  [leader.municipalityNameDeclared, leader.uf].filter(Boolean).join(" / ") || "Localidade não declarada";
const searchable = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
const profileHref = (id: string) => `/liderancas/${encodeURIComponent(id)}`;

type Result<T> = { data: T } | { failure: ReturnType<typeof directoryError> };

function useDirectoryRead<T>(load: () => Promise<T>, profile = false) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ load: () => Promise<T>; attempt: number; value: Result<T> }>();
  useEffect(() => {
    let current = true;
    queueMicrotask(async () => {
      if (!current) return;
      try {
        const data = await load();
        if (current) setResult({ load, attempt, value: { data } });
      } catch (error) {
        if (current) setResult({ load, attempt, value: { failure: directoryError(error, profile) } });
      }
    });
    return () => { current = false; };
  }, [load, profile, attempt]);
  return {
    result: result?.load === load && result.attempt === attempt ? result.value : undefined,
    retry: () => setAttempt(value => value + 1),
  };
}

function FailureNotice({ failure, retry, restart }: {
  failure: ReturnType<typeof directoryError>;
  retry: () => void;
  restart?: () => void;
}) {
  return <GlassPanel className="p-gutter-md">
    <p role="alert">{failure.message}</p>
    {failure.restart && restart
      ? <button className={`${button} mt-3`} onClick={restart}>Voltar à primeira página</button>
      : failure.retry && <button className={`${button} mt-3`} onClick={retry}>Tentar novamente</button>}
  </GlassPanel>;
}

export function DiretorioLiderancasView() {
  const { leaderDirectoryReturn, hasDestination, hasPermission } = useMandato();
  const [restore] = useState(() => leaderDirectoryReturn.current);
  const [position, setPosition] = useState(() => restore?.position ?? initialPosition);
  const [filterError, setFilterError] = useState("");
  const resultRegion = useRef<HTMLDivElement>(null);
  const tableRegion = useRef<HTMLDivElement>(null);
  const { draft, filters, cursors, query, view } = position;
  const cursor = cursors.at(-1) ?? null;
  const load = useCallback(() => listLeaders(filters, cursor), [filters, cursor]);
  const { result, retry } = useDirectoryRead<DirectoryPage>(load);
  const data = result && "data" in result ? result.data : null;
  const term = searchable(query.trim());
  const visible = data?.items.filter(leader => !term ||
    [leader.name, location(leader), officeLabel(leader), leader.partyDeclared ?? ""].some(field =>
      searchable(field).includes(term))) ?? [];
  const nextAfterId = data?.nextAfterId;
  const showReception = hasDestination("political.reception") && hasPermission("politica.recepcao.read");
  const showRegistration = hasPermission(leadershipWrite);

  useEffect(() => {
    if (!restore || !result || leaderDirectoryReturn.current !== restore) return;
    const frame = requestAnimationFrame(() => {
      leaderDirectoryReturn.current = null;
      const link = resultRegion.current?.querySelector<HTMLAnchorElement>(`[data-leader-id="${restore.leaderId}"]`);
      (link ?? resultRegion.current)?.focus({ preventScroll: true });
      if (tableRegion.current) tableRegion.current.scrollLeft = restore.tableScrollLeft;
      window.scrollTo({ top: restore.scrollY, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [result, restore, leaderDirectoryReturn]);

  function updateDraft<K extends keyof DirectoryFilters>(field: K, value: DirectoryFilters[K]) {
    setFilterError("");
    setPosition(previous => ({ ...previous, draft: { ...previous.draft, [field]: value } }));
  }

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    const partyDeclared = draft.partyDeclared.trim().toUpperCase();
    const municipalityCodeDeclared = draft.municipalityCodeDeclared.trim();
    if (partyDeclared && !/^[A-Z0-9.-]{1,20}$/.test(partyDeclared)) {
      setFilterError("Informe uma sigla de partido com até 20 letras, números, pontos ou hifens.");
      return;
    }
    if (municipalityCodeDeclared && (!/^\d{7}$/.test(municipalityCodeDeclared) ||
        draft.uf && !municipalityCodeDeclared.startsWith(stateCodes[draft.uf]))) {
      setFilterError("Informe um código IBGE com 7 dígitos correspondente à UF selecionada.");
      return;
    }
    const applied = { ...draft, partyDeclared, municipalityCodeDeclared };
    setPosition(previous => ({ ...previous, draft: applied, filters: applied, cursors: [null] }));
    setFilterError("");
  }

  function clearFilters() {
    setFilterError("");
    setPosition(previous => ({ ...initialPosition, view: previous.view }));
  }

  function nextPage() {
    if (nextAfterId) setPosition(previous => ({ ...previous, cursors: [...previous.cursors, nextAfterId] }));
  }

  function profileLink(leader: Leader) {
    return <Link href={profileHref(leader.id)} data-leader-id={leader.id} prefetch={false} scroll={false}
      aria-label={`Abrir perfil de ${leader.name} — ${location(leader)}`}
      onNavigate={() => {
        leaderDirectoryReturn.current = {
          position, scrollY: window.scrollY, tableScrollLeft: tableRegion.current?.scrollLeft ?? 0, leaderId: leader.id,
        };
      }} className={`${primaryButton} shrink-0`}>Abrir perfil</Link>;
  }

  return <div className="flex min-w-0 flex-col gap-gutter-lg">
    <PageHeader title="Diretório de Lideranças" description="Consulte as lideranças registradas no seu gabinete."
      actions={(showReception || showRegistration) && <>
        {showReception && <button type="button" className={button} disabled>Modo recepção · Em integração</button>}
        {showRegistration && <Link href="/cadastro-lideranca" className={primaryButton}>Nova liderança</Link>}
      </>} />
    <GlassPanel className="p-gutter-md">
      <form onSubmit={applyFilters} className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid min-w-0 flex-1 basis-56 gap-1">
            <label className="text-label-sm" htmlFor="directory-page-search">Buscar nesta página</label>
            <input id="directory-page-search" className={control} type="search" value={query} maxLength={100}
              placeholder="Nome, município, cargo ou partido" aria-describedby="directory-search-scope"
              onChange={event => setPosition(previous => ({ ...previous, query: event.target.value }))} />
          </div>
          <div role="group" aria-label="Visualização" className="flex flex-wrap gap-2">
            <button type="button" className={`${button} ${view === "grid" ? selected : ""}`} aria-pressed={view === "grid"}
              onClick={() => setPosition(previous => ({ ...previous, view: "grid" }))}><LayoutGrid size={16} aria-hidden="true" /> Cartões</button>
            <button type="button" className={`${button} ${view === "list" ? selected : ""}`} aria-pressed={view === "list"}
              onClick={() => setPosition(previous => ({ ...previous, view: "list" }))}><List size={16} aria-hidden="true" /> Lista</button>
          </div>
        </div>
        <p id="directory-search-scope" className={`border-b border-light-outline-variant pb-3 text-body-sm dark:border-dark-outline-variant ${subdued}`}>
          A busca por texto se aplica aos resultados da página atual.
        </p>
        <div className="grid grid-cols-2 items-end gap-3 xl:grid-cols-5">
          <label className="grid gap-1 text-label-sm">Cargo
            <select className={control} value={draft.officeDeclared}
              onChange={event => updateDraft("officeDeclared", event.target.value as DirectoryFilters["officeDeclared"])}>
              <option value="">Qualquer cargo</option>
              {Object.entries(offices).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-label-sm">Partido
            <input className={control} value={draft.partyDeclared} maxLength={20} placeholder="Sigla"
              onChange={event => updateDraft("partyDeclared", event.target.value)} />
          </label>
          <label className="grid gap-1 text-label-sm">UF
            <select className={control} aria-label="UF" value={draft.uf}
              onChange={event => updateDraft("uf", event.target.value as DirectoryFilters["uf"])}>
              <option value="">Todas</option>
              {stateOptions.map(uf => <option value={uf} key={uf}>{uf}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-label-sm">Situação
            <select className={control} value={draft.active ? "active" : "inactive"}
              onChange={event => updateDraft("active", event.target.value === "active")}>
              <option value="active">Ativas</option><option value="inactive">Inativas</option>
            </select>
          </label>
          <label className="col-span-2 grid gap-1 text-label-sm xl:col-span-1">Município (código IBGE)
            <input className={control} value={draft.municipalityCodeDeclared} inputMode="numeric" maxLength={7}
              onChange={event => updateDraft("municipalityCodeDeclared", event.target.value)} />
          </label>
        </div>
        {filterError && <p role="alert">{filterError}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={primaryButton}>Aplicar filtros</button>
          <button type="button" className={button} onClick={clearFilters}>Limpar filtros</button>
        </div>
      </form>
    </GlassPanel>

    <div ref={resultRegion} tabIndex={-1} aria-label="Resultados do diretório" aria-busy={!result} className="flex flex-col gap-3">
      {!result && <p role="status" className={subdued}>Carregando lideranças…</p>}
      {result && "failure" in result && <FailureNotice failure={result.failure} retry={retry}
        restart={() => { setPosition(previous => ({ ...previous, cursors: [null] })); retry(); }} />}
      {data && <>
        {!visible.length && <GlassPanel className="flex flex-col items-center gap-3 p-gutter-md text-center">
          <h2 className="font-headline text-title-md">
            {nextAfterId ? "Nenhuma correspondência nesta janela de consulta." : "Nenhuma liderança encontrada nesta página."}
          </h2>
          <p className={`text-body-sm ${subdued}`}>
            {nextAfterId ? "Ainda há registros para consultar na próxima página." : "Ajuste os filtros ou o texto da busca."}
          </p>
          {nextAfterId && <button className={primaryButton} type="button" onClick={nextPage}>Próxima página</button>}
        </GlassPanel>}
        {visible.length > 0 && view === "grid" && <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map(leader => <li key={leader.id} className="min-w-0">
            <GlassPanel className="flex h-full flex-col justify-between gap-4 p-4">
              <div className="flex min-w-0 items-start gap-3">
                <AvatarInitials name={leader.name} size="lg" />
                <div className="min-w-0">
                  <h2 className="break-words font-headline text-title-md">{leader.name}</h2>
                  <p className={`break-words text-body-sm ${subdued}`}>{officeAndParty(leader)}</p>
                  <p className={`flex items-start gap-1.5 break-words text-body-sm ${subdued}`}>
                    <MapPin size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{location(leader)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-light-outline-variant pt-3 dark:border-dark-outline-variant">
                <p className={`text-body-sm ${subdued}`}><strong>{statusLabel(leader)}</strong> · Declaração de gabinete</p>
                {profileLink(leader)}
              </div>
            </GlassPanel>
          </li>)}
        </ul>}
        {visible.length > 0 && view === "list" && <GlassPanel className="overflow-hidden">
          <p className={`px-4 py-2 text-body-sm md:hidden ${subdued}`}>Deslize a tabela para ver todas as colunas.</p>
          <div ref={tableRegion} className="overflow-x-auto" tabIndex={0} role="region" aria-label="Área da lista de lideranças">
            <table aria-label="Lideranças nesta página" className="w-full min-w-[38rem] text-left text-body-sm">
              <thead className={`bg-light-surface-variant dark:bg-dark-surface-variant ${subdued}`}>
                <tr>
                  {["Liderança", "Cargo e partido", "Município / UF", "Situação", "Ação"].map(column =>
                    <th key={column} scope="col" className="px-4 py-3 last:text-right">{column}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {visible.map(leader => <tr key={leader.id}>
                  <th scope="row" className="max-w-56 break-words px-4 py-3 font-semibold">{leader.name}</th>
                  <td className={`max-w-48 break-words px-4 py-3 ${subdued}`}>{officeAndParty(leader)}</td>
                  <td className={`max-w-48 break-words px-4 py-3 ${subdued}`}>{location(leader)}</td>
                  <td className="px-4 py-3">{statusLabel(leader)}</td>
                  <td className="px-4 py-3 text-right">{profileLink(leader)}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </GlassPanel>}
        <GlassPanel>
          <nav aria-label="Páginas do diretório" className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <p role="status" className={`flex flex-wrap gap-x-2 text-body-sm ${subdued}`}>
              <span>Página {cursors.length}</span>
              <span>· {visible.length} {visible.length === 1 ? "liderança exibida" : "lideranças exibidas"}</span>
              <span>· {data.scanned} {data.scanned === 1 ? "registro examinado" : "registros examinados"} nesta janela</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button className={button} disabled={cursors.length <= 1} type="button"
                onClick={() => setPosition(previous => ({ ...previous, cursors: previous.cursors.slice(0, -1) }))}>Página anterior</button>
              {nextAfterId && visible.length > 0 && <button className={primaryButton} type="button" onClick={nextPage}>
                Próxima página <ChevronRight size={16} aria-hidden="true" />
              </button>}
            </div>
          </nav>
        </GlassPanel>
      </>}
    </div>
  </div>;
}

export function PerfilLiderancaView({ leaderId }: { leaderId: string }) {
  const router = useRouter();
  const { leaderDirectoryReturn, leaderRegistration, hasPermission } = useMandato();
  const receipt = leaderRegistration.current.receipt;
  const load = useCallback(() => getLeader(leaderId), [leaderId]);
  const { result, retry } = useDirectoryRead(load, true);
  const leader = result && "data" in result ? result.data : null;
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [leaderId]);

  return <div className="flex flex-col items-start gap-gutter-lg">
    <button type="button" className={button} onClick={() => {
      if (leaderDirectoryReturn.current?.leaderId === leaderId) router.back();
      else router.push("/diretorio-liderancas");
    }}><ArrowLeft size={16} aria-hidden="true" /> Voltar ao diretório</button>
    <PageHeader title={leader?.name ?? "Perfil da liderança"} />
    {receipt?.resourceId === leaderId && hasPermission(leadershipWrite) && <LeaderCreationReceipt receipt={receipt} />}
    {!result && <p role="status" className={subdued}>Carregando perfil…</p>}
    {result && "failure" in result && <FailureNotice failure={result.failure} retry={retry} />}
    {leader && <GlassPanel className="w-full p-gutter-md">
      <div className="mb-4 flex items-center gap-3">
        <AvatarInitials name={leader.name} size="lg" />
        <p className={subdued}>{officeLabel(leader)}</p>
      </div>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div><dt className={subdued}>Localidade declarada</dt><dd>{location(leader)}</dd></div>
        <div><dt className={subdued}>Partido declarado</dt><dd>{leader.partyDeclared || "Não informado"}</dd></div>
        <div><dt className={subdued}>Situação</dt><dd>{leader.active ? "Ativa" : "Inativa"}</dd></div>
      </dl>
    </GlassPanel>}
  </div>;
}
