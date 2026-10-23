import {describeBbCode} from './bb-error-codes';
import { request } from 'node:https';
import { createHash } from 'node:crypto';

// Endpoints fixos publicados pelo BB; nunca aceitar URLs vindas do cliente.
export const BB_TEST_API =
  'https://pagamentos-lote.mtls.api.hm.bb.com.br/v1';
export const BB_PRODUCTION_API = 'https://pagamentos-lote.mtls.api.bb.com.br/v1';
export const BB_PRODUCTION_OAUTH = 'https://oauth.bb.com.br/oauth/token';
export const BB_TEST_OAUTH = 'https://oauth.hm.bb.com.br/oauth/token';
export const BB_SCOPES = [
  'pagamentos-lote.transferencias-pix-requisicao',
  'pagamentos-lote.transferencias-pix-info',
  'pagamentos-lote.lotes-requisicao',
  'pagamentos-lote.lotes-info',
  'pagamentos-lote.pix-info',
].join(' ');

export type JsonObject = Record<string, unknown>;
export type PixKeyType = 'phone' | 'email' | 'cpfCnpj' | 'random' | 'account';
export interface SandboxPayment {
  keyType: PixKeyType;
  key: string;
  amountCents: number;
}
export interface BbSandboxConfig {
  clientId: string;
  clientSecret: string;
  appKey: string;
  pfxBase64?: string;
  passphrase?: string;
}

// Dados fictícios publicados pelo BB em Especificações e testes.
export const BB_TEST_PAYER = {
  numeroContrato: 731030,
  agenciaDebito: 1607,
  contaCorrenteDebito: 99738672,
  digitoVerificadorContaCorrente: 'X',
  tipoPagamento: 128,
};
const testKeys: Record<PixKeyType, string[]> = {
  account: ['bb-4267-1704959-8'],
  phone: ['11985732102'],
  email: ['hmtestes2@bb.com.br', 'testqrcode01@bb.com.br'],
  cpfCnpj: ['92037500000116', '28779295827'],
  random: [
    '9e881f18-cc66-4fc7-8f2c-a795dbb2bfc1',
    'd14d32de-b3b9-4c31-9f89-8df2cec92c50',
  ],
};

export function parseBankJson(text: string): unknown {
  // Os identificadores bancários têm até 17 dígitos: preservar antes do JSON.parse.
  return JSON.parse(
    text.replace(
      /"(?:\\.|[^"\\])*"|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
      (token: string, number: string | undefined) =>
        number &&
        /^-?\d+$/.test(number) &&
        !Number.isSafeInteger(Number(number))
          ? `"${number}"`
          : token,
    ),
  );
}

export function object(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}

export function scalarText(value: unknown) {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : '';
}

export class BbError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly httpStatus?: number,
    public readonly bankCode?: string,
  ) {
    super(message);
  }
}

export function validatePayments(value: unknown, expenseSimulation = false): SandboxPayment[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 320)
    throw new BbError(
      'invalid-argument',
      'O lote deve conter de 1 a 320 transferências.',
    );
  const seen = new Set<string>();
  return value.map((input) => {
    const row = object(input);
    const keyType = scalarText(row.keyType) as PixKeyType;
    const key = typeof row.key === 'string' ? row.key.trim() : '';
    if (!Object.hasOwn(testKeys, keyType) || !testKeys[keyType].includes(key))
      throw new BbError(
        'invalid-argument',
        'No sandbox, utilize somente as chaves fictícias fornecidas pelo BB.',
      );
    const amountCents = row.amountCents;
    if (
      typeof amountCents !== 'number' ||
      !Number.isSafeInteger(amountCents) ||
      amountCents < 1 ||
      amountCents > 99999999999
    )
      throw new BbError(
        'invalid-argument',
        'Informe um valor positivo em centavos, com até 11 dígitos.',
      );
    const signature = `${keyType}:${key}`;
    if (seen.has(signature) && !(expenseSimulation && keyType === 'account'))
      throw new BbError(
        'invalid-argument',
        'Há uma chave Pix repetida no lote.',
      );
    seen.add(signature);
    return { keyType, key, amountCents };
  });
}

