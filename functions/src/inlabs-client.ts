import { createHash } from "node:crypto";
import { readSourceBytes } from "./legislative-monitor-recovery";

const ORIGIN = "https://inlabs.in.gov.br";
const LOGIN_URL = `${ORIGIN}/logar.php`;
const INDEX_URL = `${ORIGIN}/index.php`;
const COOKIE_NAME = "inlabs_session_cookie";
const MAX_ARCHIVE_BYTES = 80_000_000;
const MAX_INDEX_BYTES = 2_000_000;
const MAX_INDEX_LIMIT_BYTES = 8_000_000;
const DEFAULT_TIMEOUT_MS = 25_000;
const AUTH_FAILURE_COOLDOWN_MS = 30_000;

export type InlabsCredentials = { email: string; password: string };
export class InlabsAccessError extends Error {
  constructor(public readonly code: 'credentials-unavailable' | 'authentication-failed', message?: string) {
    super(message || (code === 'credentials-unavailable' ? 'Credenciais INLABS indisponíveis.' : 'Autenticação INLABS falhou.'));
  }
}
export type InlabsSection = "DO1" | "DO1E";
export type InlabsArchive = {
  bytes: Buffer;
  date: string;
  section: InlabsSection;
  url: string;
  contentSha256: string;
  capturedAt: string;
};
export type InlabsIndex = {
  /** Raw HTML bytes are returned only to trusted in-process callers; never a public search result. */
  bytes: Buffer;
  date: string;
  url: string;
  contentSha256: string;
  capturedAt: string;
  contentType: "text/html" | "application/xhtml+xml";
};
export type InlabsClient = {
  readIndex(date: string): Promise<InlabsIndex>;
  readArchive(input: { date: string; section: InlabsSection }): Promise<InlabsArchive>;
  clearSession(): void;
};
export type InlabsClientOptions = {
  getCredentials: () => Promise<InlabsCredentials | undefined>;
  fetcher?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  maxBytes?: number;
  maxIndexBytes?: number;
};

function validDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function cookieFrom(response: Response, now: () => number): { value: string; expiresAt?: number } | undefined {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const values = headers.getSetCookie?.() || [response.headers.get("set-cookie") || ""];
  for (const header of values) {
    const match = header.match(new RegExp(`(?:^|[,;]\\s*)${COOKIE_NAME}=([^;\\s,]+)`));
    if (!match || /[\r\n]/.test(match[1])) continue;
    const maxAge = header.match(/(?:^|;)\s*max-age\s*=\s*(-?\d+)/i)?.[1];
    const expires = header.match(/(?:^|;)\s*expires\s*=\s*([^;]+)/i)?.[1];
    const expiresAt = maxAge !== undefined
      ? now() + Number(maxAge) * 1000
      : expires && Number.isFinite(Date.parse(expires)) ? Date.parse(expires) : undefined;
    return { value: match[1], ...(expiresAt !== undefined ? { expiresAt } : {}) };
  }
  return undefined;
}

function authRedirect(response: Response): boolean {
  if (response.status === 401 || response.status === 403) return true;
  if (![301, 302, 303, 307, 308].includes(response.status)) return false;
  const location = response.headers.get("location");
  if (!location) return false;
  try {
    const target = new URL(location, ORIGIN);
    return target.origin === ORIGIN && ["/logar.php", "/acessar.php"].includes(target.pathname);
  } catch {
    return false;
  }
}

function authChallenge(response: Response): boolean {
  // HTML 200 is ambiguous: absent editions and portal errors may use it too.
  // Renew only on explicit HTTP authentication signals; MIME validation below
  // rejects an HTML body without poisoning the session for the next section.
  return authRedirect(response);
}

function isAllowedLoginRedirect(response: Response): boolean {
  if (response.status === 200) return true;
  if (![301, 302, 303].includes(response.status)) return false;
  const location = response.headers.get("location");
  if (!location) return false;
  try {
    const target = new URL(location, ORIGIN);
    return target.origin === ORIGIN && target.pathname === "/index.php";
  } catch {
    return false;
  }
}

async function discard(response: Response) {
  try { await response.body?.cancel(); } catch { /* keep the sanitized outcome */ }
}

