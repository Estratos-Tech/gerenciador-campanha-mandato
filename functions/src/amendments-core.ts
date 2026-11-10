import {isPaymentDocument} from './amendment-payments';
// Read-only government adapters. Never treat an issued bank order as a credited deposit.
export type Source = 'transparencia' | 'transferegov' | 'siop' | 'coletivas';
export type MonitorConfig = { name: string; year: number; authorCode: string; portalKey?: string; siopToken?: string; siopCpf?: string; siopPassword?: string; enabled: boolean; monitorAllYears?: boolean };
export type AmendmentRow = { id: string; source: Source; amendment: string; beneficiary: string; status: string; date: string; amount: number | null; payment: boolean; detail: string; year?:number; rp?:string; budgetUnit?:string; actionCode?:string; documentCode?:string; budgetAmount?:number|null; beneficiaryAmount?:number|null; committed?:number|null; coverageStatus?:'partial'; coverageMessage?:string };
type Obj = Record<string, any>;
export const normalize = (s: unknown) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
// Search names differ across official catalogs; identity is still enforced by budget code.
export function portalAuthorName(c: MonitorConfig): string {
  return c.authorCode ? c.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/^(?:dr\.?|dra\.?|doutor|doutora)\s+/i,'').toUpperCase().trim() : c.name;
}
export function portalBelongs(c: MonitorConfig, row: Obj): boolean {
  return c.authorCode ? new RegExp(`^${c.year}${c.authorCode}\\d{4}$`).test(String(row.codigoEmenda||'')) : normalize(row.nomeAutor)===normalize(c.name);
}
export function money(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).includes(',') ? String(v).replace(/\./g, '').replace(',', '.') : v);
  return Number.isFinite(n) ? n : null;
}
// Keep this instance below the Portal's published daytime request ceiling.
// A shared per-client date cache additionally avoids repeating large scans.
const portalSlots=new Map<string,number>();
const blockedPortalKeys=new Map<string,number>();
export async function json(url: string, init: RequestInit = {}): Promise<any> {
  if(new URL(url).hostname==='api.portaldatransparencia.gov.br'){
    const key=new Headers(init.headers).get('chave-api-dados');
    if(key){if((blockedPortalKeys.get(key)||0)>Date.now())throw new Error('Portal da Transparência: chave bloqueada por limite de consultas. Siga o e-mail de desbloqueio do Portal.');const now=Date.now(),slot=Math.max(now,portalSlots.get(key)||0);portalSlots.set(key,slot+1000);if(slot>now)await new Promise(resolve=>setTimeout(resolve,slot-now));}
  }
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`Fonte respondeu HTTP ${response.status}${[401,403].includes(response.status) ? ': verifique a credencial e as permissões.' : '.'}`);
  if(new URL(url).hostname==='api.portaldatransparencia.gov.br'&&response.headers?.get('content-type')?.includes('text/plain')){
    const body=await response.text();
    if(/bloqueado/i.test(body)&&/limite de acesso/i.test(body)){
      const key=new Headers(init.headers).get('chave-api-dados');if(key)blockedPortalKeys.set(key,Date.now()+300000);
      throw new Error('Portal da Transparência: chave bloqueada por limite de consultas. Siga o e-mail de desbloqueio do Portal.');
    }
    try{return JSON.parse(body);}catch{throw new Error('A fonte não retornou JSON válido.');}
  }
  try { return await response.json(); } catch { throw new Error('A fonte não retornou JSON válido.'); }
}
const transferBase = 'https://api-publica.transferegov.gestao.gov.br/especiais';
export async function transferPages(path: string, params: Record<string, string>): Promise<Obj[]> {
  const all: Obj[] = [];
  for (let page = 1; page <= 100; page++) {
    const result = await json(`${transferBase}/${path}?${new URLSearchParams({ ...params, pagina: String(page), tamanho_da_pagina: '200' })}`);
    if (!Array.isArray(result.data) || !Number.isInteger(result.total_pages)) throw new Error('Formato inesperado do Transferegov.');
    all.push(...result.data);
    if (page >= result.total_pages) return all;
  }
  throw new Error('Consulta excedeu 100 páginas. Restrinja o parlamentar/ano; nenhum resultado parcial foi gravado.');
}
export async function transferegov(config: MonitorConfig, planId?: string): Promise<AmendmentRow[]> {
  const plans = await transferPages('planos-acao-especiais', planId ? {id_plano_acao: planId} : { ano_emenda_parlamentar_plano_acao: String(config.year), ...(config.authorCode ? { codigo_parlamentar_emenda_plano_acao: config.authorCode } : { nome_parlamentar_emenda_plano_acao: config.name }) });
  const rows: AmendmentRow[] = [];
  for (const p of plans) {
    if (!planId && !config.authorCode && normalize(p.nome_parlamentar_emenda_plano_acao) !== normalize(config.name)) continue;
    const ben = p.id_beneficiario ? await transferPages('beneficiarios-especiais', { id_beneficiario: String(p.id_beneficiario) }) : [];
    const beneficiary = String(ben[0]?.nome_beneficiario || ben[0]?.nome_beneficiario_especial || p.id_beneficiario || '');
    rows.push({ id: `pa-${p.id_plano_acao}`, source: 'transferegov', amendment: String(p.numero_emenda_parlamentar_plano_acao), beneficiary, status: String(p.situacao_plano_acao), date: '', amount: Number(p.valor_custeio_plano_acao || 0) + Number(p.valor_investimento_plano_acao || 0), payment: false, detail: `Plano ${p.codigo_plano_acao}; autor ${p.nome_parlamentar_emenda_plano_acao} (${p.codigo_parlamentar_emenda_plano_acao}). Valor do plano, não pagamento.` });
    for (const e of await transferPages('empenhos-especiais', { id_plano_acao: String(p.id_plano_acao) })) {
      for (const d of await transferPages('documentos-habeis-especiais', { id_empenho: String(e.id_empenho) })) {
        for (const o of await transferPages('ordens-pagamentos-ordens-bancarias-especiais', { id_dh: String(d.id_dh) })) {
          rows.push({ id: `ob-${o.id_op_ob}`, source: 'transferegov', amendment: String(p.numero_emenda_parlamentar_plano_acao), beneficiary, status: String(o.descricao_situacao_op || 'Situação não informada'), date: String(o.data_situacao_op || o.data_emissao_ob || ''), amount: null, payment: false, detail: `${o.numero_ordem_bancaria || o.numero_ordem_pagamento || ''}. Documento hábil ${d.numero_documento_habil}; valor do DH: ${d.valor_dh}. Não confirma crédito bancário nem valor individual da OB.` });
        }
      }
    }
  }
  return rows;
}
export async function transparencia(config: MonitorConfig): Promise<AmendmentRow[]> {
  if (!config.portalKey) throw new Error('Informe a chave do Portal da Transparência nas configurações.');
  const headers = { 'chave-api-dados': config.portalKey };
  async function pages(path: string, params: Record<string,string>) {
    const out: Obj[] = [];
    for (let page=1;page<=100;page++) {
      const result = await json(`https://api.portaldatransparencia.gov.br/api-de-dados/${path}?${new URLSearchParams({...params,pagina:String(page)})}`, { headers });
      if (!Array.isArray(result)) throw new Error('Formato inesperado do Portal da Transparência.');
      if (!result.length) return out;
      out.push(...result);
    }
    throw new Error('Consulta excedeu 100 páginas; nenhum resultado parcial foi gravado.');
  }
  const amendments = await pages('emendas', { nomeAutor: portalAuthorName(config), ano: String(config.year) });
  const rows: AmendmentRow[] = [];
  for (const a of amendments) {
    if (!portalBelongs(config,a)) continue;
    rows.push({ id: `emenda-${a.codigoEmenda}`, source: 'transparencia', amendment: String(a.codigoEmenda), beneficiary: String(a.localidadeDoGasto || ''), status: String(a.tipoEmenda || 'Emenda'), date: '', amount: money(a.valorPago), payment: false, detail: `Empenhado: ${a.valorEmpenhado}; liquidado: ${a.valorLiquidado}; pago no exercício: ${a.valorPago}; restos pagos: ${a.valorRestoPago}. Valores consolidados, não somar com documentos.` });
    for (const d of await pages(`emendas/documentos/${encodeURIComponent(a.codigoEmenda)}`, {})) {
      rows.push({ id: `doc-${a.codigoEmenda}-${d.codigoDocumento}-${normalize(d.fase)}-${normalize(d.data)}-${normalize(d.especieTipo)}`, source: 'transparencia', amendment: String(a.codigoEmenda), documentCode:String(d.codigoDocumento),beneficiary: String(a.localidadeDoGasto || ''), status: String(d.fase || ''), date: String(d.data || ''), amount: null, payment: isPaymentDocument(d), detail: `Documento ${d.codigoDocumento}; espécie ${d.especieTipo || ''}. Registro oficial; não é consulta ao saldo bancário.` });
    }
  }
  return [...new Map(rows.map(row=>[row.id,row])).values()];
}
export function siopCredentials(values: Record<string, unknown>, old: Partial<MonitorConfig>): Partial<MonitorConfig> {
  if (values.clear_siopLogin === true) return {siopCpf:'',siopPassword:''};
  for (const key of ['siopCpf','siopPassword']) {
    if (values[key] !== undefined && (typeof values[key] !== 'string' || String(values[key]).length > 256)) throw new Error('Credencial SIOP inválida.');
  }
  const cpf = String(values.siopCpf || '').replace(/[.\-\s]/g,'') || old.siopCpf || '';
  const password = String(values.siopPassword || '') || old.siopPassword || '';
  if ((cpf || password) && (!/^\d{11}$/.test(cpf) || !password)) throw new Error('Informe CPF e senha do SIOP juntos.');
  if (old.siopCpf && cpf !== old.siopCpf && !values.siopPassword) throw new Error('Ao trocar o CPF, informe também a senha correspondente.');
  return {siopCpf:cpf,siopPassword:password};
}
export async function siopAccessToken(config: Partial<MonitorConfig>): Promise<string> {
  // A fresh session for each query avoids stale tokens and cross-tenant token caches.
  if (config.siopCpf && config.siopPassword) {
    let response: Response;
    try {
      response = await fetch('https://www.siop.planejamento.gov.br/modulo/login/rest/login', {
        method:'POST', redirect:'error', signal:AbortSignal.timeout(25000),
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({cpf:config.siopCpf.replace(/\D/g,'').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'),senha:config.siopPassword})
      });
    } catch { throw new Error('Não foi possível conectar ao login SIOP. Tente novamente mais tarde.'); }
    if (!response.ok) throw new Error(`Login SIOP respondeu HTTP ${response.status}. Confira CPF, senha e acesso do usuário ao SIOP.`);
    const text = (await response.text()).trim();
    let token: unknown;
    try { token = JSON.parse(text); } catch { token = text; }
    if (token && typeof token === 'object' && 'tokenSiop' in token) token = (token as {tokenSiop:unknown}).tokenSiop;
    if (typeof token !== 'string' || token.length < 20 || token.length > 12000 || !/^[A-Za-z0-9._~+\/=-]+$/.test(token)) throw new Error('O login SIOP não retornou um token válido. Confira o acesso do usuário.');
    return token;
  }
  if (!config.siopToken) throw new Error('Informe CPF e senha ou token SIOP nas configurações.');
  return config.siopToken;
}
export function siopClassification(programacao:unknown,dotacao:unknown) {
  const p=String(programacao||'').split('.'),d=String(dotacao||'').split('.');
  return {budgetUnit:p.length===7&&/^\d{5}$/.test(p[1])?p[1]:'',actionCode:p.length===7&&/^[A-Z0-9]{4}$/i.test(p[5])?p[5].toUpperCase():'',rp:d.length===5&&/^\d$/.test(d[4])?`RP${d[4]}`:''};
}
export async function siop(config: MonitorConfig): Promise<AmendmentRow[]> {
  const token = await siopAccessToken(config);
  if (!config.authorCode) throw new Error('Informe o código do autor nas configurações.');
  const query = `{itens(filtro:{exercicio:${JSON.stringify(String(config.year))},autor:${JSON.stringify(config.authorCode)}}){classificacao{programacao emenda exercicio autor dotacao} valor{dotacao} detalhamento{classificacao{beneficiario} valor{beneficiario empenhado impedimento} metadados{prioridade}}}}`;
  const result = await json('https://www.siop.planejamento.gov.br/modulo/impositivo/itens/api', { method:'POST', headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({query}) });
  if (result.errors?.length) throw new Error('SIOP recusou a consulta. Confira o token, a permissão do usuário e o código do autor.');
  if (!Array.isArray(result.data?.itens)) throw new Error('SIOP retornou um formato não reconhecido.');
  return result.data.itens.flatMap((item: Obj) => {
    const sourceCode = String(item.classificacao?.emenda || '');
    const amendment = /^\d{8}$/.test(sourceCode) ? `${config.year}${sourceCode}` : sourceCode;
    if (String(item.classificacao?.exercicio) !== String(config.year) || String(item.classificacao?.autor) !== config.authorCode || !new RegExp(`^${config.year}${config.authorCode}\\d{4}$`).test(amendment)) throw new Error('SIOP retornou emenda de outro autor ou exercício.');
    const details = Array.isArray(item.detalhamento) && item.detalhamento.length ? item.detalhamento : [{}];
    return details.map((d: Obj) => ({ id: `${item.classificacao?.emenda}-${item.classificacao?.programacao}-${item.classificacao?.dotacao}-${d.classificacao?.beneficiario || 'total'}`, source:'siop' as Source, amendment, year:config.year,...siopClassification(item.classificacao?.programacao,item.classificacao?.dotacao), beneficiary:String(d.classificacao?.beneficiario || ''), status: Number(d.valor?.impedimento) > 0 ? 'Com impedimento' : 'Orçamento / indicação', date:'', amount:money(d.valor?.beneficiario ?? item.valor?.dotacao),budgetAmount:money(item.valor?.dotacao),beneficiaryAmount:money(d.valor?.beneficiario),committed:money(d.valor?.empenhado), payment:false, detail:`Dotação: ${item.valor?.dotacao ?? 'não informada'}; empenhado: ${d.valor?.empenhado ?? 'não informado'}; impedimento: ${d.valor?.impedimento ?? 'não informado'}; prioridade: ${d.metadados?.prioridade ?? 'não informada'}. Não confirma pagamento.` }));
  });
}
export function changes(previous: AmendmentRow[] | null, current: AmendmentRow[]) {
  if (previous === null) return []; // First successful snapshot establishes a baseline, not new payments.
  const key=(row:AmendmentRow)=>{
    const document=row.documentCode||row.detail?.match(/^Documento ([^; ]+)/)?.[1];
    return row.source==='transparencia'&&row.id.startsWith('doc-')&&document?JSON.stringify([row.source,row.amendment,document,row.status,row.date,row.detail?.match(/espécie (.*?)\. Registro oficial/)?.[1]||'']):row.id;
  };
  const map = new Map(previous.map(row => [key(row),row]));
  return current.filter(row => {
    const before=map.get(key(row));
    return !before || before.status!==row.status || before.amount!==row.amount || before.date!==row.date;
  });
}

// Ad-hoc browsing is independent of the monitored client's configuration and baseline.
export async function browseAmendments(config: MonitorConfig, source: Source, page: number, all: boolean) {
  if(source==='transferegov') {
    const params:Record<string,string>={ano_emenda_parlamentar_plano_acao:String(config.year),pagina:String(page),tamanho_da_pagina:'20'};
    if(!all){if(config.authorCode)params.codigo_parlamentar_emenda_plano_acao=config.authorCode;else params.nome_parlamentar_emenda_plano_acao=config.name;}
    const response=await json(`${transferBase}/planos-acao-especiais?${new URLSearchParams(params)}`);
    if(!Array.isArray(response.data))throw new Error('Formato inesperado do Transferegov.');
    return {page,hasMore:page<response.total_pages,total:response.total_items,rows:response.data.map((p:Obj)=>({id:`pa-${p.id_plano_acao}`,source,amendment:String(p.numero_emenda_parlamentar_plano_acao),beneficiary:`${p.nome_parlamentar_emenda_plano_acao} · autor ${p.codigo_parlamentar_emenda_plano_acao}`,status:String(p.situacao_plano_acao),date:'',amount:Number(p.valor_custeio_plano_acao||0)+Number(p.valor_investimento_plano_acao||0),payment:false,detail:`Plano ${p.codigo_plano_acao}. Valor previsto no plano; não confirma pagamento.`}))};
  }
  if(source==='transparencia') {
    if(!config.portalKey)throw new Error('Salve a chave do Portal da Transparência antes de pesquisar nesta fonte.');
    const params:Record<string,string>={ano:String(config.year),pagina:String(page)};if(!all)params.nomeAutor=config.name;
    const rows=await json(`https://api.portaldatransparencia.gov.br/api-de-dados/emendas?${new URLSearchParams(params)}`,{headers:{'chave-api-dados':config.portalKey}});
    if(!Array.isArray(rows))throw new Error('Formato inesperado do Portal da Transparência.');
    return {page,hasMore:rows.length>0,total:null,rows:rows.map((a:Obj)=>({id:`emenda-${a.codigoEmenda}`,source,amendment:String(a.codigoEmenda),beneficiary:`${a.nomeAutor} · ${a.localidadeDoGasto||''}`,status:String(a.tipoEmenda),date:'',amount:money(a.valorPago),payment:false,detail:`Empenhado: ${a.valorEmpenhado}; liquidado: ${a.valorLiquidado}; pago: ${a.valorPago}; restos pagos: ${a.valorRestoPago}. Valor consolidado do exercício.`}))};
  }
  if(all)throw new Error('A consulta geral está disponível no Portal da Transparência e no Transferegov. Para o SIOP, escolha um autor autorizado na sua conta.');
  const rows=await siop(config);return {page,hasMore:page*50<rows.length,total:rows.length,rows:rows.slice((page-1)*50,page*50)};
}
