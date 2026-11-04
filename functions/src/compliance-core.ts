export type ComplianceStatus = 'regular' | 'not_regular' | 'pending' | 'not_applicable' | 'unavailable' | 'not_configured' | 'invalid' | 'not_found';
export type EntityKind = 'ong' | 'municipality' | 'municipal_fund' | 'municipal_secretariat' | 'execution_unit' | 'health_establishment' | 'public_entity' | 'company' | 'unknown';
export type ReceitaData = { [key: string]: unknown; situacao_cadastral?: string | number; descricao_situacao_cadastral?: string; razao_social?: string; nome_fantasia?: string; natureza_juridica?: string; cnae_fiscal?: string | number; tipo?: string; matriz_filial?: string; municipio?: string };
export type ComplianceCheck = { area: string; status: ComplianceStatus; source: string; checkedAt: string; updatedAt?: string; pending?: string; observation: string };

export function validateCnpj(value: unknown) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length !== 14) return { valid: false, digits, reason: 'O CNPJ deve ter 14 dígitos.' };
  if (/^(\d)\1{13}$/.test(digits)) return { valid: false, digits, reason: 'CNPJ formado por dígitos repetidos.' };
  const check = (length: number) => {
    const weights = length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const total = digits.slice(0, length).split('').reduce((sum, item, index) => sum + Number(item) * weights[index], 0);
    const remainder = total % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  return check(12) === Number(digits[12]) && check(13) === Number(digits[13]) ? { valid: true, digits } : { valid: false, digits, reason: 'Dígitos verificadores inválidos.' };
}

const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
export function classifyEntity(data: ReceitaData) {
  const name = normalize(`${data.razao_social ?? ''} ${data.nome_fantasia ?? ''}`);
  const nature = normalize(data.natureza_juridica);
  const cnae = String(data.cnae_fiscal ?? '').replace(/\D/g, '');
  const type = normalize(data.tipo ?? data.matriz_filial);
  const isBranch = type.includes('FILIAL');
  const health = /^(86|87|88)/.test(cnae) || /HOSPITAL|CLINICA|UNIDADE DE SAUDE|POSTO DE SAUDE|UBS|UPA/.test(name);
  const fund = /FUNDO MUNICIPAL/.test(name);
  const secretariat = /SECRETARIA MUNICIPAL/.test(name);
  const municipality = !fund && !secretariat && (/MUNICIPIO|PREFEITURA MUNICIPAL|GOVERNO MUNICIPAL/.test(name) || (/MUNICIPAL/.test(nature) && /ADMINISTRACAO PUBLICA/.test(nature)));
  const ong = /ASSOCIACAO|FUNDACAO|ORGANIZACAO SOCIAL|INSTITUTO|OSC/.test(name) && !municipality;
  const executionUnit = /UNIDADE EXECUTORA|UNIDADE GESTORA/.test(name);
  const kind: EntityKind = fund ? 'municipal_fund' : secretariat ? 'municipal_secretariat' : executionUnit ? 'execution_unit' : municipality ? 'municipality' : health ? 'health_establishment' : ong ? 'ong' : /AUTARQUIA|FUNDACAO PUBLICA|PUBLICA/.test(nature) ? 'public_entity' : 'company';
  const labels: Record<EntityKind, string> = { ong: 'Organização da sociedade civil / ONG', municipality: 'Município / prefeitura', municipal_fund: 'Fundo municipal', municipal_secretariat: 'Secretaria municipal', execution_unit: 'Unidade executora / gestora', health_establishment: 'Estabelecimento de saúde', public_entity: 'Entidade pública', company: 'Pessoa jurídica privada', unknown: 'Entidade não classificada' };
  return { kind, label: labels[kind], isMatrix: !isBranch, isBranch, hasHealthEstablishment: health, municipalityName: String(data.municipio ?? '').trim() || undefined, notes: [isBranch ? 'CNPJ de filial: confirmar vínculos da matriz e do estabelecimento.' : 'Confirmar a unidade responsável e o papel do CNPJ no programa.'].concat(fund ? ['Fundo municipal não é sinônimo de prefeitura.'] : []) };
}

