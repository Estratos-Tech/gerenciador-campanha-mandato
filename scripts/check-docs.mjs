import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';

const root = process.cwd();
const ignoredDirectories = new Set(['.git', '.local', 'work', 'node_modules', 'firebase-dist']);
const requiredDocuments = [
  '.gitbook.yaml',
  'docs/README.md',
  'docs/SUMMARY.md',
  'docs/architecture.md',
  'docs/domain-model.md',
  'docs/security-model.md',
  'docs/integrations.md',
  'docs/operations.md',
  'docs/testing.md',
  'docs/validation-log.md',
  'docs/adr/README.md',
];

function markdownFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) return [];
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return markdownFiles(path);
    return extname(entry.name) === '.md' ? [path] : [];
  });
}

const errors = [];

for (const document of requiredDocuments) {
  if (!existsSync(resolve(root, document))) {
    errors.push(`Documento canônico ausente: ${document}`);
  }
}

const gitBookConfigurationPath = resolve(root, '.gitbook.yaml');
if (existsSync(gitBookConfigurationPath)) {
  const gitBookConfiguration = readFileSync(gitBookConfigurationPath, 'utf8');
  if (!/^root:\s*\.\/docs\s*$/m.test(gitBookConfiguration)) {
    errors.push('.gitbook.yaml: a raiz do conteúdo deve ser ./docs');
  }
  if (!/^\s*readme:\s*README\.md\s*$/m.test(gitBookConfiguration)) {
    errors.push('.gitbook.yaml: a página inicial deve ser README.md');
  }
  if (!/^\s*summary:\s*SUMMARY\.md\s*$/m.test(gitBookConfiguration)) {
    errors.push('.gitbook.yaml: a navegação deve usar SUMMARY.md');
  }
}

const docsRoot = resolve(root, 'docs');
const summaryPath = resolve(docsRoot, 'SUMMARY.md');
if (existsSync(summaryPath)) {
  const summary = readFileSync(summaryPath, 'utf8');
  const navigationTargets = new Set(
    [...summary.matchAll(/\[[^\]]*\]\(([^)]+\.md)(?:#[^)]+)?\)/g)].map((match) =>
      resolve(docsRoot, match[1]),
    ),
  );
  for (const file of markdownFiles(docsRoot)) {
    if (file === summaryPath) continue;
    if (!navigationTargets.has(file)) {
      errors.push(`docs/SUMMARY.md: documento ausente da navegação: ${file.slice(docsRoot.length + 1)}`);
    }
  }
}

for (const file of markdownFiles(root)) {
  const content = readFileSync(file, 'utf8');
  for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const target = match[1].trim().replace(/^<|>$/g, '');
    if (!target || /^(?:https?:|mailto:|#)/i.test(target)) continue;
    const localPath = target.split('#', 1)[0];
    if (!existsSync(resolve(dirname(file), localPath))) {
      errors.push(`${file.slice(root.length + 1)}: link local inexistente: ${target}`);
    }
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Documentação válida: documentos canônicos presentes e links locais íntegros.');
}
