import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSecureContext } from 'node:tls';

// Consulta somente leitura. Nunca envia nem libera pagamentos.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { BbSandboxClient, missingConfiguration } = require('../functions/lib/bb-pix-core.js');
const tenantId = process.argv[2] || 'ulissis-lima-2026';
try {
  const contents = await readFile(resolve(root, 'functions/.secret.local'), 'utf8');
  const line = contents.split(/\r?\n/).find((value) => value.startsWith('BB_PIX_SANDBOX_CONFIG='));
  if (!line) throw new Error('Configuração local BB ausente.');
  let raw = line.slice('BB_PIX_SANDBOX_CONFIG='.length);
  if (raw.startsWith("'") && raw.endsWith("'")) raw = raw.slice(1, -1);
  const config = JSON.parse(raw).tenants?.[tenantId];
  if (!config || missingConfiguration(config).length)
    throw new Error('Credenciais ou certificado A1 ausentes para esta campanha.');
  try {
    createSecureContext({ pfx: Buffer.from(config.pfxBase64, 'base64'), passphrase: config.passphrase });
  } catch {
    throw new Error('Certificado A1 ou senha inválidos.');
  }
  await new BbSandboxClient(config).call('/proximos-numeros-requisicao');
  console.log('Conexão com o BB de TESTE validada por consulta. Nenhum pagamento enviado.');
} catch (error) {
  // Não imprimir stack, configuração ou corpos bancários que possam conter segredos.
  console.error(error instanceof SyntaxError ? 'Configuração local inválida.' : error.message);
  process.exitCode = 1;
}
