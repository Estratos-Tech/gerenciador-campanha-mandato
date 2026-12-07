import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CircleHelp, Database, KeyRound, LoaderCircle, RefreshCw, ShieldCheck, Unplug, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ConsoleTemplate } from "@/components/prime/console-template";
import { usePrimeTheme } from "@/components/prime/use-prime-theme";
import { useDialogOrigin } from "@/components/prime/use-dialog-origin";
import { releaseControlSpring, releaseKeyboardSpring } from "@/components/prime/motion";
import { attemptNames, credentialNames, displaySourceDate, integrationErrorReason, integrationMessage, sourceNames, validIntegrationHealth,
  type IntegrationHealth, type IntegrationScope, type IntegrationSource, type CredentialChange } from "@/lib/mandato-integrations-design";
import "./integrations.css";

export function IntegrationsPage({ source, scope, navigationPaths, onNavigate }: { source: IntegrationSource; scope: IntegrationScope; navigationPaths?: readonly string[]; onNavigate?: (path: string) => void }) {
  const { theme, changeTheme } = usePrimeTheme();
  return <ConsoleTemplate theme={theme} onThemeChange={changeTheme} area="integrations" navigationPaths={scope.uid && scope.tenantId && scope.canRead ? navigationPaths ?? ["/integracoes"] : []} onNavigate={onNavigate}>
    {scope.uid && scope.tenantId && scope.canRead
      ? <IntegrationsContent key={`${scope.uid}:${scope.tenantId}:${scope.canManage}`} source={source} scope={scope} theme={theme} />
      : <section className="mp-console-panel mp-console-empty"><ShieldCheck /><h1>Integrações protegidas</h1><p>Seu acesso de leitura a este gabinete não está disponível.</p></section>}
  </ConsoleTemplate>;
}

