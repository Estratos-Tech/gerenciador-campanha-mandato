import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const source = new URL('../firebase-dist/', import.meta.url);
const destination = new URL('../firebase-landing-dist/', import.meta.url);
const html = await readFile(new URL('index.html', source), 'utf8');
const bundles = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map((match) => match[1]);

if (!bundles.some((file) => file.endsWith('.css')) || !bundles.some((file) => file.endsWith('.js'))) {
  throw new Error('Build da landing não encontrado. Execute o build Firebase antes de empacotar.');
}

await rm(destination, { recursive: true, force: true });
const assets = new Set([
  ...bundles,
  'fonts/mandato/mandato-6.ttf',
  'fonts/mandato/Manrope-LICENSE.txt',
  'mandato-prime/simbolo-v2.png',
  'mandato-prime/compartilhar-v1.png',
  'robots.txt',
  'sitemap.xml',
]);
for (const path of assets) {
  const file = new URL(path, destination);
  await mkdir(new URL('./', file), { recursive: true });
  await copyFile(new URL(path, source), file);
}
await writeFile(new URL('index.html', destination), html.replaceAll('href="/entrar"', 'href="https://login.mandatoprime.com.br/"'));
