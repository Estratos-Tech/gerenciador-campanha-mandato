import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.env.AUDIT_DIR || "/tmp/mandato-ap-visual-audit-20261221";
const esc = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const evidence = [];
for (const dir of await readdir(root, { withFileTypes: true })) {
  if (!dir.isDirectory() || !/^AP\d+/.test(dir.name)) continue;
  try { evidence.push({ id: dir.name, ...JSON.parse(await readFile(join(root, dir.name, "evidence.json"), "utf8")) }); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}
evidence.sort((a, b) => a.id.localeCompare(b.id));
await writeFile(join(root, "summary.json"), JSON.stringify(evidence.map(item => ({
  screen: item.id, capturedAt: item.capturedAt, pairCount: item.evidence.length,
  errors: item.errors, referenceErrors: item.referenceErrors,
  variants: item.evidence.map(pair => ({
    viewport: pair.viewport, theme: pair.theme, route: pair.route, stitchId: pair.stitchId,
    referenceSha256: pair.sha256,
    horizontalOverflow: pair.implementation.scrollWidth > pair.viewport.width,
    referenceFontsLoaded: ["Inter", "Plus Jakarta Sans", "Material Symbols Outlined"].every(name => pair.reference.fonts.some(font => font.family.replaceAll('"', "") === name && font.status === "loaded")),
    landmarks: Object.fromEntries(["reference", "implementation"].map(label => [label,
      pair[label].elements.filter(element => ["header", "aside", "main", "h1"].includes(element.selector))])),
  })),
})), null, 2));
const pairs = evidence.flatMap(item => item.evidence.map(pair => {
  const stem = `${pair.viewport.width}-${pair.theme}`;
  const metrics = ["reference", "implementation"].map(label => {
    const view = pair[label];
    return `<h4>${label}</h4><p>Scroll width: ${view.scrollWidth}px. TTFB: ${view.navigation[0]?.ttfbMs?.toFixed(1) ?? "—"}ms (diagnóstico, dev local).</p><table><tr><th>Elemento</th><th>x / y / w / h</th><th>Fonte</th><th>Cor / superfície</th></tr>${view.elements.filter(e => ["header", "aside", "main", "h1"].includes(e.selector)).map(e => `<tr><td>${esc(e.selector)}</td><td>${Object.values(e.rect).map(n => Math.round(n * 100) / 100).join(" / ")}</td><td>${esc(e.style.fontSize)} ${esc(e.style.fontWeight)} / ${esc(e.style.lineHeight)}</td><td>${esc(e.style.color)}<br>${esc(e.style.backgroundColor)}</td></tr>`).join("")}</table>`;
  }).join("");
  return `<section><h2>${esc(item.id)} · ${pair.viewport.width}×${pair.viewport.height} · ${pair.theme}</h2><p>Rota: ${esc(pair.route)}. Stitch: ${esc(pair.stitchId)}. Captura: ${esc(item.capturedAt)}. <a href="${item.id}/evidence.json">Medidas e requisições</a>.</p><p class="notice">Conteúdo autorizado por fixture; o original conserva exemplos sintéticos. Diferenças de conteúdo impedem usar o pixel diff global como aceite. Esta página apresenta evidência, sem aprovação automática de fidelidade.</p><div class="pair">${["reference", "implementation"].map(label => `<figure><figcaption>${label}</figcaption><a href="${item.id}/${stem}-${label}-full.png"><img src="${item.id}/${stem}-${label}.png" alt="${item.id} ${label} ${pair.theme}" loading="lazy"></a></figure>`).join("")}</div><details><summary>Propriedades computadas</summary>${metrics}</details></section>`;
}));
await writeFile(join(root, "index.html"), `<!doctype html><html lang="pt-BR"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Auditoria visual independente AP</title><style>body{font:14px system-ui;margin:24px;color:#15243b;background:#edf3f8}h1,h2{letter-spacing:-.02em}section{background:white;border:1px solid #dce4f3;border-radius:16px;padding:20px;margin:24px 0}.notice{max-width:1000px;color:#54647e}.pair{display:flex;gap:12px;overflow:auto}figure{margin:0;min-width:0;flex:1}figcaption{font-weight:bold;margin-bottom:8px}img{display:block;width:100%;border:1px solid #dce4f3}table{border-collapse:collapse;width:100%;font:12px ui-monospace,monospace}th,td{text-align:left;padding:7px;border:1px solid #dce4f3}details{margin-top:16px}@media(max-width:700px){.pair{display:block}figure{margin-bottom:20px}}</style><h1>Auditoria visual independente AP</h1><p>Projeto original Stitch 8312957410390299811. ${evidence.length} cenários, ${pairs.length} pares. Clique na imagem para captura integral.</p><p><a href="report.md">Relatório e limites</a></p>${pairs.join("")}</html>`);
console.log(`${pairs.length} pares gerados em ${root}/index.html`);