function IntegrationsContent({ source, scope, theme }: { source: IntegrationSource; scope: IntegrationScope; theme: "light" | "dark" }) {
  const currentYear = new Date().getUTCFullYear();
  const [year, setYear] = useState(currentYear);
  const [health, setHealth] = useState<IntegrationHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [panel, setPanel] = useState<"configure" | "clear" | null>(null);
  const [closing, setClosing] = useState(false);
  const [method, setMethod] = useState<"login" | "token">("login");
  const [cpf, setCpf] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [notice, setNotice] = useState("");
  const [panelError, setPanelError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const pending = useRef(false), generation = useRef(0), alive = useRef(true);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { trigger, popupRef } = useDialogOrigin();
  const remaining = Math.max(0, Math.ceil((cooldown - clock) / 1000));
  useEffect(() => { alive.current = true; return () => { alive.current = false; ++generation.current; }; }, []);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setInterval(() => {
      const now = Date.now(); setClock(now);
      if (now >= cooldown) { clearInterval(timer); setCooldown(0); }
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);
  useEffect(() => {
    if (panel && !closing) titleRef.current?.focus();
  }, [panel, closing]);
  function clearSecret() { setCpf(""); setPassword(""); setToken(""); }
  function fail(value: unknown): string {
    const reason = integrationErrorReason(value);
    if (["AUTH_REQUIRED", "ACTION_FORBIDDEN", "POLICY_UNAVAILABLE"].includes(reason)) {
      setDenied(true); setHealth(null); setPanel(null); clearSecret();
    }
    return reason;
  }
  useEffect(() => {
    const request = ++generation.current;
    setHealth(null); setError(""); setLoading(true); setNotice("");
    source.getHealth({ version: 1, action: "getHealth", year }).then((value) => {
      if (!alive.current || request !== generation.current) return;
      if (!validIntegrationHealth(value, year)) throw { reason: "DEPENDENCY_UNAVAILABLE" };
      setHealth(value); setUncertain(false);
    }).catch((value) => {
      if (alive.current && request === generation.current) setError(integrationMessage(fail(value)));
    }).finally(() => { if (alive.current && request === generation.current) setLoading(false); });
  }, [year, refresh, source]);
  function open(kind: "configure" | "clear", element: HTMLElement) {
    if (pending.current || uncertain || !health || !scope.canManage) return;
    trigger.current = element; setPanel(kind); setClosing(false); setPanelError(""); setReview(false); clearSecret();
  }
  function close() { if (!pending.current) setClosing(true); }
  async function testConnection() {
    if (pending.current || !health?.graphqlRevision || !scope.canManage || remaining || uncertain) return;
    pending.current = true; setBusy(true); setNotice(""); setError("");
    const request = generation.current, revision = health.graphqlRevision;
    try {
      const value = await source.testConnection({ version: 1, action: "testConnection", source: "siop_graphql", year, revision });
      if (!alive.current || request !== generation.current) return;
      const messages = { ok: "Acesso à API confirmado. Este teste não atualiza o retrato da coleta.", provider_error: "A fonte recusou ou não concluiu a consulta. O último retrato válido foi preservado.",
        not_configured: "Cadastre uma credencial antes de testar a conexão.", credential_unavailable: "A credencial está indisponível. Revise a configuração." };
      if (value.version !== 1 || value.source !== "siop_graphql" || value.year !== year || value.revision !== revision || !Object.hasOwn(messages, value.status) || !Number.isFinite(Date.parse(value.checkedAt))) throw { reason: "DEPENDENCY_UNAVAILABLE" };
      setNotice(`${messages[value.status]} Verificado em ${displaySourceDate(value.checkedAt)} (Brasília).`);
      setCooldown(Date.now() + 60000); setClock(Date.now());
    } catch (value) {
      if (!alive.current || request !== generation.current) return;
      const reason = fail(value); setError(integrationMessage(reason));
      if (reason === "RATE_LIMITED") { setCooldown(Date.now() + 60000); setClock(Date.now()); }
      if (["REVISION_CONFLICT", "SCOPE_UNAVAILABLE"].includes(reason)) setUncertain(true);
    } finally { if (alive.current && request === generation.current) { pending.current = false; setBusy(false); } }
  }
  async function save() {
    if (pending.current || !health || !scope.canManage || uncertain) return;
    const credential: CredentialChange = panel === "clear" ? { method: "clear" } : method === "login" ? { method: "login", cpf: cpf.replace(/\D/g, ""), password } : { method: "token", token: token.trim() };
    pending.current = true; setBusy(true); setPanelError("");
    const request = generation.current;
    clearSecret(); setReview(false);
    let leaving = false;
    try {
      const value = await source.saveCredentials({ version: 1, action: "saveCredentials", source: "siop_graphql", year, revision: health.graphqlRevision, activateEnriched: credential.method !== "clear", credential });
      if (!alive.current || request !== generation.current) return;
      if (value.version !== 1 || value.source !== "siop_graphql" || !value.revision || value.revision === health.graphqlRevision || value.credential !== (credential.method === "clear" ? "not_configured" : "configured")) throw { reason: "UNKNOWN" };
      setHealth({ ...health, graphqlRevision: value.revision, sources: health.sources.map((row) => row.source === "siop_graphql" ? { ...row, credential: value.credential } : row) });
      setNotice(credential.method === "clear" ? "Acesso do SIOP removido. Demais configurações e retratos foram preservados." : "Credencial cadastrada. Teste a conexão para verificar o acesso à API.");
      leaving = true; setClosing(true);
    } catch (value) {
      if (!alive.current || request !== generation.current) return;
      const reason = fail(value); setPanelError(integrationMessage(reason));
      if (["UNKNOWN", "REVISION_CONFLICT", "SCOPE_UNAVAILABLE", "DEPENDENCY_UNAVAILABLE"].includes(reason)) { setUncertain(true); setError(integrationMessage(reason)); leaving = true; setClosing(true); }
    } finally { if (alive.current && request === generation.current) { pending.current = false; if (!leaving) setBusy(false); } }
  }
  return <>
    <section className="mp-console-intro"><div><p className="mp-eyebrow">Configurações do gabinete</p><h1>Fontes que sustentam <span>cada decisão.</span></h1><p>Saúde, acesso e evidências, sem perder o histórico.</p></div></section>
    <div className="mp-integration-toolbar">
      <label className="mp-console-field">Exercício<select aria-label="Exercício" value={year} disabled={busy || !!panel} onChange={(event) => setYear(Number(event.target.value))}>{Array.from({ length: currentYear - 2008 }, (_, index) => currentYear - index).map((item) => <option key={item}>{item}</option>)}</select></label>
      <Button className="mp-console-secondary" disabled={loading || busy || !!panel || denied} onClick={() => setRefresh((value) => value + 1)}><RefreshCw aria-hidden="true" />Atualizar saúde</Button>
    </div>
    {notice && <p role="status" className="mp-success-note"><CheckCircle2 aria-hidden="true" />{notice}</p>}
    {error && <p role="alert" className="mp-console-error">{error}</p>}
    {uncertain && !denied && <p className="mp-field-hint">Uma operação precisa ser conferida. Atualize a saúde antes de iniciar outra alteração. A atualização consulta o estado atual e não reenvia a operação.</p>}
    {denied ? <section className="mp-console-panel mp-console-empty"><ShieldCheck /><h2>Acesso indisponível</h2><p>Os dados deste gabinete foram fechados.</p></section> : loading ? <div role="status" className="mp-inline-progress"><LoaderCircle className="mp-spinner" />Consultando saúde das fontes…</div> : health && <>
      <section className="mp-integration-guide mp-console-panel"><Database aria-hidden="true" /><div><h2>Um retrato válido continua sendo evidência.</h2><p>Uma falha recente não apaga a última coleta bem-sucedida e não confirma ausência de registros ou movimentação financeira.</p></div></section>
      <div className="mp-source-grid">{health.sources.map((row) => <section className="mp-source-card mp-console-panel" key={row.source} aria-label={sourceNames[row.source]}>
        <div className="mp-source-heading"><span className="mp-guide-icon">{row.source === "siop_soap" ? <Unplug /> : row.source === "siop_graphql" ? <KeyRound /> : <Database />}</span><span className={`mp-status ${row.credential === "configured" || row.credential === "not_required" ? "mp-status-active" : ""}`}><span />{credentialNames[row.credential]}</span></div>
        <h2>{sourceNames[row.source]}</h2><p className="mp-field-hint">{row.source === "siop_soap" ? "O acesso SOAP por certificado A1 ainda não está disponível. Não envie certificado ou chave privada." : row.source === "siop_graphql" ? "Complemento autenticado opcional. Cadastro e conexão são verificações distintas." : "Consulta em fonte pública oficial, independente do complemento autenticado."}</p>
        <dl className="mp-console-dl"><div><dt>Última tentativa</dt><dd>{row.lastAttempt ? attemptNames[row.lastAttempt.status] : "Ainda sem tentativa registrada"}</dd>{row.lastAttempt && <small>{displaySourceDate(row.lastAttempt.checkedAt)} · Brasília</small>}</div>
          <div><dt>Último retrato válido</dt><dd>{row.lastGoodSnapshot ? displaySourceDate(row.lastGoodSnapshot.successAt) : "Nenhum retrato válido disponível"}</dd>{row.lastGoodSnapshot && <small>Brasília · Preservado mesmo se a tentativa recente falhar</small>}</div>
          <div><dt>Posição publicada pela fonte</dt><dd>{displaySourceDate(row.lastGoodSnapshot?.sourcePublishedAt ?? null)}</dd></div></dl>
        {row.source === "siop_graphql" && <div className="mp-dialog-actions">
          {scope.canManage ? <><Button className="mp-console-secondary" disabled={busy || uncertain} onClick={(event) => open("configure", event.currentTarget)}>Configurar acesso</Button>
            <Button className="mp-console-primary" disabled={busy || uncertain || !health.graphqlRevision || row.credential !== "configured" || remaining > 0} onClick={() => void testConnection()}>{busy ? "Aguarde…" : remaining ? `Novo teste em ${remaining}s` : "Testar conexão"}</Button>
            {row.credential === "configured" && <Button className="mp-console-danger" disabled={busy || uncertain} onClick={(event) => open("clear", event.currentTarget)}>Remover acesso</Button>}</> : <p className="mp-field-hint">Somente leitura. A configuração exige permissão de gestão das integrações.</p>}
        </div>}
      </section>)}</div>
      <p className="mp-field-hint mp-integration-footnote"><CircleHelp aria-hidden="true" />Atualizar saúde consulta o estado registrado; não executa coleta nas fontes. Horários em Brasília; posições com precisão de dia preservam a data publicada.</p>
    </>}
    <Dialog open={!!panel && !closing} onOpenChange={(open) => { if (!open) close(); }} onOpenChangeComplete={(open) => { if (!open && closing) { setPanel(null); setClosing(false); setBusy(false); clearSecret(); setReview(false); setPanelError(""); } }}>
      <DialogContent ref={popupRef} showCloseButton={false} overlayClassName="mp-console-backdrop" className="mp-theme mp-console-surface mp-console-dialog" data-mp-theme={theme} onPointerUpCapture={releaseControlSpring} onKeyUpCapture={releaseKeyboardSpring}>
        <header className="mp-console-dialog-header"><KeyRound aria-hidden="true" /><DialogClose disabled={busy} render={<Button className="mp-console-icon" aria-label="Fechar configuração" />}><X /></DialogClose></header>
        <p className="mp-eyebrow">SIOP · Orçamento Impositivo</p><DialogTitle ref={titleRef} tabIndex={-1} className="mp-console-dialog-title">{panel === "clear" ? "Remover o acesso?" : review ? "Confira a alteração" : "Configurar acesso"}</DialogTitle>
        <DialogDescription className="mp-dialog-description">{panel === "clear" ? "Remove CPF/senha e token do SIOP. As demais configurações, o modo autenticado e os retratos válidos são preservados." : "Prévia sintética: utilize somente valores fictícios. As credenciais existentes nunca são exibidas ou recuperadas."}</DialogDescription>
        <div className="mp-dialog-body">{panelError && <p role="alert" className="mp-console-error">{panelError}</p>}
          {busy ? <p role="status" className="mp-inline-progress"><LoaderCircle className="mp-spinner" />Salvando configuração…</p> : panel === "clear" || review ? <>
            {review && <div className="mp-review-note"><ShieldCheck /><p>Você vai substituir o acesso do SIOP usando {method === "login" ? "CPF e senha" : "token"} e ativar o complemento autenticado, incluindo outros acessos já cadastrados nele. A coleta pública continua disponível. O cadastro não confirma que a conexão funciona.</p></div>}
            <div className="mp-dialog-actions"><Button className="mp-console-primary" onClick={() => void save()}>{panel === "clear" ? "Confirmar remoção" : "Salvar credencial"}</Button><Button className="mp-console-secondary" onClick={() => panel === "clear" ? close() : setReview(false)}>{panel === "clear" ? "Cancelar" : "Voltar aos campos"}</Button></div>
          </> : <form className="mp-console-form" onSubmit={(event) => { event.preventDefault(); setReview(true); }}>
            <label className="mp-console-field">Método<select aria-label="Método" value={method} onChange={(event) => { clearSecret(); setMethod(event.target.value as "login" | "token"); }}><option value="login">CPF e senha</option><option value="token">Token de acesso</option></select></label>
            {method === "login" ? <><label className="mp-console-field">CPF<Input aria-label="CPF" required inputMode="numeric" autoComplete="off" pattern="[0-9]{11}" maxLength={11} value={cpf} onChange={(event) => setCpf(event.target.value.replace(/\D/g, ""))} /></label><label className="mp-console-field">Senha<Input aria-label="Senha" required type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label></> : <label className="mp-console-field">Token de acesso<Input aria-label="Token de acesso" type="password" autoComplete="off" required minLength={20} maxLength={12000} pattern={String.raw`[A-Za-z0-9._~+\/=\-]{20,12000}`} value={token} onChange={(event) => setToken(event.target.value)} /></label>}
            <p className="mp-field-hint">O novo método substitui o anterior. Valores ficam apenas nesta operação e são limpos ao enviar ou fechar.</p><Button className="mp-console-primary" type="submit">Revisar alteração</Button>
          </form>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
