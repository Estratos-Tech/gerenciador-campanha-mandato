import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { join, dirname, isAbsolute } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

function dpapi(action, input) {
  if (process.platform !== 'win32') return Promise.reject(Error('Proteção local indisponível; use configuração protegida do ambiente.'));
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.MANDATO_PYTHON || 'python', [fileURLToPath(new URL('./inlabs_dpapi.py', import.meta.url)), action], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks = []; let size = 0;
    const fail = () => reject(Error('Não foi possível acessar a configuração protegida do INLABS.'));
    const timer = setTimeout(() => { child.kill(); fail(); }, 15000);
    child.stdout.on('data', chunk => { size += chunk.length; if (size > 20000) child.kill(); else chunks.push(chunk); });
    child.stderr.resume(); child.stdin.on('error', () => {}); child.on('error', fail);
    child.on('close', code => { clearTimeout(timer); if (code !== 0 || size > 20000) return fail(); resolve(Buffer.concat(chunks).toString('utf8')); });
    child.stdin.end(input, 'utf8');
  });
}
export {dpapi as localDpapi};

function validate(value) {
  if (!value || typeof value.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email.trim()) || value.email.length > 254 || typeof value.password !== 'string' || !value.password || value.password.length > 1024) throw Error('Configuração INLABS indisponível ou inválida.');
  return { email: value.email.trim(), password: value.password };
}

/** Only integration configuration is persisted, encrypted for the current Windows account. */
export function createProtectedInlabsCredentials({
  file = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'MandatoPrime', 'credentials', 'inlabs.protected'),
  env = process.env,
  seal = input => dpapi('protect', input), unseal = input => dpapi('unprotect', input),
} = {}) {
  if (!isAbsolute(file)) throw Error('Local da configuração protegida inválido.');
  const hasEnv = () => Boolean(env.INLABS_EMAIL || env.INLABS_PASSWORD);
  const envValue = () => validate({ email: env.INLABS_EMAIL, password: env.INLABS_PASSWORD });
  const status = () => {
    let configured = false;
    try { configured = hasEnv() ? Boolean(envValue()) : existsSync(file); } catch { /* no fallback to an older credential */ }
    return { configured, expiresAt: null, source: hasEnv() ? 'environment' : 'protected-local-configuration' };
  };
  const clear = async () => { await unlink(file).catch(error => { if (error.code !== 'ENOENT') throw Error('Não foi possível remover a configuração protegida.'); }); };
  return {
    status,
    async configure(value) {
      if (hasEnv()) throw Error('O acesso é gerenciado pela configuração protegida do ambiente.');
      await clear();
      const credentials = validate(value);
      const encrypted = await seal(JSON.stringify(credentials));
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, encrypted, { mode: 0o600 });
      return status();
    },
    async get() {
      if (hasEnv()) return envValue();
      try { return validate(JSON.parse(await unseal(await readFile(file, 'utf8')))); }
      catch { throw Error('Configuração INLABS indisponível ou inválida.'); }
    },
    clear,
  };
}
