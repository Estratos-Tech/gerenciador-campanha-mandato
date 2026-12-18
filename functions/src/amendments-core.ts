import {normalize} from './amendment-text-normalization';
import { sourceRetryAfter } from "./amendment-public-policy";
import { isPaymentDocument } from "./amendment-payments";
// Read-only government adapters. Never treat an issued bank order as a credited deposit.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { observedFetch, httpObservation, currentOperation } from "./observability";
export type SectorSource = "investsus-fns" | "estruturasuas" | "simec-fnde" | "fnas" | "fnde";
export type SectorAccess = {
  token: string;
  endpoint: string;
  authMode: "bearer" | "api-key";
  headerName: string;
};
export type Source =
  | "transparencia"
  | "transferegov"
  | "siop"
  | "coletivas"
  | "discricionarias"
  | "parcerias"
  | "impedimentos-publicos"
  | "obrasgov"
  | SectorSource;
export type MonitorConfig = {
  name: string;
  year: number;
  authorCode: string;
  portalKey?: string;
  siopToken?: string;
  siopCpf?: string;
  siopPassword?: string;
  sectorAccess?: Partial<Record<SectorSource, SectorAccess>>;
  enabled: boolean;
  monitorAllYears?: boolean;
};
export type DiagnosticEvidence = {
  payloadHash: string;
  apiCallId?: string;
  association: "record" | "source-batch";
};
export type AmendmentRow = {
  diagnosticProvenance?: {
    operationId?: string;
    connectorRunId?: string;
    evidence: DiagnosticEvidence[];
  };
  id: string;
  source: Source;
  amendment: string;
  beneficiary: string;
  status: string;
  date: string;
  amount: number | null;
  payment: boolean;
  detail: string;
  year?: number;
  sourcePublishedAt?: string;
  firstObservedAt?: string;
  beneficiaryDocument?: string;
  beneficiaryRole?:
    | "indication"
    | "execution"
    | "proposal_recipient"
    | "instrument_recipient"
    | "plan_beneficiary"
    | "direct_executor"
    | "fund_recipient"
    | "programmed_entity";
  municipality?: string;
  municipalityIbge?: string;
  uf?: string;
  officialClassification?: boolean;
  budgetProgramCode?: string;
  budgetProgramName?: string;
  budgetProgrammingCode?: string;
  budgetClassificationCode?: string;
  transferProgramId?: string;
  proposalId?: string;
  proposalNumber?: string;
  instrumentId?: string;
  ordinanceNumber?: string;
  workPlanStatus?: string;
  workPlanStatusDate?: string;
  dateKind?:
    | "status_transition"
    | "opinion"
    | "published_update"
    | "submission"
    | "signature"
    | "bank_order";
  operationKind?:
    | "proposal"
    | "action_plan"
    | "direct_application"
    | "fund_transfer"
    | "fund_programming";
  proposalPublishedPaid?: number | null;
  proposalPublishedCommitted?: number | null;
  amendmentAttributedAmount?: number | null;
  rp?: string;
  budgetUnit?: string;
  budgetUnitName?: string;
  actionCode?: string;
  actionName?: string;
  applicationMode?: string;
  expenseGroup?: string;
  object?: string;
  objectStage?: "indication" | "proposal" | "instrument";
  documentExpenseElement?: string;
  documentBudgetPlan?: string;
  documentBudgetLocator?: string;
  documentManagementUnit?: string;
  documentManagement?: string;
  documentFiscalYear?: number;
  documentCommitted?: number | null;
  documentPaid?: number | null;
  documentGrain?: "document";
  documentAttribution?: "membership_only" | "exclusive_parcel";
  applicationMunicipality?: string;
  applicationMunicipalityIbge?: string;
  applicationUf?: string;
  beneficiaryMunicipality?: string;
  beneficiaryUf?: string;
  documentCode?: string;
  bankOrderNumber?: string;
  bankOrderDate?: string;
  proposalBankOrders?: { number: string; date: string; amount: number | null }[];
  projectId?: string;
  projectName?: string;
  physicalPercent?: number;
  budgetAmount?: number | null;
  beneficiaryAmount?: number | null;
  committed?: number | null;
  settled?: number | null;
  paid?: number | null;
  remainsPaid?: number | null;
  coverageProvider?: string;
  coverageDetails?: {source:string;status:string}[];
  coverageStatus?: "partial";
  coverageMessage?: string;
  attributionType?: string;
};
type Obj = Record<string, any>;
export type CapturedPayload = {
  url: string;
  payload: string;
  payloadHash: string;
  capturedAt?: string;
  apiCallId?: string;
  operationId?: string;
};
export function validAmendmentRawId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:-\d{4}-[a-z][a-z0-9-]*)?-\d+$/.test(
    value,
  );
}
export function siopPayloadIncludesAmendment(payload: string, code: string): boolean {
  if (!/^\d{12}$/.test(code)) return false;
  try {
    const response = JSON.parse(payload);
    return (
      Array.isArray(response?.data?.itens) &&
      response.data.itens.some((item: Obj) => {
        const classification = item?.classificacao;
        return (
          String(classification?.emenda) === code.slice(4) &&
          String(classification?.exercicio) === code.slice(0, 4) &&
          String(classification?.autor) === code.slice(4, 8)
        );
      })
    );
  } catch {
    return false;
  }
}
const objectEvidence = new WeakMap<object, DiagnosticEvidence>();
export function sourceRecordEvidence(value: unknown): DiagnosticEvidence[] {
  const evidence = value && typeof value === "object" ? objectEvidence.get(value) : undefined;
  return evidence ? [evidence] : [];
}
export function registerSourceEvidence(value: unknown, evidence: DiagnosticEvidence) {
  const seen = new WeakSet<object>();
  let count = 0;
  const visit = (item: unknown) => {
    if (!item || typeof item !== "object" || seen.has(item) || ++count > 50000) return;
    seen.add(item);
    objectEvidence.set(item, evidence);
    for (const child of Object.values(item)) visit(child);
  };
  visit(value);
}
const rawCapture = new AsyncLocalStorage<CapturedPayload[]>();
// Public portal collectors preserve the response body before normalization too.
export function capturePublicSourcePayload(url: string, payload: string, response?: Response) {
  const captured = {
    url,
    payload,
    payloadHash: createHash("sha256").update(payload).digest("hex"),
    capturedAt: new Date().toISOString(),
    ...(response ? httpObservation(response) : {}),
    ...(currentOperation() ? { operationId: currentOperation()!.operationId } : {}),
  };
  rawCapture.getStore()?.push(captured);
  return captured;
}
// Legacy JSON captures were hashed after JSON.stringify; public captures keep bytes.
export function sourcePayloadHashMatches(payload: string, expected: string) {
  const hash = (text: string) => createHash("sha256").update(text).digest("hex");
  if (hash(payload) === expected) return true;
  try {
    return hash(JSON.stringify(JSON.parse(payload))) === expected;
  } catch {
    return false;
  }
}
export function isCapturingSourcePayloads() {
  return rawCapture.getStore() !== undefined;
}
export async function captureSourcePayloads<T>(
  task: () => Promise<T>,
): Promise<{ result?: T; error?: unknown; payloads: CapturedPayload[] }> {
  const payloads: CapturedPayload[] = [];
  return rawCapture.run(payloads, async () => {
    try {
      const result = await task();
      if (Array.isArray(result))
        for (const row of result) {
          if (row && typeof row === "object" && "amendment" in row && "source" in row) {
            const own = (row as AmendmentRow).diagnosticProvenance;
            const evidence = own?.evidence?.length ? own.evidence : [];
            (row as AmendmentRow).diagnosticProvenance = {
              ...(currentOperation() ? { operationId: currentOperation()!.operationId } : {}),
              ...own,
              evidence,
            };
          }
        }
      return { result, payloads };
    } catch (error) {
      return { error, payloads };
    }
  });
}
export {normalize} from './amendment-text-normalization';
// Search names differ across official catalogs; identity is still enforced by budget code.
export function portalAuthorName(c: MonitorConfig): string {
  return c.authorCode
    ? c.name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/^(?:dr\.?|dra\.?|doutor|doutora)\s+/i, "")
        .toUpperCase()
        .trim()
    : c.name;
}
export function portalBelongs(c: MonitorConfig, row: Obj): boolean {
  return c.authorCode
    ? new RegExp(`^${c.year}${c.authorCode}\\d{4}$`).test(String(row.codigoEmenda || ""))
    : normalize(row.nomeAutor) === normalize(c.name);
}
export function money(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n =
    typeof v === "number"
      ? v
      : Number(String(v).includes(",") ? String(v).replace(/\./g, "").replace(",", ".") : v);
  return Number.isFinite(n) ? n : null;
}
export function formatMoney(v: unknown) {
  const amount = money(v);
  return amount === null
    ? "não informado pela fonte"
    : amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
// Keep this instance below the Portal's published daytime request ceiling.
// A shared per-client date cache additionally avoids repeating large scans.
const portalSlots = new Map<string, number>();
const blockedPortalKeys = new Map<string, number>();
export async function json(url: string, init: RequestInit = {}): Promise<any> {
  const parsedUrl = new URL(url),
    isPortal = parsedUrl.hostname === "api.portaldatransparencia.gov.br";
  if (isPortal) {
    const key = new Headers(init.headers).get("chave-api-dados");
    if (key) {
      if ((blockedPortalKeys.get(key) || 0) > Date.now())
        throw new Error(
          "Portal da Transparência: chave bloqueada por limite de consultas. Siga o e-mail de desbloqueio do Portal.",
        );
      const now = Date.now(),
        slot = Math.max(now, portalSlots.get(key) || 0);
      portalSlots.set(key, slot + 1000);
      if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
    }
  }
  const method = String(init.method || "GET").toUpperCase(),
    attempts = method === "GET" ? 2 : 1;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let response: Response;
    try {
      response = await observedFetch(
        url,
        { ...init, signal: AbortSignal.timeout(25000) },
        { attempt },
      );
    } catch (error) {
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      throw error;
    }
    if (!response.ok) {
      const transient = response.status === 429 || response.status >= 500;
      if (transient && response.status !== 429 && attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      const failure = Object.assign(
        new Error(
          `Fonte respondeu HTTP ${response.status}${[401, 403].includes(response.status) ? ": verifique a credencial e as permissões." : "."}`,
        ),
        { httpStatus: response.status },
      );
      if (response.status === 429)
        Object.assign(failure, {
          retryAfterAt: sourceRetryAfter(response.headers?.get?.("retry-after")),
        });
      throw failure;
    }
    try {
      let payload: any;
      if (isPortal && response.headers?.get("content-type")?.includes("text/plain")) {
        const body = await response.text();
        if (/bloqueado/i.test(body) && /limite de acesso/i.test(body)) {
          const key = new Headers(init.headers).get("chave-api-dados");
          if (key) blockedPortalKeys.set(key, Date.now() + 300000);
          throw new Error(
            "Portal da Transparência: chave bloqueada por limite de consultas. Siga o e-mail de desbloqueio do Portal.",
          );
        }
        payload = JSON.parse(body);
      } else payload = await response.json();
      const captures = rawCapture.getStore();
      if (captures) {
        const captured = capturePublicSourcePayload(url, JSON.stringify(payload), response);
        registerSourceEvidence(payload, {
          payloadHash: captured.payloadHash,
          ...(captured.apiCallId ? { apiCallId: captured.apiCallId } : {}),
          association: "record",
        });
      }
      return payload;
    } catch (e) {
      if (e instanceof SyntaxError) throw new Error("A fonte não retornou JSON válido.");
      throw e;
    }
  }
  throw new Error("Fonte indisponível após nova tentativa.");
}
const transferBase = "https://api-publica.transferegov.gestao.gov.br/especiais";
export async function transferPages(path: string, params: Record<string, string>): Promise<Obj[]> {
  const all: Obj[] = [];
  for (let page = 1; page <= 100; page++) {
    const result = await json(
      `${transferBase}/${path}?${new URLSearchParams({ ...params, pagina: String(page), tamanho_da_pagina: "200" })}`,
    );
    if (!Array.isArray(result.data) || !Number.isInteger(result.total_pages))
      throw new Error("Formato inesperado do Transferegov.");
    all.push(...result.data);
    if (page >= result.total_pages) return all;
  }
  throw new Error(
    "Consulta excedeu 100 páginas. Restrinja o parlamentar/ano; nenhum resultado parcial foi gravado.",
  );
}
export async function transferegov(
  config: MonitorConfig,
  planId?: string,
): Promise<AmendmentRow[]> {
  const plans = await transferPages(
    "planos-acao-especiais",
    planId
      ? { id_plano_acao: planId }
      : {
          ano_emenda_parlamentar_plano_acao: String(config.year),
          ...(config.authorCode
            ? { codigo_parlamentar_emenda_plano_acao: config.authorCode }
            : { nome_parlamentar_emenda_plano_acao: config.name }),
        },
  );
  const rows: AmendmentRow[] = [];
  for (const p of plans) {
    if (
      Number(p.ano_emenda_parlamentar_plano_acao) !== config.year ||
      String(p.codigo_parlamentar_emenda_plano_acao) !== config.authorCode ||
      !new RegExp(`^${config.year}${config.authorCode}\\d{4}$`).test(
        String(p.numero_emenda_parlamentar_plano_acao),
      )
    )
      throw new Error("Plano fora do autor/exercício autorizado.");
    const ben = p.id_beneficiario
      ? await transferPages("beneficiarios-especiais", {
          id_beneficiario: String(p.id_beneficiario),
        })
      : [];
    const beneficiary = String(
      ben[0]?.nome_beneficiario || ben[0]?.nome_beneficiario_especial || "",
    );
    const workPlans = await transferPages("planos-trabalho-especiais", {
      id_plano_acao: String(p.id_plano_acao),
    });
    if (workPlans.some((work) => String(work.id_plano_acao) !== String(p.id_plano_acao))) {
      throw new Error("Plano de trabalho fora do plano de ação consultado.");
    }
    const work = workPlans.length === 1 ? workPlans[0] : null;
    const workState = work?.situacao_plano_trabalho
      ? {
          workPlanStatus: String(work.situacao_plano_trabalho),
          workPlanStatusDate: String(work.dt_hora_situacao_plano_trabalho || ""),
        }
      : {};
    rows.push({
      ...workState,
      id: `pa-${p.id_plano_acao}`,
      source: "transferegov",
      amendment: String(p.numero_emenda_parlamentar_plano_acao),
      beneficiary,
      beneficiaryDocument: String(ben[0]?.cnpj_beneficiario || ""),
      beneficiaryRole: "plan_beneficiary",
      year: config.year,
      objectStage: "proposal",
      operationKind: "action_plan",
      proposalId: String(p.id_plano_acao),
      proposalNumber: String(p.codigo_plano_acao || ""),
      status: String(p.situacao_plano_acao),
      date: "",
      amount:
        money(p.valor_custeio_plano_acao) === null ||
        money(p.valor_investimento_plano_acao) === null
          ? null
          : money(p.valor_custeio_plano_acao)! + money(p.valor_investimento_plano_acao)!,
      payment: false,
      object: String(p.nome_objeto || p.detalhamento_objeto || "") || undefined,
      detail: `Plano ${p.codigo_plano_acao}; autor ${p.nome_parlamentar_emenda_plano_acao} (${p.codigo_parlamentar_emenda_plano_acao}). ${p.motivo_impedimento_plano_acao ? `Impedimento publicado: ${p.motivo_impedimento_plano_acao}. ` : ""}Valor do plano, não pagamento.`,
    });
    for (const e of await transferPages("empenhos-especiais", {
      id_plano_acao: String(p.id_plano_acao),
    })) {
      for (const d of await transferPages("documentos-habeis-especiais", {
        id_empenho: String(e.id_empenho),
      })) {
        for (const o of await transferPages("ordens-pagamentos-ordens-bancarias-especiais", {
          id_dh: String(d.id_dh),
        })) {
          const documentCode = [o.numero_ordem_bancaria, o.numero_ordem_pagamento]
            .map((v) =>
              String(v || "")
                .trim()
                .toUpperCase(),
            )
            .find((v) => /^\d{15}[A-Z]{2}\d{6}$/.test(v));
          rows.push({
            id: `ob-${o.id_op_ob}`,
            source: "transferegov",
            amendment: String(p.numero_emenda_parlamentar_plano_acao),
            beneficiary,
            status: String(o.descricao_situacao_op || "Situação não informada"),
            date: String(o.data_situacao_op || o.data_emissao_ob || ""),
            amount: null,
            payment: false,
            documentCode,
            ...(/^(?:\d{11})?\d{4}OB\d{6}$/i.test(String(o.numero_ordem_bancaria || "").trim()) ? {
              bankOrderNumber: String(o.numero_ordem_bancaria).trim(),
              proposalId: String(p.id_plano_acao),
              proposalNumber: String(p.codigo_plano_acao || ""),
              bankOrderDate: String(o.data_emissao_ob || ""),
            } : {}),
            detail: `${o.numero_ordem_bancaria || o.numero_ordem_pagamento || ""}. Documento hábil ${d.numero_documento_habil}; valor do DH: ${formatMoney(d.valor_dh)}. Não confirma crédito bancário nem valor individual da OB.`,
          });
        }
      }
    }
  }
  return rows;
}
export async function transparencia(config: MonitorConfig): Promise<AmendmentRow[]> {
  if (!config.portalKey)
    throw new Error("Informe a chave do Portal da Transparência nas configurações.");
  const headers = { "chave-api-dados": config.portalKey };
  async function pages(path: string, params: Record<string, string>) {
    const out: Obj[] = [];
    for (let page = 1; page <= 100; page++) {
      const result = await json(
        `https://api.portaldatransparencia.gov.br/api-de-dados/${path}?${new URLSearchParams({ ...params, pagina: String(page) })}`,
        { headers },
      );
      if (!Array.isArray(result)) throw new Error("Formato inesperado do Portal da Transparência.");
      if (!result.length) return out;
      out.push(...result);
    }
    throw new Error("Consulta excedeu 100 páginas; nenhum resultado parcial foi gravado.");
  }
  const amendments = await pages("emendas", {
    nomeAutor: portalAuthorName(config),
    ano: String(config.year),
  });
  const rows: AmendmentRow[] = [];
  for (const a of amendments) {
    if (!portalBelongs(config, a)) continue;
    rows.push({
      id: `emenda-${a.codigoEmenda}`,
      source: "transparencia",
      amendment: String(a.codigoEmenda),
      beneficiary: String(a.localidadeDoGasto || ""),
      status: String(a.tipoEmenda || "Emenda"),
      date: "",
      amount: money(a.valorPago),
      committed: money(a.valorEmpenhado),
      settled: money(a.valorLiquidado),
      paid: money(a.valorPago),
      remainsPaid: money(a.valorRestoPago),
      payment: false,
      detail: `Empenhado: ${formatMoney(a.valorEmpenhado)}; liquidado: ${formatMoney(a.valorLiquidado)}; pago no exercício: ${formatMoney(a.valorPago)}; restos pagos: ${formatMoney(a.valorRestoPago)}. Valores consolidados, não somar com documentos.`,
    });
    for (const d of await pages(`emendas/documentos/${encodeURIComponent(a.codigoEmenda)}`, {})) {
      rows.push({
        id: `doc-${a.codigoEmenda}-${d.codigoDocumento}-${normalize(d.fase)}-${normalize(d.data)}-${normalize(d.especieTipo)}`,
        source: "transparencia",
        amendment: String(a.codigoEmenda),
        documentCode: String(d.codigoDocumento),
        beneficiary: String(a.localidadeDoGasto || ""),
        status: String(d.fase || ""),
        date: String(d.data || ""),
        amount: null,
        payment: isPaymentDocument(d),
        detail: `Documento ${d.codigoDocumento}; espécie ${d.especieTipo || ""}. Registro oficial; não é consulta ao saldo bancário.`,
      });
    }
  }
  return [...new Map(rows.map((row) => [row.id, row])).values()];
}
export function siopCredentials(
  values: Record<string, unknown>,
  old: Partial<MonitorConfig>,
): Partial<MonitorConfig> {
  if (values.clear_siopLogin === true) return { siopCpf: "", siopPassword: "" };
  for (const key of ["siopCpf", "siopPassword"]) {
    if (
      values[key] !== undefined &&
      (typeof values[key] !== "string" || String(values[key]).length > 256)
    )
      throw new Error("Credencial SIOP inválida.");
  }
  const cpf = String(values.siopCpf || "").replace(/[.\-\s]/g, "") || old.siopCpf || "";
  const password = String(values.siopPassword || "") || old.siopPassword || "";
  if ((cpf || password) && (!/^\d{11}$/.test(cpf) || !password))
    throw new Error("Informe CPF e senha do SIOP juntos.");
  if (old.siopCpf && cpf !== old.siopCpf && !values.siopPassword)
    throw new Error("Ao trocar o CPF, informe também a senha correspondente.");
  return { siopCpf: cpf, siopPassword: password };
}
export async function siopAccessToken(config: Partial<MonitorConfig>): Promise<string> {
  // A fresh session for each query avoids stale tokens and cross-tenant token caches.
  if (config.siopCpf && config.siopPassword) {
    let response: Response;
    try {
      response = await observedFetch(
        "https://www.siop.planejamento.gov.br/modulo/login/rest/login",
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(25000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cpf: config.siopCpf
              .replace(/\D/g, "")
              .replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4"),
            senha: config.siopPassword,
          }),
        },
        {
          provider: "siop",
          endpointKey: "www.siop.planejamento.gov.br/modulo/login/rest/login",
          source: "siop-auth",
        },
      );
    } catch {
      throw new Error("Não foi possível conectar ao login SIOP. Tente novamente mais tarde.");
    }
    if (!response.ok)
      throw new Error(
        `Login SIOP respondeu HTTP ${response.status}. Confira CPF, senha e acesso do usuário ao SIOP.`,
      );
    const text = (await response.text()).trim();
    let token: unknown;
    try {
      token = JSON.parse(text);
    } catch {
      token = text;
    }
    if (token && typeof token === "object" && "tokenSiop" in token)
      token = (token as { tokenSiop: unknown }).tokenSiop;
    if (
      typeof token !== "string" ||
      token.length < 20 ||
      token.length > 12000 ||
      !/^[A-Za-z0-9._~+\/=-]+$/.test(token)
    )
      throw new Error("O login SIOP não retornou um token válido. Confira o acesso do usuário.");
    return token;
  }
  if (!config.siopToken) throw new Error("Informe CPF e senha ou token SIOP nas configurações.");
  return config.siopToken;
}
export function siopClassification(programacao: unknown, dotacao: unknown) {
  const p = String(programacao || "").split("."),
    d = String(dotacao || "").split(".");
  const nature = d.length === 5 && /^\d{4}(?:\d{4})?$/.test(d[3]) ? d[3] : "";
  return {
    budgetUnit: p.length === 7 && /^\d{5}$/.test(p[1]) ? p[1] : "",
    actionCode: p.length === 7 && /^[A-Z0-9]{4}$/i.test(p[5]) ? p[5].toUpperCase() : "",
    rp: d.length === 5 && /^\d$/.test(d[4]) ? `RP${d[4]}` : "",
    expenseGroup: nature ? nature[1] : "",
    applicationMode: nature ? nature.slice(2, 4) : "",
  };
}
const siopTokenNotReady = (value: Obj) =>
  Array.isArray(value?.errors) &&
  value.errors.some((error: Obj) =>
    /token used before issued|token (?:is )?not active|not valid before|\bnbf\b/i.test(
      String(error?.message || ""),
    ),
  );

