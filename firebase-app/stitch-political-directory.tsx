import { Portrait, Tag } from "./stitch-political/layout";
import { stitchColorVariables } from "./stitch-political/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Icon, StitchPageLoading } from "../components/stitch/components";
import { createTestContractSource, createTestStore } from "../app/stitch-test/contract-source";
import { createStitchContractSource, firebaseContractSource } from "../lib/stitch-contract-source";
import {
  confirmedOperation,
  failure,
  offices,
  page,
  validLeader,
  type Leader,
  type ContractSource,
} from "../lib/mandato-workbench";

const store = createTestStore();
const surface =
  "rounded-lg bg-light-surface dark:bg-dark-surface shadow-soft-premium atomic-border";
const muted = "text-light-on-surface-variant dark:text-dark-on-surface-variant";
const location = (leader: Leader) =>
  [leader.municipalityNameDeclared, leader.uf].filter(Boolean).join(" / ") ||
  "Localidade não declarada";
type Directory = { items: Leader[]; nextAfterId: string | null; scanned: number };
type Filters = { office: string; party: string; uf: string; municipality: string; active: boolean };
const defaults: Filters = { office: "", party: "", uf: "", municipality: "", active: true };
const states =
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
export function StitchPoliticalDirectory({
  permissions,
  tenantId,
  actorId,
  onDenied,
  contractSource,
  onOpen,
  onNew,
  onReception,
}: {
  permissions: readonly string[];
  tenantId: string;
  actorId: string;
  onDenied: () => void;
  contractSource?: ContractSource;
  onOpen?: (id: string) => void;
  onNew?: () => void;
  onReception?: () => void;
}) {
  const [scenario, setScenario] = useState<"normal" | "unavailable" | "malformed" | "denied">(
    "normal",
  );
  const source = useMemo(
    () =>
      createStitchContractSource(import.meta.env.MODE.toUpperCase(), {
        test: contractSource
          ? {
              async request(service, input) {
                if (scenario === "denied") throw { code: "permission-denied" };
                if (scenario === "unavailable") throw { code: "unavailable" };
                if (scenario === "malformed") return { version: 999 };
                return contractSource.request(service, input);
              },
            }
          : createTestContractSource(
              {
                permissions: scenario === "denied" ? [] : permissions,
                tenantId,
                actorId,
                scenario: scenario === "denied" ? "normal" : scenario,
              },
              store,
            ),
        live: firebaseContractSource,
      }),
    [permissions, tenantId, actorId, scenario, contractSource],
  );
  const [filters, setFilters] = useState<Filters>(defaults),
    [draft, setDraft] = useState<Filters>(defaults),
    [query, setQuery] = useState(""),
    [view, setView] = useState<"grid" | "list">("grid");
  const [cursor, setCursor] = useState<string | null>(null),
    [previous, setPrevious] = useState<(string | null)[]>([]),
    [revision, setRevision] = useState(0);
  const [data, setData] = useState<Directory | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Leader | null>(null),
    [profile, setProfile] = useState<Leader | null>(null),
    [profileError, setProfileError] = useState(""),
    [profileRevision, setProfileRevision] = useState(0);
  const profileDialog = useRef<HTMLDialogElement>(null),
    createDialog = useRef<HTMLDialogElement>(null),
    generation = useRef(0);
  const [name, setName] = useState(""),
    [office, setOffice] = useState(""),
    [party, setParty] = useState(""),
    [city, setCity] = useState(""),
    [uf, setUf] = useState("");
  const [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [createError, setCreateError] = useState("");
  const pending = useRef<{ operationId: string; fields: Record<string, unknown> } | null>(null);
  const canWrite = permissions.includes("politica.liderancas.write");
  useEffect(() => {
    const current = ++generation.current;
    setLoading(true);
    setData(null);
    setError("");
    source
      .request("political", {
        version: 1,
        action: "listLeaders",
        limit: 20,
        active: filters.active,
        ...(cursor ? { afterId: cursor } : {}),
        ...(filters.office ? { officeDeclared: filters.office } : {}),
        ...(filters.party ? { partyDeclared: filters.party } : {}),
        ...(filters.uf ? { uf: filters.uf } : {}),
        ...(filters.municipality ? { municipalityCodeDeclared: filters.municipality } : {}),
      })
      .then((v) => {
        if (current !== generation.current) return;
        if (
          !page(v, validLeader) ||
          v.filterScope !== "SCAN_WINDOW" ||
          v.total !== null ||
          !Number.isInteger(v.scanned) ||
          Number(v.scanned) < 0 ||
          Number(v.scanned) > 100
        )
          throw new Error("incompatible");
        setData({ items: v.items, nextAfterId: v.nextAfterId, scanned: Number(v.scanned) });
      })
      .catch((e) => {
        if (current !== generation.current) return;
        const f = failure(e);
        setError(
          f.denied
            ? f.message
            : "Não foi possível carregar uma janela válida do diretório. Tente novamente.",
        );
        if (f.denied) onDenied();
      })
      .finally(() => {
        if (current === generation.current) setLoading(false);
      });
    return () => {
      ++generation.current;
    };
  }, [source, filters, cursor, revision, onDenied]);
  useEffect(() => {
    let active = true;
    setProfile(null);
    setProfileError("");
    if (!selected) return;
    profileDialog.current?.showModal();
    source
      .request("political", { version: 1, action: "getLeader", leaderId: selected.id })
      .then((v) => {
        if (!active) return;
        if (!validLeader(v) || v.id !== selected.id || !("version" in v) || v.version !== 1)
          throw new Error("incompatible");
        setProfile(v);
      })
      .catch((e) => {
        if (!active) return;
        const f = failure(e);
        if (f.denied) {
          setSelected(null);
          setData(null);
          onDenied();
        } else setProfileError("Não foi possível abrir este perfil no contexto atual.");
      });
    return () => {
      active = false;
    };
  }, [source, selected, profileRevision, onDenied]);
  const fold = (v: string) =>
    v
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR");
  const items =
    data?.items.filter((l) =>
      fold(
        [
          l.name,
          l.municipalityNameDeclared,
          l.partyDeclared,
          l.officeDeclared ? offices[l.officeDeclared] : "",
        ].join(" "),
      ).includes(fold(query.trim())),
    ) ?? [];
  function apply(next: Filters) {
    setFilters(next);
    setDraft(next);
    setCursor(null);
    setPrevious([]);
    setQuery("");
  }
  function closeProfile() {
    profileDialog.current?.close();
    setSelected(null);
    setProfile(null);
  }
  async function create() {
    if (busy || !canWrite) return;
    setBusy(true);
    setCreateError("");
    if (!pending.current)
      pending.current = {
        operationId: crypto.randomUUID(),
        fields: {
          name: name.trim(),
          active: true,
          officeDeclared: office || null,
          partyDeclared: party.trim() || null,
          municipalityNameDeclared: city.trim() || null,
          uf: uf || null,
        },
      };
    const operation = pending.current;
    try {
      const receipt = await source.request("political", {
        version: 1,
        action: "createLeader",
        ...operation,
      });
      if (
        !confirmedOperation(receipt, "political", operation.operationId) ||
        receipt.status !== "completed"
      )
        throw new Error("unknown");
      pending.current = null;
      setUncertain(false);
      setName("");
      setOffice("");
      setParty("");
      setCity("");
      setUf("");
      setNotice("Liderança cadastrada na simulação. O cadastro não cria conta de acesso.");
      createDialog.current?.close();
      apply({ ...defaults });
      setRevision((v) => v + 1);
    } catch (e) {
      const f = failure(e);
      setCreateError(f.message);
      setUncertain(f.ambiguous);
      if (!f.ambiguous) pending.current = null;
      if (f.denied) {
        setData(null);
        createDialog.current?.close();
        onDenied();
      }
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <StitchPageLoading label="Carregando diretório de lideranças…" />;
  return (
    <div className="sp-suite sp-directory" style={stitchColorVariables}>
      <header className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-1 max-w-prose">
          <h1 className="font-headline text-headline-lg">
            Diretório &amp; Carômetro de Lideranças
          </h1>
          <p className={`text-body-md ${muted}`}>
            Localize lideranças por cargo, partido e município declarados e consulte seus perfis.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={!onReception}
            onClick={onReception}
            title={onReception ? undefined : "Recepção indisponível para este acesso"}
          >
            <Icon name="support_agent" />
            Modo Recepção
          </Button>
          <Button
            disabled={!canWrite}
            onClick={() => (onNew ? onNew() : createDialog.current?.showModal())}
          >
            <Icon name="person_add" />
            Nova Liderança
          </Button>
        </div>
      </header>
      <section
        aria-label="Filtros e visualização"
        className={`${surface} p-gutter-md flex flex-col gap-3`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex-1 min-w-56 text-label-sm">
            Buscar nesta página
            <input
              className="stitch-input"
              type="search"
              maxLength={200}
              placeholder="Nome, município, cargo ou partido…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div
            role="group"
            aria-label="Visualização do diretório"
            className="flex p-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant"
          >
            {(
              [
                ["grid", "Carômetro", "grid_view"],
                ["list", "Lista", "view_list"],
              ] as const
            ).map(([v, label, icon]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-label-sm ${view === v ? "bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary shadow-soft-btn" : ""}`}
                onClick={() => setView(v)}
              >
                <Icon name={icon} />
                {label}
              </button>
            ))}
          </div>
        </div>
        <details className="sp-directory-filters">
          <summary>Filtros do diretório · cargo, partido, UF e município</summary>{" "}
          <form
            className="grid sm:grid-cols-2 xl:grid-cols-6 gap-3 items-end"
            onSubmit={(e) => {
              e.preventDefault();
              apply({ ...draft });
            }}
          >
            <label className="text-label-sm">
              Cargo declarado
              <select
                className="stitch-input"
                value={draft.office}
                onChange={(e) => setDraft((v) => ({ ...v, office: e.target.value }))}
              >
                <option value="">Todos</option>
                {Object.entries(offices).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-label-sm">
              Partido declarado
              <input
                className="stitch-input"
                maxLength={20}
                pattern="[A-Z0-9.\-]{1,20}"
                value={draft.party}
                onChange={(e) => setDraft((v) => ({ ...v, party: e.target.value.toUpperCase() }))}
              />
            </label>
            <label className="text-label-sm">
              UF
              <select
                className="stitch-input"
                value={draft.uf}
                onChange={(e) => setDraft((v) => ({ ...v, uf: e.target.value }))}
              >
                <option value="">Todas</option>
                {states.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="text-label-sm">
              Código IBGE municipal
              <input
                className="stitch-input"
                inputMode="numeric"
                pattern="[0-9]{7}"
                maxLength={7}
                value={draft.municipality}
                onChange={(e) =>
                  setDraft((v) => ({ ...v, municipality: e.target.value.replace(/\D/g, "") }))
                }
              />
            </label>
            <label className="text-label-sm">
              Situação
              <select
                className="stitch-input"
                value={String(draft.active)}
                onChange={(e) => setDraft((v) => ({ ...v, active: e.target.value === "true" }))}
              >
                <option value="true">Ativas</option>
                <option value="false">Inativas</option>
              </select>
            </label>
            <Button type="submit" variant="secondary">
              Aplicar filtros
            </Button>
          </form>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <span className="stitch-badge bg-light-primary-container dark:bg-dark-primary-container">
            {items.length} nesta página
          </span>
          {["Com Emendas", "Com Fotos Junto", "Presentes em Eventos", "Demandas Abertas"].map(
            (v) => (
              <button
                key={v}
                type="button"
                disabled
                className="rounded-full px-3 py-1 text-label-sm bg-light-surface-variant dark:bg-dark-surface-variant"
                title="Filtro de vínculos não disponível na listagem C07"
              >
                {v}
              </button>
            ),
          )}
          <Button variant="quiet" onClick={() => apply({ ...defaults })}>
            Limpar filtros
          </Button>
        </div>
        <p className={`text-body-sm ${muted}`}>
          Busca por texto limitada aos registros desta página. Filtros de cargo, partido, UF,
          município e situação consultam o diretório autorizado.
        </p>
      </section>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <section className={`${surface} p-gutter-md`} role="alert">
          <p>{error}</p>
          <Button variant="secondary" onClick={() => setRevision((v) => v + 1)}>
            Tentar novamente
          </Button>
        </section>
      )}
      {data && (
        <>
          {!items.length && (
            <p role="status" className={`${surface} p-gutter-lg`}>
              Nenhuma correspondência nesta janela.
              {data.nextAfterId
                ? " Há continuação: consulte a próxima página."
                : " O total do diretório não é informado pelo contrato."}
            </p>
          )}
          {view === "grid" ? (
            <section
              aria-label="Carômetro de lideranças"
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md"
            >
              {items.map((leader) => (
                <article key={leader.id} className="sp-console-panel sp-directory-card">
                  <div className="sp-person">
                    <button
                      type="button"
                      aria-label={`Abrir perfil de ${leader.name}`}
                      onClick={() => (onOpen ? onOpen(leader.id) : setSelected(leader))}
                    >
                      <Portrait name={leader.name} />
                    </button>
                    <div>
                      <h2>{leader.name}</h2>
                      <p>
                        {leader.officeDeclared
                          ? offices[leader.officeDeclared]
                          : "Cargo não declarado"}
                        {leader.partyDeclared ? ` · ${leader.partyDeclared}` : ""}
                      </p>
                      <p>{location(leader)}</p>
                      <Tag>{leader.active ? "Relação ativa" : "Inativa"}</Tag>
                    </div>
                  </div>
                  <dl
                    className="sp-directory-counts"
                    aria-label="Contagens não disponíveis nesta projeção"
                  >
                    {["Emendas", "Fotos", "Eventos"].map((label) => (
                      <div key={label}>
                        <dd title="Contagem não informada">—</dd>
                        <dt>{label}</dt>
                      </div>
                    ))}
                  </dl>
                  <div className="sp-directory-card-footer">
                    <small>Declaração do gabinete</small>
                    <Button onClick={() => (onOpen ? onOpen(leader.id) : setSelected(leader))}>
                      Abrir Perfil
                    </Button>
                  </div>
                </article>
              ))}
            </section>
          ) : (
            <section className={`${surface} overflow-hidden`}>
              <div
                className="overflow-x-auto"
                role="region"
                aria-label="Lista operacional"
                tabIndex={0}
              >
                <table className="w-full text-left text-body-sm">
                  <thead className="bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 text-label-sm uppercase">
                    <tr>
                      {["Liderança", "Cargo / Município", "Origem", "Vínculos", "Ação"].map((h) => (
                        <th className="p-gutter-md" scope="col" key={h}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((l) => (
                      <tr
                        key={l.id}
                        className="border-t border-light-outline-variant dark:border-dark-outline-variant"
                      >
                        <td className="p-gutter-md font-semibold">{l.name}</td>
                        <td className="p-gutter-md">
                          {l.officeDeclared ? offices[l.officeDeclared] : "Não declarado"} ·{" "}
                          {location(l)}
                        </td>
                        <td className="p-gutter-md">Declaração do gabinete</td>
                        <td className="p-gutter-md">Não informados nesta projeção</td>
                        <td className="p-gutter-md">
                          <Button
                            variant="secondary"
                            onClick={() => (onOpen ? onOpen(l.id) : setSelected(l))}
                          >
                            Abrir Perfil
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <nav
            aria-label="Paginação de lideranças"
            className="flex flex-wrap justify-between gap-3 items-center text-body-sm"
          >
            <span>
              Página {previous.length + 1} · {data.scanned} origens examinadas nesta janela · total
              indisponível
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                disabled={!previous.length}
                onClick={() => {
                  setCursor(previous.at(-1) ?? null);
                  setPrevious((p) => p.slice(0, -1));
                }}
              >
                Anterior
              </Button>
              <Button
                variant="secondary"
                disabled={!data.nextAfterId}
                onClick={() => {
                  setPrevious((p) => [...p, cursor]);
                  setCursor(data.nextAfterId);
                }}
              >
                Próxima
              </Button>
            </div>
          </nav>
        </>
      )}
      <footer className={`${surface} p-gutter-md text-body-sm ${muted}`}>
        Prévia TEST · dados sintéticos. Cargo, filiação e município são declarações do gabinete.
        Nenhuma fonte eleitoral ou financeira foi consultada nesta prévia.
      </footer>
      <details className="text-body-sm atomic-border rounded p-3">
        <summary className="cursor-pointer">Cenários da prévia</summary>
        <label className="block mt-3">
          Resposta simulada
          <select
            className="stitch-input"
            value={scenario}
            onChange={(e) => {
              setCursor(null);
              setPrevious([]);
              setScenario(e.target.value as typeof scenario);
            }}
          >
            <option value="normal">Dados disponíveis</option>
            <option value="unavailable">Serviço indisponível</option>
            <option value="malformed">Resposta incompatível</option>
            <option value="denied">Acesso negado</option>
          </select>
        </label>
      </details>
      <dialog
        ref={profileDialog}
        className="stitch-dialog rounded-lg bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shadow-soft-premium p-gutter-lg w-[min(620px,calc(100vw-32px))] max-h-[90dvh] overflow-auto"
        aria-labelledby="leader-profile-title"
        onCancel={(e) => {
          e.preventDefault();
          closeProfile();
        }}
        onClose={() => setSelected(null)}
      >
        <div className="flex justify-between gap-3">
          <h2 id="leader-profile-title" className="font-headline text-headline-md">
            {selected?.name ?? "Perfil da liderança"}
          </h2>
          <button
            type="button"
            aria-label="Fechar perfil"
            className="stitch-icon-button"
            onClick={closeProfile}
          >
            <Icon name="close" />
          </button>
        </div>
        {!profile && !profileError ? (
          <StitchPageLoading size="compact" label="Carregando perfil declarado…" />
        ) : profileError ? (
          <div role="alert" className="my-4">
            <p>{profileError}</p>
            <Button variant="secondary" onClick={() => setProfileRevision((v) => v + 1)}>
              Tentar perfil novamente
            </Button>
          </div>
        ) : (
          profile && (
            <>
              <p className={`text-body-sm my-4 ${muted}`}>
                Perfil declarado · revisão {profile.revision} ·{" "}
                {profile.active ? "Ativa" : "Inativa"}
              </p>
              <dl className="grid sm:grid-cols-2 gap-4 text-body-sm">
                {[
                  [
                    "Cargo declarado",
                    profile.officeDeclared ? offices[profile.officeDeclared] : "Não declarado",
                  ],
                  ["Partido declarado", profile.partyDeclared ?? "Não declarado"],
                  ["Município / UF", location(profile)],
                  ["Código IBGE", profile.municipalityCodeDeclared ?? "Não declarado"],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 p-3"
                  >
                    <dt className="text-label-sm uppercase">{label}</dt>
                    <dd className="mt-1">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className={`text-body-sm mt-4 ${muted}`}>
                Esta leitura não inclui contatos privados, notas, histórico de visitas ou dados
                financeiros. O dossiê completo terá sua etapa própria.
              </p>
            </>
          )
        )}
        <div className="flex justify-end mt-5">
          <Button variant="secondary" onClick={closeProfile}>
            Fechar
          </Button>
        </div>
      </dialog>
      <dialog
        ref={createDialog}
        className="stitch-dialog rounded-lg bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shadow-soft-premium p-gutter-lg w-[min(620px,calc(100vw-32px))] max-h-[90dvh] overflow-auto"
        aria-labelledby="new-leader-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2 id="new-leader-title" className="font-headline text-headline-md">
          Nova Liderança · cadastro básico
        </h2>
        <p className={`text-body-sm mt-2 ${muted}`}>
          Declaração sintética do gabinete, independente de conta de acesso.
        </p>
        <form
          className="grid sm:grid-cols-2 gap-3 mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <label className="text-label-lg sm:col-span-2">
            Nome
            <input
              className="stitch-input"
              required
              maxLength={200}
              disabled={busy || uncertain}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="text-label-lg">
            Cargo declarado
            <select
              className="stitch-input"
              disabled={busy || uncertain}
              value={office}
              onChange={(e) => setOffice(e.target.value)}
            >
              <option value="">Não declarado</option>
              {Object.entries(offices).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-label-lg">
            Partido declarado
            <input
              className="stitch-input"
              maxLength={20}
              pattern="[A-Z0-9.\-]{1,20}"
              disabled={busy || uncertain}
              value={party}
              onChange={(e) => setParty(e.target.value.toUpperCase())}
            />
          </label>
          <label className="text-label-lg">
            Município declarado
            <input
              className="stitch-input"
              maxLength={120}
              disabled={busy || uncertain}
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </label>
          <label className="text-label-lg">
            UF
            <select
              className="stitch-input"
              disabled={busy || uncertain}
              value={uf}
              onChange={(e) => setUf(e.target.value)}
            >
              <option value="">Não declarada</option>
              {states.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {createError && (
            <p role="alert" className="sm:col-span-2">
              {createError}
            </p>
          )}
          {uncertain && (
            <p role="status" className="sm:col-span-2 text-body-sm">
              Operação {pending.current?.operationId}. Os dados estão preservados para repetir a
              mesma operação sem duplicar cadastro.
            </p>
          )}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => createDialog.current?.close()}
            >
              Voltar
            </Button>
            <Button type="submit" disabled={busy || !name.trim() || !canWrite}>
              {busy
                ? "Confirmando…"
                : uncertain
                  ? "Repetir mesma operação"
                  : "Cadastrar na simulação"}
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