export function buildComplianceMatrix(input: { cnpj: string; checkedAt?: string; receita?: ReceitaData; sourceConfigured?: Record<string, boolean> }) {
  const checkedAt = input.checkedAt || new Date().toISOString();
  const validation = validateCnpj(input.cnpj);
  if (!validation.valid) return { cnpj: validation.digits, validation, classification: null, checks: [{ area: 'Receita Federal', status: 'invalid' as const, source: 'Validação local do CNPJ', checkedAt, observation: validation.reason || 'CNPJ inválido.' }] };
  const classification = input.receita ? classifyEntity(input.receita) : null;
  const situation = String(input.receita?.situacao_cadastral ?? '').toUpperCase();
  const entity = input.receita ? {
    legalName: String(input.receita.razao_social ?? '').trim(),
    tradeName: String(input.receita.nome_fantasia ?? '').trim(),
    registrationStatus: String(input.receita.descricao_situacao_cadastral ?? input.receita.situacao_cadastral ?? '').trim(),
    legalNature: String(input.receita.natureza_juridica ?? '').trim(),
    municipality: String(input.receita.municipio ?? '').trim(),
  } : null;
  const checks: ComplianceCheck[] = [{ area: 'Receita Federal', status: input.receita ? (situation.includes('ATIVA') || situation === '2' ? 'regular' : 'not_regular') : 'not_configured', source: input.receita ? 'Receita Federal (dados básicos)' : 'Fonte Receita Federal não configurada', checkedAt, updatedAt: String(input.receita?.updated_at ?? '') || undefined, observation: input.receita ? `Cadastro encontrado; situação cadastral: ${input.receita.descricao_situacao_cadastral || input.receita.situacao_cadastral}. Isso não comprova habilitação em programas.` : 'Configure uma fonte oficial no backend.' }];
  const add = (area: string, source: string, observation: string, applicable = true) => checks.push({ area, status: !applicable ? 'not_applicable' : input.sourceConfigured?.[area] ? 'pending' : 'not_configured', source, checkedAt, pending: applicable && !input.sourceConfigured?.[area] ? 'Integração não configurada.' : applicable ? 'Consulta específica ainda pendente.' : undefined, observation });
  const kind = classification?.kind;
  const beneficiaryPending = kind === 'municipal_fund'
    ? 'Confirmar conselho, plano e habilitação no programa específico.'
    : kind === 'ong'
      ? 'Confirmar cadastro, certidões e habilitação no programa específico.'
      : kind === 'municipality'
        ? 'Confirmar regularidade fiscal, plano de trabalho e habilitação no programa específico.'
        : 'Confirmar os requisitos e a habilitação no programa específico.';
  add('MDS / SUAS', 'CadSUAS, CNEAS, CMAS, CEBAS e FNAS', 'Cadastro, regularidade e habilitação devem ser verificadas separadamente.', !kind || ['ong', 'municipality', 'municipal_fund', 'municipal_secretariat', 'public_entity'].includes(kind));
  add('CNES', 'Cadastro Nacional de Estabelecimentos de Saúde', 'CNES só se aplica quando há estabelecimento de saúde.', Boolean(classification?.hasHealthEstablishment));
  add('CAUC', 'CAUC / STN', 'Regularidade fiscal não equivale à habilitação de programa específico.');
  add('Transferegov', 'Transferegov.br', 'Verificar instrumento, proponente, plano de trabalho e pendências específicas.');
  add('Transparência: CEIS/CNEP/CEPIM', 'Portal da Transparência', 'Consultar listas de sanções com escopo e data próprios.');
  return { cnpj: validation.digits, validation, entity, classification, beneficiaryPending, checks, universalEligibility: false, disclaimer: 'Não existe status universal de habilitação; cada programa possui requisitos e evidências próprios.' };
}