export type SiopSemanticFailureCode='SIOP_TOKEN_NOT_READY'|'SIOP_GRAPHQL_ERROR'|'SIOP_INVALID_RESPONSE'|'SIOP_SCOPE_MISMATCH';
export class SiopSemanticError extends Error {
  constructor(readonly failureCode:SiopSemanticFailureCode,message:string){super(message);this.name='SiopSemanticError';}
}

const siopItemsUrl = "https://www.siop.planejamento.gov.br/modulo/impositivo/itens/api";

/** Lightweight, read-only probe for the authorized author and year. */
export async function testSiopItemsConnection(
  config: Pick<MonitorConfig, "year" | "authorCode" | "siopCpf" | "siopPassword" | "siopToken">,
): Promise<boolean> {
  const token = await siopAccessToken(config);
  const query = `{itens(filtro:{exercicio:${JSON.stringify(String(config.year))},autor:${JSON.stringify(config.authorCode)}}){classificacao{autor exercicio}}}`;
  const result = await json(siopItemsUrl, {
    method: "POST",
    redirect: "error",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  return (result?.errors === undefined || (Array.isArray(result.errors) && !result.errors.length)) &&
    Array.isArray(result?.data?.itens) && result.data.itens.every((item: Obj) => {
      const { autor, exercicio } = item?.classificacao ?? {};
      return String(exercicio) === String(config.year) &&
        /^\d{1,4}$/.test(String(autor)) && String(autor).padStart(4, "0") === config.authorCode;
    });
}

export async function siop(
  config: MonitorConfig,
  wait: (milliseconds: number) => Promise<void> = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
): Promise<AmendmentRow[]> {
  let token = await siopAccessToken(config);
  if (!config.authorCode) throw new Error("Informe o código do autor nas configurações.");
  const query = `{itens(filtro:{exercicio:${JSON.stringify(String(config.year))},autor:${JSON.stringify(config.authorCode)}}){classificacao{programacao emenda exercicio autor dotacao} valor{dotacao} detalhamento{classificacao{beneficiario} valor{beneficiario empenhado impedimento} metadados{prioridade}}}}`;
  const fetchItems = (accessToken: string) =>
    json(siopItemsUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
  // The items service may alternate HTTP 401 and GraphQL "before issued" for the
  // same freshly issued token. Poll it every five seconds for at most 30 seconds,
  // stopping as soon as it works. A persistent 401 permits one immediate new login.
  const delays = Array(6).fill(5000) as number[];
  let result: Obj | undefined;
  for (let session = 0; session < 2; session++) {
    const retryCount = session === 0 ? delays.length : 0;
    for (let attempt = 0; attempt <= retryCount; attempt++) {
      if (attempt) await wait(delays[attempt - 1]);
      let response: Obj;
      try {
        response = await fetchItems(token);
      } catch (error) {
        if ((error as { httpStatus?: number })?.httpStatus !== 401 || !config.siopCpf || !config.siopPassword)
          throw error;
        if (attempt < retryCount) continue;
        if (session === 1) throw error;
        result = undefined;
        break;
      }
      result = response;
      if (!siopTokenNotReady(response)) break;
      if (attempt === retryCount)
        throw new SiopSemanticError('SIOP_TOKEN_NOT_READY',
          "SIOP ainda não aceitou o token recém-emitido por diferença de horário entre os serviços. Tente atualizar novamente em alguns segundos.",
        );
    }
    if (result !== undefined) break;
    token = await siopAccessToken(config);
  }
  if (result === undefined) throw new Error('SIOP não retornou uma resposta após a renovação da sessão.');
  if (result?.errors?.length)
    throw new SiopSemanticError('SIOP_GRAPHQL_ERROR',
      "SIOP recusou a consulta. Confira o token, a permissão do usuário e o código do autor.",
    );
  if (!Array.isArray(result?.data?.itens))
    throw new SiopSemanticError('SIOP_INVALID_RESPONSE',"SIOP retornou um formato não reconhecido.");
  return result.data.itens.flatMap((item: Obj) => {
    const sourceCode = String(item.classificacao?.emenda || "");
    const amendment = /^\d{8}$/.test(sourceCode) ? `${config.year}${sourceCode}` : sourceCode;
    if (
      String(item.classificacao?.exercicio) !== String(config.year) ||
      String(item.classificacao?.autor) !== config.authorCode ||
      !new RegExp(`^${config.year}${config.authorCode}\\d{4}$`).test(amendment)
    )
      throw new SiopSemanticError('SIOP_SCOPE_MISMATCH',"SIOP retornou emenda de outro autor ou exercício.");
    const details =
      Array.isArray(item.detalhamento) && item.detalhamento.length ? item.detalhamento : [{}];
    return details.map((d: Obj) => ({
      id: `${item.classificacao?.emenda}-${item.classificacao?.programacao}-${item.classificacao?.dotacao}-${d.classificacao?.beneficiario || "total"}`,
      source: "siop" as Source,
      amendment,
      year: config.year,
      budgetProgrammingCode: String(item.classificacao?.programacao || ""),
      budgetClassificationCode: String(item.classificacao?.dotacao || ""),
      ...siopClassification(item.classificacao?.programacao, item.classificacao?.dotacao),
      beneficiary: String(d.classificacao?.beneficiario || ""),
      status: Number(d.valor?.impedimento) > 0 ? "Com impedimento" : "Orçamento / indicação",
      date: "",
      amount: money(d.valor?.beneficiario ?? item.valor?.dotacao),
      budgetAmount: money(item.valor?.dotacao),
      beneficiaryAmount: money(d.valor?.beneficiario),
      committed: money(d.valor?.empenhado),
      payment: false,
      detail: `Dotação: ${formatMoney(item.valor?.dotacao)}; empenhado: ${formatMoney(d.valor?.empenhado)}; impedimento: ${formatMoney(d.valor?.impedimento)}; prioridade: ${d.metadados?.prioridade ?? "não informada"}. Não confirma pagamento.`,
    }));
  });
}
export function changes(previous: AmendmentRow[] | null, current: AmendmentRow[]) {
  if (previous === null) return []; // First successful snapshot establishes a baseline, not new payments.
  const key = (row: AmendmentRow) => {
    const document = row.documentCode || row.detail?.match(/^Documento ([^; ]+)/)?.[1];
    return row.source === "transparencia" && row.id.startsWith("doc-") && document
      ? JSON.stringify([
          row.source,
          row.amendment,
          document,
          row.status,
          row.date,
          row.detail?.match(/espécie (.*?)\. Registro oficial/)?.[1] || "",
        ])
      : row.id;
  };
  const map = new Map(previous.map((row) => [key(row), row]));
  return current.filter((row) => {
    const before = map.get(key(row));
    return (
      !before ||
      before.status !== row.status ||
      before.amount !== row.amount ||
      before.date !== row.date
    );
  });
}

// Ad-hoc browsing is independent of the monitored client's configuration and baseline.
export async function browseAmendments(
  config: MonitorConfig,
  source: Source,
  page: number,
  all: boolean,
) {
  if (source === "transferegov") {
    const params: Record<string, string> = {
      ano_emenda_parlamentar_plano_acao: String(config.year),
      pagina: String(page),
      tamanho_da_pagina: "20",
    };
    if (!all) {
      if (config.authorCode) params.codigo_parlamentar_emenda_plano_acao = config.authorCode;
      else params.nome_parlamentar_emenda_plano_acao = config.name;
    }
    const response = await json(
      `${transferBase}/planos-acao-especiais?${new URLSearchParams(params)}`,
    );
    if (!Array.isArray(response.data)) throw new Error("Formato inesperado do Transferegov.");
    return {
      page,
      hasMore: page < response.total_pages,
      total: response.total_items,
      rows: response.data.map((p: Obj) => ({
        id: `pa-${p.id_plano_acao}`,
        source,
        amendment: String(p.numero_emenda_parlamentar_plano_acao),
        beneficiary: `${p.nome_parlamentar_emenda_plano_acao} · autor ${p.codigo_parlamentar_emenda_plano_acao}`,
        status: String(p.situacao_plano_acao),
        date: "",
        amount:
          Number(p.valor_custeio_plano_acao || 0) + Number(p.valor_investimento_plano_acao || 0),
        payment: false,
        detail: `Plano ${p.codigo_plano_acao}. Valor previsto no plano; não confirma pagamento.`,
      })),
    };
  }
  if (source === "transparencia") {
    if (!config.portalKey)
      throw new Error("Salve a chave do Portal da Transparência antes de pesquisar nesta fonte.");
    const params: Record<string, string> = { ano: String(config.year), pagina: String(page) };
    if (!all) params.nomeAutor = config.name;
    const rows = await json(
      `https://api.portaldatransparencia.gov.br/api-de-dados/emendas?${new URLSearchParams(params)}`,
      { headers: { "chave-api-dados": config.portalKey } },
    );
    if (!Array.isArray(rows)) throw new Error("Formato inesperado do Portal da Transparência.");
    return {
      page,
      hasMore: rows.length > 0,
      total: null,
      rows: rows.map((a: Obj) => ({
        id: `emenda-${a.codigoEmenda}`,
        source,
        amendment: String(a.codigoEmenda),
        beneficiary: `${a.nomeAutor} · ${a.localidadeDoGasto || ""}`,
        status: String(a.tipoEmenda),
        date: "",
        amount: money(a.valorPago),
        payment: false,
        detail: `Empenhado: ${formatMoney(a.valorEmpenhado)}; liquidado: ${formatMoney(a.valorLiquidado)}; pago: ${formatMoney(a.valorPago)}; restos pagos: ${formatMoney(a.valorRestoPago)}. Valor consolidado do exercício.`,
      })),
    };
  }
  if (all)
    throw new Error(
      "A consulta geral está disponível no Portal da Transparência e no Transferegov. Para o SIOP, escolha um autor autorizado na sua conta.",
    );
  const rows = await siop(config);
  return {
    page,
    hasMore: page * 50 < rows.length,
    total: rows.length,
    rows: rows.slice((page - 1) * 50, page * 50),
  };
}
