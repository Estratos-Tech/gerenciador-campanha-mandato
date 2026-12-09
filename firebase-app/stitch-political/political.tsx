import { Search, Camera, MessageSquare, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import { Portrait, Tag, Unavailable } from "./layout";
import { EventPicker } from "./event-picker";
import { useState, useEffect } from "react";
import { Button } from "./ui";
import { Input } from "./ui";
import {
  Hero,
  Empty,
  Pager,
  useCursor,
  useResource,
  ResourceState,
  WorkModal,
  useOperation,
  OperationState,
} from "./ui";
import { SemanticText } from "./ui";
import {
  offices,
  validLeader,
  validReception,
  page,
  object,
  text,
  integer,
  hasGrant,
  displayDate,
  type Leader,
  type Reception,
  type ContractSource,
  type WorkbenchScope,
  type Wire,
} from "../../lib/mandato-workbench";
export function LeadersPage({ source, scope }: { source: ContractSource; scope: WorkbenchScope }) {
  const cursor = useCursor(),
    [form, setForm] = useState({ uf: "", partyDeclared: "", officeDeclared: "", active: "true" }),
    [filters, setFilters] = useState<Wire>({ active: true }),
    [refresh, setRefresh] = useState(0),
    [selected, setSelected] = useState<{ id: string; origin: HTMLElement } | null>(null);
  const resource = useResource(
    () =>
      source.request("political", {
        version: 1,
        action: "listLeaders",
        limit: 20,
        ...filters,
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Leader[]; nextAfterId: string | null; scanned: number } =>
      page(v, validLeader) &&
      object(v) &&
      v.total === null &&
      v.filterScope === "SCAN_WINDOW" &&
      integer(v.scanned) &&
      v.scanned <= 100,
    [source, JSON.stringify(filters), cursor.afterId, refresh],
  );
  return (
    <>
      <Hero eyebrow="Relacionamento · Diretório" title="Pessoas antes dos números.">
        Um diretório do gabinete, com cargos e vínculos declarados. Informações oficiais permanecem
        identificadas por suas próprias fontes.
      </Hero>
      <form
        className="sp-work-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters({
            ...Object.fromEntries(Object.entries(form).filter(([k, v]) => v && k !== "active")),
            active: form.active === "true",
          });
          cursor.reset();
        }}
      >
        <label className="sp-console-field">
          Cargo declarado
          <select
            value={form.officeDeclared}
            onChange={(e) => setForm({ ...form, officeDeclared: e.target.value })}
          >
            <option value="">Todos</option>
            {Object.entries(offices).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="sp-console-field">
          UF
          <Input
            maxLength={2}
            pattern="[A-Z]{2}|"
            value={form.uf}
            onChange={(e) => setForm({ ...form, uf: e.target.value.toUpperCase() })}
          />
        </label>
        <label className="sp-console-field">
          Partido declarado
          <Input
            maxLength={20}
            value={form.partyDeclared}
            onChange={(e) => setForm({ ...form, partyDeclared: e.target.value.toUpperCase() })}
          />
        </label>
        <label className="sp-console-field">
          Atividade
          <select
            value={form.active}
            onChange={(e) => setForm({ ...form, active: e.target.value })}
          >
            <option value="true">Ativas</option>
            <option value="false">Inativas</option>
          </select>
        </label>
        <Button className="sp-console-primary" type="submit">
          Filtrar lideranças
        </Button>
      </form>
      <ResourceState {...resource} />
      {resource.data && (
        <>
          <p className="sp-field-hint">
            {resource.data.scanned} origens inspecionadas nesta janela. Filtros locais da janela;
            total exaustivo indisponível. Uma janela vazia pode ter continuação.
          </p>
          <div className="sp-work-grid">
            {resource.data.items.map((l) => (
              <article key={l.id} className="sp-console-panel sp-work-card">
                <span className="sp-work-avatar" aria-hidden="true">
                  {l.name
                    .split(" ")
                    .slice(0, 2)
                    .map((s) => s[0])
                    .join("")}
                </span>
                <h2>{l.name}</h2>
                <p>
                  {l.officeDeclared ? offices[l.officeDeclared] : "Cargo não informado"} ·{" "}
                  {l.partyDeclared ?? "Partido não informado"}
                </p>
                <p>
                  {l.municipalityNameDeclared ?? "Município não informado"} /{" "}
                  {l.uf ?? "UF não informada"}
                </p>
                <SemanticText tone="neutral">
                  Declaração do gabinete · sem confirmação de mandato
                </SemanticText>
                <Button
                  className="sp-console-secondary"
                  onClick={(e) => setSelected({ id: l.id, origin: e.currentTarget })}
                >
                  Abrir perfil
                </Button>
              </article>
            ))}
          </div>
          {!resource.data.items.length && (
            <Empty title="Nenhuma correspondência nesta janela">
              Confira os filtros e a continuação disponível.
            </Empty>
          )}
          <Pager
            {...cursor}
            next={resource.data.nextAfterId}
            onNext={() => cursor.next(resource.data!.nextAfterId!)}
            onBack={cursor.previous}
            label="lideranças"
          />
        </>
      )}
      {selected && !resource.denied && (
        <WorkModal
          title="Perfil da liderança"
          description="Cadastro declarado pelo gabinete. Notas, visitas e demandas não confirmam presença, entrega ou vínculo oficial."
          origin={selected.origin}
          onClose={() => {
            setSelected(null);
            setRefresh((n) => n + 1);
          }}
        >
          <LeaderProfile id={selected.id} source={source} scope={scope} />
        </WorkModal>
      )}
    </>
  );
}
export function LeaderProfile({
  id,
  source,
  scope,
}: {
  id: string;
  source: ContractSource;
  scope: WorkbenchScope;
}) {
  const resource = useResource(
    () => source.request("political", { version: 1, action: "getLeader", leaderId: id }),
    (v): v is Leader => validLeader(v) && v.id === id,
    [id, source],
  );
  return (
    <>
      <ResourceState {...resource} />
      {resource.data && (
        <>
          <LeaderBody
            key={resource.data.revision}
            leader={resource.data}
            source={source}
            scope={scope}
          />
        </>
      )}
    </>
  );
}
function LeaderBody({
  leader,
  source,
  scope,
}: {
  leader: Leader;
  source: ContractSource;
  scope: WorkbenchScope;
}) {
  const [savedProfile, setSavedProfile] = useState(leader);
  const noteCursor = useCursor();
  const [phone, setPhone] = useState(""),
    [email, setEmail] = useState(""),
    [editContacts, setEditContacts] = useState(false);
  const canWrite = hasGrant(scope, "politica.liderancas.write"),
    [revision, setRevision] = useState(leader.revision),
    [name, setName] = useState(leader.name),
    [active, setActive] = useState(leader.active),
    [office, setOffice] = useState(leader.officeDeclared ?? ""),
    [party, setParty] = useState(leader.partyDeclared ?? ""),
    [uf, setUf] = useState(leader.uf ?? ""),
    [municipality, setMunicipality] = useState(leader.municipalityNameDeclared ?? ""),
    [code, setCode] = useState(leader.municipalityCodeDeclared ?? ""),
    [note, setNote] = useState(""),
    [tab, setTab] = useState("notes"),
    [contacts, setContacts] = useState<Wire | null>(null),
    [contactError, setContactError] = useState("");
  const operation = useOperation(source, "political", (r) => {
    if (r.resourceId !== leader.id || !integer(r.revision)) throw Error();
    setRevision(r.revision);
    if (tab === "profile") {
      setSavedProfile({
        ...leader,
        name: name.trim(),
        active,
        officeDeclared: (office as Leader["officeDeclared"]) || null,
        partyDeclared: party || null,
        uf: uf || null,
        municipalityNameDeclared: municipality || null,
        municipalityCodeDeclared: code || null,
        revision: r.revision,
      });
      setContacts(null);
    }
    setNote("");
    noteCursor.reset();
  });
  const notes = useResource(
    () =>
      source.request("political", {
        version: 1,
        action: "listLeaderNotes",
        leaderId: leader.id,
        limit: 20,
        ...(noteCursor.afterId ? { afterId: noteCursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Wire[]; nextAfterId: string | null } =>
      page(
        v,
        (r): r is Wire => object(r) && text(r.id, 200) && text(r.body, 5000) && integer(r.revision),
      ),
    [source, leader.id, revision, noteCursor.afterId],
  );
  async function readContacts() {
    try {
      const v = await source.request("political", {
        version: 1,
        action: "getLeaderContacts",
        leaderId: leader.id,
      });
      if (
        !object(v) ||
        v.version !== 1 ||
        v.leaderId !== leader.id ||
        v.verification !== "DECLARED"
      )
        throw Error();
      setContacts(v);
      setPhone(typeof v.phone === "string" ? v.phone : "");
      setEmail(typeof v.email === "string" ? v.email : "");
    } catch {
      setContactError("Contatos indisponíveis neste contexto.");
    }
  }
  if (operation.denied || notes.denied)
    return <Empty title="Acesso revogado">Os dados privados foram removidos.</Empty>;
  return (
    <>
      <section className="sp-console-panel sp-profile-header">
        <div className="sp-profile-identity">
          <Portrait name={savedProfile.name} />
          <div>
            <h1>{savedProfile.name}</h1>
            <p>
              {savedProfile.officeDeclared
                ? offices[savedProfile.officeDeclared]
                : "Cargo não declarado"}{" "}
              · {savedProfile.municipalityNameDeclared ?? "Município não declarado"} /{" "}
              {savedProfile.uf ?? "UF não declarada"}
            </p>
            <Tag>{savedProfile.active ? "Relação ativa" : "Inativa"} · Declaração do gabinete</Tag>
          </div>
          {hasGrant(scope, "politica.recepcao.read") && (
            <Link className="stitch-button" to="/political/recepcao">
              Registrar Atendimento
            </Link>
          )}
        </div>
        <dl className="sp-profile-counters" aria-label="Contagens globais não disponíveis">
          {["Emendas ligadas", "Fotos junto", "Eventos juntos", "Demandas"].map((label) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>Não consolidado</dd>
            </div>
          ))}
        </dl>
        <div className="sp-profile-tabs" role="group" aria-label="Seções do perfil">
          {[
            ["notes", "Feed / Linha do Tempo", "Anotações"],
            ["relations", "Vínculos", "Vínculos"],
            ["visit", "Visitas", "Visitas"],
            ["demand", "Demandas", "Demandas"],
            ["profile", "Dados & Contatos", "Perfil"],
          ].map(([v, label, aria]) => (
            <Button
              key={v}
              aria-label={aria}
              disabled={operation.locked}
              aria-pressed={tab === v}
              onClick={() => setTab(v)}
            >
              {label}
            </Button>
          ))}
          <Button disabled title="Fotos de liderança ainda não disponíveis">
            Fotos Junto
          </Button>
        </div>
      </section>
      {tab === "profile" && (
        <>
          <form
            className="sp-console-panel sp-work-form"
            onSubmit={(e) => {
              e.preventDefault();
              operation.run({
                action: "saveLeader",
                leaderId: leader.id,
                expectedRevision: revision,
                fields: {
                  name: name.trim(),
                  active,
                  officeDeclared: office || null,
                  partyDeclared: party || null,
                  uf: uf || null,
                  municipalityNameDeclared: municipality || null,
                  municipalityCodeDeclared: code || null,
                  ...(editContacts
                    ? { phone: phone.trim() || null, email: email.trim() || null }
                    : {}),
                },
              });
            }}
          >
            <fieldset className="sp-work-form" disabled={!canWrite || operation.locked}>
              <label>
                Nome da liderança
                <Input
                  required
                  maxLength={200}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Cargo declarado
                <select value={office} onChange={(e) => setOffice(e.target.value)}>
                  <option value="">Não informado</option>
                  {Object.entries(offices).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Partido declarado
                <Input
                  maxLength={20}
                  value={party}
                  onChange={(e) => setParty(e.target.value.toUpperCase())}
                />
              </label>
              <label>
                UF declarada
                <Input
                  maxLength={2}
                  pattern="[A-Z]{2}|"
                  value={uf}
                  onChange={(e) => setUf(e.target.value.toUpperCase())}
                />
              </label>
              <label>
                Município declarado
                <Input
                  maxLength={120}
                  value={municipality}
                  onChange={(e) => setMunicipality(e.target.value)}
                />
              </label>
              <label>
                Código IBGE declarado
                <Input
                  maxLength={7}
                  pattern="[0-9]{7}|"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                Liderança ativa
              </label>
              {canWrite && contacts && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      checked={editContacts}
                      onChange={(e) => setEditContacts(e.target.checked)}
                    />
                    Atualizar contatos ao salvar
                  </label>
                  {editContacts && (
                    <>
                      <label>
                        Telefone declarado
                        <Input
                          value={phone}
                          maxLength={30}
                          onChange={(e) => setPhone(e.target.value)}
                        />
                      </label>
                      <label>
                        E-mail declarado
                        <Input
                          type="email"
                          value={email}
                          maxLength={254}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </label>
                      <p className="sp-field-hint">
                        Campos de contato vazios serão limpos ao salvar. Sem esta opção, contatos
                        existentes são preservados.
                      </p>
                    </>
                  )}
                </>
              )}
              {canWrite && (
                <Button type="submit" className="sp-console-primary">
                  Salvar perfil
                </Button>
              )}
            </fieldset>
          </form>
          <p className="sp-field-hint">
            Novas lideranças podem ser cadastradas pelo Carômetro. A edição deste perfil não cria
            contas de acesso ou convites.
          </p>
          {canWrite && (
            <section className="sp-work-section">
              <h2>Contatos privados</h2>
              <Button onClick={readContacts} className="sp-console-secondary">
                Consultar contatos autorizados
              </Button>
              {contactError && <p role="alert">{contactError}</p>}
              {contacts && (
                <p>
                  Telefone: {String(contacts.phone ?? "Não informado")} · E-mail:{" "}
                  {String(contacts.email ?? "Não informado")} · titularidade declarada.
                </p>
              )}
            </section>
          )}
        </>
      )}
      {tab === "notes" && (
        <div className="sp-split sp-profile-feed">
          <section className="sp-stack">
            {canWrite && (
              <form
                className="sp-console-panel sp-note-composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  operation.run({
                    action: "addLeaderNote",
                    leaderId: leader.id,
                    expectedRevision: revision,
                    body: note.trim(),
                  });
                }}
              >
                <label>
                  <span className="sr-only">Anotação interna</span>
                  <textarea
                    className="sp-native-field"
                    aria-label="Anotação interna"
                    placeholder={`Registrar atualização de relacionamento com ${savedProfile.name}…`}
                    maxLength={5000}
                    required
                    value={note}
                    disabled={operation.locked}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <div className="sp-panel-actions">
                  <span className="sp-field-hint">
                    <MessageSquare aria-hidden="true" />
                    Registro interno do gabinete
                  </span>
                  <Button
                    type="submit"
                    disabled={operation.locked || !note.trim()}
                    className="sp-console-primary"
                  >
                    Adicionar anotação
                  </Button>
                </div>
              </form>
            )}
            <ResourceState {...notes} />
            {notes.data?.items.map((n) => (
              <article className="sp-console-panel sp-feed-entry" key={String(n.id)}>
                <header>
                  <span className="sp-feed-icon">
                    <FileText aria-hidden="true" />
                  </span>
                  <div>
                    <strong>Anotação de relacionamento</strong>
                    <small>
                      {displayDate(String(n.createdAt))} · revisão {String(n.revision)}
                    </small>
                  </div>
                  <Tag>Registro interno</Tag>
                </header>
                <p className="sp-work-prose">{String(n.body)}</p>
              </article>
            ))}
            {notes.data && !notes.data.items.length && (
              <section className="sp-console-panel sp-feed-empty">
                <MessageSquare aria-hidden="true" />
                <h2>Histórico de Relacionamento</h2>
                <p>As anotações registradas aparecerão aqui, com data e revisão.</p>
              </section>
            )}
            {notes.data && (
              <Pager
                next={notes.data.nextAfterId}
                back={noteCursor.back}
                onNext={() => noteCursor.next(notes.data!.nextAfterId!)}
                onBack={noteCursor.previous}
                label="anotações"
              />
            )}
          </section>
          <aside className="sp-console-panel sp-stack">
            <h2>Resumo de Relacionamento</h2>
            <dl className="sp-review-counts">
              <div>
                <dt>Vínculos consolidados</dt>
                <dd>—</dd>
              </div>
              <div>
                <dt>Valor direcionado</dt>
                <dd>Indisponível</dd>
              </div>
              <div>
                <dt>Revisão do perfil</dt>
                <dd>{revision}</dd>
              </div>
            </dl>
            <Unavailable title="Dados financeiros e fotos">
              O perfil atual não fornece total direcionado, confirmação de pagamento ou fotos da
              liderança.
            </Unavailable>
            <p className="sp-field-hint">
              Localidade, cargo e registros internos são declarações do gabinete.
            </p>
          </aside>
        </div>
      )}
      <OperationState operation={operation} />
      {["visit", "demand", "relations"].includes(tab) && (
        <LeaderRecords
          key={`${tab}:${revision}`}
          kind={tab}
          leaderId={leader.id}
          revision={revision}
          source={source}
          canWrite={canWrite && savedProfile.active && !operation.locked}
          onRevision={setRevision}
          scope={scope}
        />
      )}
      <p className="sp-field-hint">
        Revisão compartilhada do perfil: {revision}. Todas as alterações exigem conciliação em caso
        de conflito.
      </p>
    </>
  );
}
function LeaderRecords({
  kind,
  leaderId,
  revision,
  source,
  canWrite,
  onRevision,
  scope,
}: {
  kind: string;
  leaderId: string;
  revision: number;
  source: ContractSource;
  canWrite: boolean;
  onRevision: (n: number) => void;
  scope: WorkbenchScope;
}) {
  const cursor = useCursor(),
    [subject, setSubject] = useState(""),
    [body, setBody] = useState(""),
    [when, setWhen] = useState(""),
    [status, setStatus] = useState(kind === "visit" ? "planned" : "open"),
    [resolution, setResolution] = useState(""),
    [recordId, setRecordId] = useState<string | null>(null),
    [target, setTarget] = useState(""),
    [targetKind, setTargetKind] = useState("event"),
    [year, setYear] = useState(scope.years[0]),
    [history, setHistory] = useState<Wire[]>([]),
    [historyError, setHistoryError] = useState("");
  const relations = kind === "relations";
  const resource = useResource(
    () =>
      source.request("relations", {
        version: 1,
        action: relations ? "listRelations" : kind === "visit" ? "listVisits" : "listDemands",
        leaderId,
        limit: 20,
        ...(relations ? { kind: targetKind } : {}),
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Wire[]; nextAfterId: string | null } =>
      page(
        v,
        (r): r is Wire =>
          object(r) &&
          text(r.id, 200) &&
          integer(r.revision) &&
          r.provenance === "CABINET_DECLARATION" &&
          r.officialConfirmation === null &&
          (relations
            ? ["event", "amendment"].includes(String(r.kind))
            : object(r.fields) && text(r.fields.subject, 200) && text(r.fields.body, 5000)),
      ),
    [source, leaderId, kind, targetKind, cursor.afterId],
  );
  const operation = useOperation(source, "relations", (r) => {
    if (!integer(r.revision)) throw Error();
    onRevision(r.revision);
  });
  const [historyId, setHistoryId] = useState(""),
    [historyNext, setHistoryNext] = useState<number | null>(null),
    [historyBusy, setHistoryBusy] = useState(false);
  async function readHistory(id: string, more = false) {
    if (historyBusy) return;
    setHistoryBusy(true);
    try {
      const v = await source.request("relations", {
        version: 1,
        action: "listRecordVersions",
        leaderId,
        kind: relations ? "relation" : kind,
        recordId: id,
        limit: 20,
        ...(more && historyNext ? { beforeRevision: historyNext } : {}),
      });
      if (
        !object(v) ||
        v.version !== 1 ||
        !Array.isArray(v.items) ||
        v.items.length > 20 ||
        !v.items.every((r) => object(r) && r.id === id && integer(r.revision)) ||
        !(
          v.nextBeforeRevision === null ||
          (integer(v.nextBeforeRevision) && v.nextBeforeRevision > 0)
        )
      )
        throw Error();
      setHistory((old) => (more ? [...old, ...(v.items as Wire[])] : (v.items as Wire[])));
      setHistoryId(id);
      setHistoryNext(v.nextBeforeRevision as number | null);
      setHistoryError("");
    } catch {
      setHistoryError("Histórico indisponível.");
    } finally {
      setHistoryBusy(false);
    }
  }
  if (operation.denied || resource.denied)
    return <Empty title="Acesso revogado">As informações foram removidas.</Empty>;
  return (
    <>
      <ResourceState {...resource} />
      {relations && (
        <label className="sp-console-field">
          Tipo de vínculo
          <select
            value={targetKind}
            onChange={(e) => {
              setTargetKind(e.target.value);
              cursor.reset();
            }}
          >
            <option value="event">Eventos</option>
            <option value="amendment">Emendas</option>
          </select>
        </label>
      )}
      <div className="sp-work-list">
        {resource.data?.items.map((r) => (
          <article key={String(r.id)}>
            <h3>
              {relations
                ? `${r.kind === "event" ? "Evento" : "Emenda"} · ${r.targetState === "available" ? "alvo disponível" : r.targetState === "unlinked" ? "desvinculado" : "alvo indisponível"}`
                : String((r.fields as Wire).subject)}
            </h3>
            {!relations && (
              <>
                <p className="sp-work-prose">{String((r.fields as Wire).body)}</p>
                <p>
                  {(
                    {
                      planned: "Planejada",
                      recorded: "Registrada",
                      cancelled: "Cancelada",
                      open: "Aberta",
                      in_progress: "Em andamento",
                      closed: "Encerrada",
                    } as Record<string, string>
                  )[String((r.fields as Wire).status)] ?? "Estado indisponível"}{" "}
                  · {String((r.fields as Wire).date ?? (r.fields as Wire).dueOn ?? "Sem prazo")}
                </p>
                {(r.fields as Wire).resolution && (
                  <p>Resolução: {String((r.fields as Wire).resolution)}</p>
                )}
              </>
            )}
            <div className="sp-work-actions">
              {canWrite && !relations && (
                <Button
                  className="sp-console-secondary"
                  onClick={() => {
                    const f = r.fields as Wire;
                    setRecordId(String(r.id));
                    setSubject(String(f.subject));
                    setBody(String(f.body));
                    setWhen(String(f.date ?? f.dueOn ?? ""));
                    setStatus(String(f.status));
                    setResolution(String(f.resolution ?? ""));
                  }}
                >
                  Editar registro
                </Button>
              )}
              <Button onClick={() => readHistory(String(r.id))} className="sp-console-secondary">
                Histórico do registro
              </Button>
              {relations && canWrite && r.active === true && (
                <Button
                  disabled={operation.locked}
                  onClick={() =>
                    operation.run({
                      action: "unlinkRelation",
                      leaderId,
                      relationId: r.id,
                      expectedRevision: revision,
                    })
                  }
                >
                  Desvincular
                </Button>
              )}
            </div>
          </article>
        ))}
      </div>
      {resource.data && (
        <Pager
          {...cursor}
          next={resource.data.nextAfterId}
          onNext={() => cursor.next(resource.data!.nextAfterId!)}
          onBack={cursor.previous}
          label={relations ? "vínculos" : "registros"}
        />
      )}
      {historyError && <p role="status">{historyError}</p>}
      {history.length > 0 && (
        <ol className="sp-work-timeline">
          {history.map((h, i) => (
            <li key={i}>
              <strong>Revisão {String(h.revision)}</strong>
              <p>{displayDate(String(h.updatedAt ?? ""))}</p>
              {object(h.fields) && <p className="sp-work-prose">{String(h.fields.body ?? "")}</p>}
            </li>
          ))}
        </ol>
      )}
      {historyNext && (
        <Button disabled={historyBusy} onClick={() => readHistory(historyId, true)}>
          Carregar histórico anterior
        </Button>
      )}
      {canWrite && (
        <form
          className="sp-work-form sp-work-section"
          onSubmit={(e) => {
            e.preventDefault();
            if (relations)
              operation.run({
                action: targetKind === "event" ? "linkEvent" : "linkAmendment",
                leaderId,
                expectedRevision: revision,
                ...(targetKind === "event" ? { eventId: target } : { amendment: target, year }),
              });
            else
              operation.run({
                action: kind === "visit" ? "saveVisit" : "saveDemand",
                leaderId,
                expectedRevision: revision,
                [kind === "visit" ? "visitId" : "demandId"]: recordId ?? crypto.randomUUID(),
                fields: {
                  subject: subject.trim(),
                  body: body.trim(),
                  status,
                  ...(kind === "visit"
                    ? { date: when }
                    : {
                        dueOn: when || null,
                        resolution: status === "closed" ? resolution.trim() : null,
                      }),
                },
              });
          }}
        >
          <h2>
            {relations
              ? "Vincular referência autorizada"
              : recordId
                ? "Editar registro"
                : kind === "visit"
                  ? "Registrar visita"
                  : "Registrar demanda"}
          </h2>
          <fieldset className="sp-work-form" disabled={operation.locked}>
            {relations ? (
              <>
                <label>
                  {targetKind === "event"
                    ? "Identificador do evento autorizado"
                    : "Código da emenda materializada"}
                  {targetKind === "event" ? (
                    <EventPicker source={source} value={target} onChange={setTarget} />
                  ) : (
                    <Input
                      value={target}
                      required
                      maxLength={200}
                      onChange={(e) => setTarget(e.target.value)}
                    />
                  )}
                </label>
                {targetKind === "amendment" && (
                  <label>
                    Exercício
                    <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
                      {scope.years.map((y) => (
                        <option key={y}>{y}</option>
                      ))}
                    </select>
                  </label>
                )}
                <p className="sp-field-hint">
                  O vínculo exige leitura do módulo de destino e é validado no servidor. Não concede
                  acesso, não coleta dados nem confirma participação ou pagamento.
                </p>
              </>
            ) : (
              <>
                <label>
                  Assunto
                  <Input
                    value={subject}
                    required
                    maxLength={200}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </label>
                <label>
                  Registro interno
                  <textarea
                    value={body}
                    required
                    maxLength={5000}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </label>
                <label>
                  {kind === "visit" ? "Data da visita" : "Prazo da demanda"}
                  <Input
                    type="date"
                    value={when}
                    required={kind === "visit"}
                    onChange={(e) => setWhen(e.target.value)}
                  />
                </label>
                <label>
                  Estado
                  <select
                    aria-label="Estado"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    {(kind === "visit"
                      ? [
                          ["planned", "Planejada"],
                          ["recorded", "Registrada"],
                          ["cancelled", "Cancelada"],
                        ]
                      : [
                          ["open", "Aberta"],
                          ["in_progress", "Em andamento"],
                          ["closed", "Encerrada"],
                          ["cancelled", "Cancelada"],
                        ]
                    ).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                {status === "closed" && (
                  <label>
                    Resolução
                    <textarea
                      value={resolution}
                      required
                      maxLength={5000}
                      onChange={(e) => setResolution(e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
            <Button type="submit" className="sp-console-primary">
              {relations ? "Vincular referência" : "Salvar registro"}
            </Button>
          </fieldset>
        </form>
      )}
      <OperationState operation={operation} />
    </>
  );
}
export function ReceptionPage({
  source,
  scope,
}: {
  source: ContractSource;
  scope: WorkbenchScope;
}) {
  const cursor = useCursor(),
    queueCursor = useCursor(),
    [refresh, setRefresh] = useState(0),
    [selected, setSelected] = useState(""),
    [query, setQuery] = useState(""),
    [locked, setLocked] = useState(false);
  const resource = useResource(
    () =>
      source.request("political", {
        version: 1,
        action: "listReception",
        limit: 20,
        ...(cursor.afterId ? { afterId: cursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Reception[]; nextAfterId: string | null } =>
      page(v, validReception),
    [source, cursor.afterId],
  );
  const queue = useResource(
    () =>
      source.request("political", {
        version: 1,
        action: "listAttendance",
        limit: 20,
        ...(queueCursor.afterId ? { afterId: queueCursor.afterId } : {}),
      }),
    (v): v is { version: 1; items: Wire[]; nextAfterId: string | null } =>
      page(
        v,
        (r): r is Wire =>
          object(r) &&
          text(r.id, 200) &&
          text(r.name, 200) &&
          r.state === "waiting" &&
          ["meeting", "visit", "delivery"].includes(String(r.kind)),
      ),
    [source, refresh, queueCursor.afterId],
  );
  const items =
    resource.data?.items.filter((l) =>
      [l.name, l.municipalityNameDeclared, l.uf, l.officeDeclared ? offices[l.officeDeclared] : ""]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(query.toLocaleLowerCase("pt-BR")),
    ) ?? [];
  const visitor = items.find((l) => l.id === selected) ?? items[0];
  return (
    <>
      <Hero eyebrow="Recepção" title="Recepção & Registro de Visitas">
        Identifique quem chegou, registre a espera e acompanhe a fila do gabinete.
      </Hero>
      <section className="sp-console-panel">
        <label className="sp-quick-search">
          <Search aria-hidden="true" />
          <input
            className="stitch-input"
            type="search"
            aria-label="Buscar visitante nesta página"
            placeholder="Nome, cargo ou município da liderança…"
            value={query}
            disabled={locked}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected("");
            }}
          />
        </label>
        <div className="sp-suggestions">
          <span className="sp-field-hint">Identificação rápida:</span>
          {items.slice(0, 5).map((l) => (
            <button
              disabled={locked}
              key={l.id}
              aria-pressed={visitor?.id === l.id}
              onClick={() => setSelected(l.id)}
            >
              {l.name}
            </button>
          ))}
        </div>
        <p className="sp-field-hint">
          Busca nos nomes e localidades desta página. A recepção usa somente os dados mínimos
          autorizados.
        </p>
        <ResourceState {...resource} />
        {resource.data && (
          <Pager
            {...cursor}
            next={resource.data.nextAfterId}
            onNext={() => {
              setSelected("");
              cursor.next(resource.data!.nextAfterId!);
            }}
            onBack={() => {
              setSelected("");
              cursor.previous();
            }}
            label="recepção"
          />
        )}
      </section>
      <div className="sp-split">
        <section className="sp-stack" aria-label="Registro rápido de atendimento">
          {visitor ? (
            <>
              <article className="sp-console-panel sp-person">
                <Portrait name={visitor.name} />
                <div>
                  <h2>{visitor.name}</h2>
                  <p>
                    {visitor.officeDeclared
                      ? offices[visitor.officeDeclared]
                      : "Cargo não informado"}{" "}
                    · {visitor.municipalityNameDeclared ?? "Município não informado"} /{" "}
                    {visitor.uf ?? "UF não informada"}
                  </p>
                  <small className="sp-field-hint">
                    Agendamento: {displayDate(visitor.scheduledAt)}
                  </small>
                </div>
                <Tag tone="success">Selecionada</Tag>
              </article>
              <section className="sp-console-panel">
                <div className="sp-subhead">
                  <h2>Registrar Atendimento na Recepção</h2>
                  <Tag>Espera interna</Tag>
                </div>
                {hasGrant(scope, "politica.atendimentos.create") && !queue.denied ? (
                  <AttendanceForm
                    key={visitor.id}
                    source={source}
                    id={visitor.id}
                    onLockedChange={setLocked}
                    onDone={() => setRefresh((v) => v + 1)}
                  />
                ) : (
                  <Unavailable title="Registro indisponível">
                    Seu acesso permite consultar a recepção.
                  </Unavailable>
                )}
                <div style={{ marginTop: 16 }}>
                  <Unavailable title="Encaminhamento, assunto e foto">
                    <Camera aria-hidden="true" />
                    Atribuição de assessor, texto livre e anexos ainda não estão disponíveis no
                    registro de espera.
                  </Unavailable>
                </div>
              </section>
            </>
          ) : (
            !resource.loading && (
              <Empty title="Nenhum visitante neste recorte">
                Ajuste a busca ou consulte a próxima página.
              </Empty>
            )
          )}
        </section>
        <aside className="sp-console-panel sp-stack" aria-label="Fila de espera">
          <div className="sp-subhead">
            <div>
              <h2>Fila de Atendimento</h2>
              <p className="sp-field-hint">
                Fila de espera · {queue.data?.items.length ?? "—"} nesta página
              </p>
            </div>
            <Tag>Consulta interna</Tag>
          </div>
          <ResourceState {...queue} />
          {queue.data?.items.map((a) => (
            <article className="sp-queue-card" key={String(a.id)}>
              <div className="sp-person">
                <Portrait name={String(a.name)} />
                <div>
                  <h3>{String(a.name)}</h3>
                  <small>{displayDate(String(a.createdAt))}</small>
                </div>
                <Tag tone="attention">Aguardando</Tag>
              </div>
              <small>
                {
                  (
                    {
                      meeting: "Reunião",
                      visit: "Visita",
                      delivery: "Entrega de documentos",
                    } as Record<string, string>
                  )[String(a.kind)]
                }
              </small>
            </article>
          ))}
          {queue.data && !queue.data.items.length && (
            <p className="sp-field-hint">Nenhum atendimento nesta página da fila.</p>
          )}
          {queue.data && (
            <Pager
              next={queue.data.nextAfterId}
              back={queueCursor.back}
              onNext={() => queueCursor.next(queue.data!.nextAfterId!)}
              onBack={queueCursor.previous}
              label="atendimentos"
            />
          )}
          <small>Os registros paginados não representam um total diário.</small>
        </aside>
      </div>
    </>
  );
}
function AttendanceForm({
  source,
  id,
  onDone,
  onLockedChange,
}: {
  source: ContractSource;
  id: string;
  onDone: () => void;
  onLockedChange: (v: boolean) => void;
}) {
  const [kind, setKind] = useState("meeting"),
    [done, setDone] = useState(false);
  const operation = useOperation(source, "political", () => {
    setDone(true);
    onDone();
  });
  useEffect(() => onLockedChange(operation.locked), [operation.locked, onLockedChange]);
  return (
    <>
      <form
        className="sp-work-form"
        onSubmit={(e) => {
          e.preventDefault();
          operation.run({ action: "createAttendance", leaderId: id, kind });
        }}
      >
        <label>
          Tipo de Atendimento
          <select
            aria-label="Tipo de atendimento"
            disabled={operation.locked || done}
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="meeting">Reunião</option>
            <option value="visit">Visita</option>
            <option value="delivery">Entrega de documentos</option>
          </select>
        </label>
        <label>
          Estado inicial
          <input className="stitch-input" readOnly value="Aguardando atendimento" />
        </label>
        <div className="sp-work-actions">
          <Button className="sp-console-primary" disabled={operation.locked || done} type="submit">
            {done ? "Espera registrada" : "Registrar espera"}
          </Button>
        </div>
      </form>
      <OperationState operation={operation} />
    </>
  );
}