/** Official fixed-origin client. Credentials and the session cookie live only in this closure. */
export function createInlabsClient(options: InlabsClientOptions): InlabsClient {
  const fetcher = options.fetcher || fetch;
  const now = options.now || Date.now;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? MAX_ARCHIVE_BYTES;
  const maxIndexBytes = options.maxIndexBytes ?? MAX_INDEX_BYTES;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000 ||
      !Number.isSafeInteger(maxBytes) || maxBytes < 4 || maxBytes > MAX_ARCHIVE_BYTES ||
      !Number.isSafeInteger(maxIndexBytes) || maxIndexBytes < 1 || maxIndexBytes > MAX_INDEX_LIMIT_BYTES)
    throw new Error("Limites do cliente INLABS inválidos.");

  let session: { cookie: string; expiresAt?: number } | undefined;
  let authFlight: Promise<{ cookie: string; generation: number }> | undefined;
  let failureUntil = 0;
  let sessionGeneration = 0;

  const request = async (url: string, init: RequestInit): Promise<Response> => {
    try {
      return await fetcher(url, {
        ...init,
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      throw new Error(name === "TimeoutError" || name === "AbortError"
        ? "Tempo limite da consulta INLABS excedido."
        : "Falha de rede na consulta INLABS.");
    }
  };

  const authenticate = async (): Promise<{ cookie: string; generation: number }> => {
    if (session && (session.expiresAt === undefined || session.expiresAt > now()))
      return { cookie: `${COOKIE_NAME}=${session.cookie}`, generation: sessionGeneration };
    session = undefined;
    if (now() < failureUntil)
      throw new Error("Autenticação INLABS indisponível; aguarde antes de tentar novamente.");
    if (authFlight) return authFlight;
    const generation = sessionGeneration;
    authFlight = (async () => {
      let credentials: InlabsCredentials | undefined;
      try { credentials = await options.getCredentials(); } catch { /* do not expose provider errors */ }
      if (!credentials || typeof credentials.email !== "string" || !credentials.email.trim() ||
          typeof credentials.password !== "string" || !credentials.password) {
        failureUntil = now() + AUTH_FAILURE_COOLDOWN_MS;
        throw new InlabsAccessError('credentials-unavailable');
      }
      const body = new URLSearchParams({ email: credentials.email, password: credentials.password });
      let response: Response;
      try {
        response = await request(LOGIN_URL, {
          method: "POST",
          headers: {
            Accept: "text/html",
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          },
          body,
        });
      } catch (error) {
        failureUntil = now() + AUTH_FAILURE_COOLDOWN_MS;
        throw error;
      }
      const cookie = cookieFrom(response, now);
      if (!isAllowedLoginRedirect(response) || !response.ok && ![301, 302, 303].includes(response.status) || !cookie) {
        await discard(response);
        failureUntil = now() + AUTH_FAILURE_COOLDOWN_MS;
        throw new InlabsAccessError('authentication-failed');
      }
      await discard(response);
      if (generation !== sessionGeneration) {
        failureUntil = now() + AUTH_FAILURE_COOLDOWN_MS;
        throw new Error("Credenciais INLABS foram atualizadas durante a autenticação.");
      }
      if (cookie.expiresAt !== undefined && cookie.expiresAt <= now()) {
        failureUntil = now() + AUTH_FAILURE_COOLDOWN_MS;
        throw new InlabsAccessError('authentication-failed');
      }
      session = { cookie: cookie.value, ...(cookie.expiresAt !== undefined ? { expiresAt: cookie.expiresAt } : {}) };
      failureUntil = 0;
      return { cookie: `${COOKIE_NAME}=${cookie.value}`, generation: sessionGeneration };
    })();
    const flight = authFlight;
    try { return await flight; }
    finally { if (authFlight === flight) authFlight = undefined; }
  };

  const readIndex = async (date: string): Promise<InlabsIndex> => {
    if (!validDay(date)) throw new Error("Data do índice INLABS inválida.");
    const url = new URL(INDEX_URL);
    url.searchParams.set("p", date);
    const get = (cookie: string) => request(url.href, {
      method: "GET",
      headers: {
        Accept: "text/html, application/xhtml+xml",
        Cookie: cookie,
      },
    });
    let auth = await authenticate();
    if (auth.generation !== sessionGeneration)
      throw new Error("Sessão INLABS foi substituída durante a consulta do índice.");
    let response = await get(auth.cookie);
    if (authChallenge(response)) {
      await discard(response);
      if (session?.cookie === auth.cookie.slice(COOKIE_NAME.length + 1)) session = undefined;
      auth = await authenticate();
      if (auth.generation !== sessionGeneration)
        throw new Error("Sessão INLABS foi substituída durante a renovação do índice.");
      response = await get(auth.cookie);
      if (authChallenge(response)) {
        await discard(response);
        session = undefined;
        failureUntil = now() + AUTH_FAILURE_COOLDOWN_MS;
        throw new Error("Sessão INLABS recusada após renovação limitada do índice.");
      }
    }
    if (auth.generation !== sessionGeneration) {
      await discard(response);
      throw new Error("Sessão INLABS foi substituída durante a consulta do índice.");
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await discard(response);
      throw new Error("Redirecionamento inesperado na resposta do índice INLABS.");
    }
    if (!response.ok) {
      await discard(response);
      throw new Error("Consulta do índice INLABS indisponível.");
    }
    const mime = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
    if (mime !== "text/html" && mime !== "application/xhtml+xml") {
      await discard(response);
      throw new Error("Resposta do índice INLABS não é HTML.");
    }
    let bytes: Buffer;
    try { bytes = await readSourceBytes(response, maxIndexBytes); }
    catch (error) {
      if (error instanceof Error && /limite/i.test(error.message)) throw new Error("Índice INLABS excede o limite de tamanho.");
      throw new Error("Falha ao ler o índice INLABS.");
    }
    if (bytes.byteLength === 0) throw new Error("Índice INLABS vazio; conteúdo HTML não confirmado.");
    if (auth.generation !== sessionGeneration) {
      bytes.fill(0);
      throw new Error("Sessão INLABS foi substituída durante a leitura do índice.");
    }
    return {
      bytes,
      date,
      url: url.href,
      contentSha256: createHash("sha256").update(bytes).digest("hex"),
      capturedAt: new Date(now()).toISOString(),
      contentType: mime as InlabsIndex["contentType"],
    };
  };

  const readArchive = async ({ date, section }: { date: string; section: InlabsSection }): Promise<InlabsArchive> => {
    if (!validDay(date) || !["DO1", "DO1E"].includes(section))
      throw new Error("Data ou seção INLABS inválida.");
    const url = new URL(INDEX_URL);
    url.searchParams.set("p", date);
    url.searchParams.set("dl", `${date}-${section}.zip`);
    const get = async (cookie: string) => request(url.href, {
      method: "GET",
      headers: {
        Accept: "application/zip, application/x-zip-compressed, application/octet-stream",
        Cookie: cookie,
        origem: "736372697074",
      },
    });
    let auth = await authenticate();
    if (auth.generation !== sessionGeneration)
      throw new Error("Sessão INLABS foi substituída durante a consulta.");
    let response = await get(auth.cookie);
    if (authChallenge(response)) {
      await discard(response);
      if (session?.cookie === auth.cookie.slice(COOKIE_NAME.length + 1)) session = undefined;
      auth = await authenticate();
      if (auth.generation !== sessionGeneration)
        throw new Error("Sessão INLABS foi substituída durante a renovação.");
      response = await get(auth.cookie);
      if (authChallenge(response)) {
        const returnedHtml = response.ok && /^text\/html(?:\s*;|$)/i.test(response.headers.get("content-type") || "");
        await discard(response);
        session = undefined;
        failureUntil = now() + AUTH_FAILURE_COOLDOWN_MS;
        throw new Error(returnedHtml
          ? "Resposta INLABS continua HTML após renovação; arquivo ZIP não confirmado."
          : "Sessão INLABS recusada após renovação limitada.");
      }
    }
    if (auth.generation !== sessionGeneration) {
      await discard(response);
      throw new Error("Sessão INLABS foi substituída durante a consulta.");
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await discard(response);
      throw new Error("Redirecionamento inesperado na resposta INLABS.");
    }
    if (!response.ok) {
      await discard(response);
      throw new Error("Consulta do arquivo INLABS indisponível.");
    }
    const mime = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
    if (!new Set(["application/zip", "application/x-zip-compressed", "application/octet-stream"]).has(mime)) {
      await discard(response);
      throw new Error("Resposta INLABS não tem tipo ZIP válido.");
    }
    let bytes: Buffer;
    try { bytes = await readSourceBytes(response, maxBytes); }
    catch (error) {
      if (error instanceof Error && /limite/i.test(error.message)) throw new Error("Arquivo INLABS excede o limite de tamanho.");
      throw new Error("Falha ao ler o arquivo INLABS.");
    }
    if (bytes.byteLength < 4 || bytes.subarray(0, 4).toString("hex") !== "504b0304")
      throw new Error("Resposta INLABS não contém ZIP válido.");
    if (auth.generation !== sessionGeneration) {
      bytes.fill(0);
      throw new Error("Sessão INLABS foi substituída durante a consulta.");
    }
    const capturedAt = new Date(now()).toISOString();
    return {
      bytes,
      date,
      section,
      url: url.href,
      contentSha256: createHash("sha256").update(bytes).digest("hex"),
      capturedAt,
    };
  };

  const clearSession = () => {
    sessionGeneration++;
    session = undefined;
    authFlight = undefined;
    failureUntil = 0;
  };
  return { readIndex, readArchive, clearSession };
}