export function brazilDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (name: string) =>
    parts.find((item) => item.type === name)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function validateDate(value: unknown, now = new Date()) {
  const date = typeof value === 'string' ? value : '';
  const parsed = new Date(`${date}T12:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  )
    throw new BbError('invalid-argument', 'Informe uma data válida.');
  const today = brazilDate(now);
  const max = new Date(`${today}T12:00:00Z`);
  max.setUTCDate(max.getUTCDate() + 180);
  if (date < today || date > max.toISOString().slice(0, 10))
    throw new BbError(
      'invalid-argument',
      'A data deve estar entre hoje e os próximos 180 dias.',
    );
  return date;
}

export function buildPixPayload(
  number: number,
  date: string,
  payments: SandboxPayment[],
) {
  if (!Number.isInteger(number) || number < 1 || number > 9999999)
    throw new BbError('invalid-argument', 'Número de requisição inválido.');
  const bankDate = Number(date.split('-').reverse().join(''));
  return {
    numeroRequisicao: number,
    ...BB_TEST_PAYER,
    listaTransferencias: payments.map((payment) => {
      const common: JsonObject = {
        data: bankDate,
        valor: payment.amountCents / 100,
        descricaoPagamento: 'TESTE SANDBOX',
      };
      if (payment.keyType === 'account') {
        if (payment.key !== 'bb-4267-1704959-8')
          throw new BbError('invalid-argument', 'Conta de teste não permitida.');
        return {
          ...common,
          formaIdentificacao: 5,
          numeroCOMPE: '1',
          tipoConta: 1,
          agencia: 4267,
          conta: 1704959,
          digitoVerificadorConta: '8',
          cpf: 28779295827,
        };
      }
      if (payment.keyType === 'phone')
        return {
          ...common,
          formaIdentificacao: 1,
          dddTelefone: Number(payment.key.slice(0, 2)),
          telefone: Number(payment.key.slice(2)),
        };
      if (payment.keyType === 'email')
        return {
          ...common,
          formaIdentificacao: 2,
          email: payment.key,
        };
      if (payment.keyType === 'cpfCnpj')
        return {
          ...common,
          formaIdentificacao: 3,
          ...(payment.key.length === 11
            ? { cpf: Number(payment.key) }
            : { cnpj: payment.key }),
        };
      return {
        ...common,
        formaIdentificacao: 4,
        identificacaoAleatoria: payment.key,
      };
    }),
  };
}

export function payloadDigest(payload: unknown) {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function paymentOccurrences(payment: JsonObject): string {
  const rows = Array.isArray(payment.listaDevolucao) ? payment.listaDevolucao : [];
  return [...new Set(rows.map((row) => object(row).codigoMotivo))]
    .filter((code) => /^\d{1,6}$/.test(String(code)) && Number(code) > 0)
    .map((code) => describeBbCode(code))
    .join('; ');
}

export function missingConfiguration(config: Partial<BbSandboxConfig>) {
  return ['clientId', 'clientSecret', 'appKey', 'pfxBase64', 'passphrase'].filter(
    (key) => !String(config[key as keyof BbSandboxConfig] || '').trim(),
  );
}

export const requestStates: Record<string, string> = {
  '1': 'Dados consistentes',
  '2': 'Há lançamentos inconsistentes',
  '3': 'Todos os lançamentos inconsistentes',
  '4': 'Aguardando liberação',
  '5': 'Em processamento',
  '6': 'Requisição processada',
  '7': 'Rejeitada',
  '8': 'Preparando remessa',
  '9': 'Liberada via API',
  '10': 'Preparando remessa liberada',
};

function bankCode(body: JsonObject) {
  const errors = Array.isArray(body.errors) ? body.errors : Array.isArray(body.erros) ? body.erros : [];
  return scalarText(object(errors[0]).codigo || body.error).replace(/[^\w.-]/g, '').slice(0, 40);
}

function bankMessage(body: JsonObject, fallback: string) {
  const code = bankCode(body);
  // Não retornar corpos brutos, URLs, cabeçalhos ou credenciais do provedor.
  return code ? `${fallback} Código BB: ${code}.` : fallback;
}

export type Transport = (
  url: URL,
  options: {
    method: string;
    headers: Record<string, string>;
    body?: string;
    pfx?: Buffer;
    passphrase?: string;
  },
) => Promise<{ status: number; text: string }>;
export const httpsTransport: Transport = (url, options) =>
  new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: options.method,
        headers: options.headers,
        timeout: 20000,
        rejectUnauthorized: true,
        ...(options.pfx ? { pfx: options.pfx, passphrase: options.passphrase } : {}),
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > 2_000_000) {
            req.destroy();
            reject(
              new BbError(
                'unavailable',
                'A resposta do BB excedeu o tamanho permitido.',
              ),
            );
          } else chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode || 0,
            text: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        response.on('error', () =>
          reject(
            new BbError(
              'unavailable',
              'A conexão com o ambiente de teste foi interrompida.',
            ),
          ),
        );
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () =>
      reject(
        new BbError(
          'unavailable',
          'Não foi possível concluir a conexão HTTPS com o sandbox do BB. Consulte o lote antes de tentar novamente.',
        ),
      ),
    );
    if (options.body) req.write(options.body);
    req.end();
  });

type CachedToken = { value: string; expiresAt: number };
const tokenCache = new WeakMap<Transport, Map<string, Promise<CachedToken>>>();

export class BbSandboxClient {
  private accessToken = '';
  constructor(
    private readonly config: BbSandboxConfig,
    private readonly transport: Transport = httpsTransport,
    private readonly mode: 'sandbox' | 'production' = 'sandbox',
    private readonly payer: Omit<typeof BB_TEST_PAYER, "numeroContrato"> & { numeroContrato?: number } = BB_TEST_PAYER,
    private readonly allowCancellation = false,
  ) {}

  private scopes() { return this.allowCancellation ? `${BB_SCOPES} pagamentos-lote.cancelar-requisicao` : BB_SCOPES; }

  private tokenKey() {
    return payloadDigest({
      host: this.mode === 'production' ? BB_PRODUCTION_OAUTH : BB_TEST_OAUTH,
      clientId: this.config.clientId,
      clientSecret: this.config.clientSecret,
      scope: this.scopes(),
    });
  }

  async authenticate() {
    let cache = tokenCache.get(this.transport);
    if (!cache) {
      cache = new Map();
      tokenCache.set(this.transport, cache);
    }
    const key = this.tokenKey();
    const existing = cache.get(key);
    if (existing) {
      const token = await existing;
      if (token.expiresAt > Date.now()) {
        this.accessToken = token.value;
        return;
      }
      if (cache.get(key) === existing) cache.delete(key);
    }
    let pending = cache.get(key);
    if (!pending) {
      pending = this.requestToken();
      cache.set(key, pending);
    }
    try {
      this.accessToken = (await pending).value;
    } catch (error) {
      if (cache.get(key) === pending) cache.delete(key);
      throw error;
    }
  }

  private async requestToken(): Promise<CachedToken> {
    if (
      !this.config.clientId ||
      !this.config.clientSecret ||
      !this.config.appKey
    )
      throw new BbError(
        'failed-precondition',
        'Configure as credenciais de teste do BB no backend.',
      );
    const result = await this.transport(new URL(this.mode === 'production' ? BB_PRODUCTION_OAUTH : BB_TEST_OAUTH), {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        scope: this.scopes(),
      }).toString(),
    });
    let response: JsonObject;
    try {
      response = object(parseBankJson(result.text));
    } catch {
      throw new BbError(
        'unavailable',
        'Resposta de autenticação inválida do BB.',
      );
    }
    if (
      result.status !== 200 ||
      typeof response.access_token !== 'string' ||
      !response.access_token
    )
      throw new BbError(
        'failed-precondition',
        bankMessage(
          response,
          'O BB recusou a autenticação ou os escopos de teste.',
        ),
        result.status,
      );
    const expiresIn =
      typeof response.expires_in === 'number' &&
      Number.isFinite(response.expires_in)
        ? response.expires_in
        : 600;
    return {
      value: response.access_token,
      expiresAt:
        Date.now() + Math.max(0, Math.min(expiresIn, 86400) - 30) * 1000,
    };
  }

  async call(
    path: string,
    method = 'GET',
    body?: unknown,
  ): Promise<JsonObject> {
    if (
      !/^\/(lotes-transferencias-pix(?:\/\d{1,7}\/solicitacao)?|requisicoes\/\d{1,7}|liberar-pagamentos|cancelar-pagamentos|pix\/\d{17}(?:\/comprovante)?|proximos-numeros-requisicao)$/.test(
        path,
      )
    )
      throw new BbError('invalid-argument', 'Operação BB não permitida.');
    if(this.mode==='production'&&path==='/liberar-pagamentos')throw new BbError('failed-precondition','Libere o lote exclusivamente pelo BB Digital PJ.');
    if(path==='/cancelar-pagamentos') {
      const payments=object(body).listaPagamentos;
      if(!this.allowCancellation||method!=='POST'||!Array.isArray(payments)||payments.length!==1||!/^\d{17}$/.test(String(object(payments[0]).codigoPagamento))||typeof object(payments[0]).codigoPagamento!=='string')
        throw new BbError('invalid-argument','Cancelamento exige um único identificador de pagamento, preservado como texto.');
    }
    await this.authenticate();
    const url = new URL(`${this.mode === 'production' ? BB_PRODUCTION_API : BB_TEST_API}${path}`);
    url.searchParams.set('gw-dev-app-key', this.config.appKey);
    if (method === 'GET' && /^\/pix\/\d{17}$/.test(path)) {
      // O BB omite motivos de rejeição/devolução quando este campo não é pedido.
      url.searchParams.set('camposExtras', 'listaDevolucao');
    }
    if (method === 'GET' && path.includes('/solicitacao')) {
      url.searchParams.set('agencia', String(this.payer.agenciaDebito));
      url.searchParams.set(
        'contaCorrente',
        String(this.payer.contaCorrenteDebito),
      );
      url.searchParams.set(
        'digitoVerificador',
        this.payer.digitoVerificadorContaCorrente,
      );
    }
    const result = await this.transport(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(this.config.pfxBase64
        ? {
            pfx: Buffer.from(this.config.pfxBase64, 'base64'),
            passphrase: this.config.passphrase,
          }
        : {}),
    });
    let response: JsonObject;
    try {
      response = object(parseBankJson(result.text));
    } catch {
      throw new BbError(
        'unavailable',
        'O BB retornou uma resposta inválida. Consulte o lote para confirmar o resultado.',
      );
    }
    if (result.status === 401) {
      tokenCache.get(this.transport)?.delete(this.tokenKey());
      this.accessToken = '';
    }
    if (
      result.status === 403 &&
      response.message === 'Certificate is not allowed to call this resource method'
    )
      throw new BbError(
        'failed-precondition',
        'O BB não autorizou este certificado no ambiente de teste (HTTP 403). Verifique o cadastro da cadeia pública e a autorização da aplicação no portal BB.',
        403,
      );
    if (result.status < 200 || result.status >= 300)
      throw new BbError(
        result.status >= 500 ? 'unavailable' : 'failed-precondition',
        bankMessage(
          response,
          `O BB recusou a operação de teste (HTTP ${result.status}).`,
        ),
        result.status,
        bankCode(response),
      );
    return response;
  }
}
