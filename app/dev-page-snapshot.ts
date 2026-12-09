const EXCLUDED_SELECTOR = "[data-dev-snapshot-exclude]";
export const MAX_SNAPSHOT_BYTES = 5_000_000;
const SNAPSHOT_SIZE_RESERVE_BYTES = 16 * 1024;

type SnapshotSource = { url: string; source: string };
type SnapshotModal = { index: number; label: string };

export type SnapshotResult = {
  filename: string;
  html: string;
  sizeBytes: number;
  warnings: string[];
};

export type SnapshotOptions = { expanded?: boolean };

const safeJson = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");
const snapshotByteSize = (value: string) => new TextEncoder().encode(value).byteLength;
const serializeSnapshot = (doc: Document) => `<!doctype html>\n${doc.documentElement.outerHTML}`;

export function snapshotFilename(pathname: string, now = new Date()) {
  const route =
    pathname
      .replace(/^\/+|\/+$/g, "")
      .replace(/[^a-z0-9]+/gi, "-")
      .toLowerCase() || "inicio";
  const timestamp = now.toISOString().replace(/[:.]/g, "-");
  return `mandato-prime-${route}-${timestamp}.html`;
}

function expandedSnapshotFilename(pathname: string, now = new Date()) {
  return snapshotFilename(pathname, now).replace(/\.html$/, "-completo.html");
}

function blobAsDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error("Falha ao incorporar recurso."));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

async function fetchAsDataUrl(url: string) {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return blobAsDataUrl(await response.blob());
}

const isEmbeddableUrl = (value: string) =>
  !/^(?:data:|blob:|#|about:|javascript:)/i.test(value.trim());

async function rewriteCssUrls(css: string, baseUrl: string, warnings: string[]) {
  const matches = [...css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)];
  if (!matches.length) return css;
  let output = "";
  let cursor = 0;
  for (const match of matches) {
    const raw = match[2].trim();
    output += css.slice(cursor, match.index);
    if (!isEmbeddableUrl(raw)) {
      output += match[0];
    } else {
      try {
        output += `url("${await fetchAsDataUrl(new URL(raw, baseUrl).href)}")`;
      } catch {
        warnings.push(
          `Não foi possível incorporar um recurso de estilo: ${new URL(raw, baseUrl).pathname}`,
        );
        output += match[0];
      }
    }
    cursor = (match.index || 0) + match[0].length;
  }
  return output + css.slice(cursor);
}

async function collectCss(doc: Document, warnings: string[]) {
  const chunks: string[] = [];
  for (const sheet of doc.styleSheets) {
    const baseUrl = sheet.href || doc.baseURI;
    try {
      const css = sheet.href
        ? await fetch(sheet.href, { credentials: "same-origin" }).then((response) => {
            if (!response.ok) throw new Error(String(response.status));
            return response.text();
          })
        : [...sheet.cssRules].map((rule) => rule.cssText).join("\n");
      chunks.push(await rewriteCssUrls(css, baseUrl, warnings));
    } catch {
      try {
        chunks.push([...sheet.cssRules].map((rule) => rule.cssText).join("\n"));
      } catch {
        warnings.push(
          `Não foi possível ler uma folha de estilos: ${sheet.href ? new URL(sheet.href).pathname : "inline"}`,
        );
      }
    }
  }
  return chunks.join("\n");
}

function copyLiveControlState(source: Document, clone: Document) {
  const originalControls = source.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >("input, textarea, select");
  const clonedControls = clone.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >("input, textarea, select");
  originalControls.forEach((control, index) => {
    const target = clonedControls[index];
    if (!target) return;
    if (control instanceof HTMLInputElement) {
      if (control.type === "password") {
        target.value = "";
        target.removeAttribute("value");
        target.setAttribute("placeholder", "Valor sensível omitido do snapshot");
        return;
      }
      target.value = control.value;
      target.setAttribute("value", control.value);
      target.checked = control.checked;
      if (control.checked) target.setAttribute("checked", "");
      else target.removeAttribute("checked");
      return;
    }
    if (control instanceof HTMLTextAreaElement) {
      target.value = control.value;
      target.textContent = control.value;
      return;
    }
    [...target.options].forEach((option, optionIndex) => {
      option.selected = control.options[optionIndex]?.selected || false;
      if (option.selected) option.setAttribute("selected", "");
      else option.removeAttribute("selected");
    });
  });

  const originalDetails = source.querySelectorAll("details");
  const clonedDetails = clone.querySelectorAll("details");
  originalDetails.forEach((details, index) => {
    clonedDetails[index]?.toggleAttribute("open", details.open);
  });
}

function copyCanvasState(source: Document, clone: Document, warnings: string[]) {
  const originalCanvases = source.querySelectorAll("canvas");
  const clonedCanvases = clone.querySelectorAll("canvas");
  originalCanvases.forEach((canvas, index) => {
    const target = clonedCanvases[index];
    if (!target) return;
    try {
      const image = clone.createElement("img");
      for (const attribute of target.attributes)
        image.setAttribute(attribute.name, attribute.value);
      image.src = canvas.toDataURL("image/png");
      image.dataset.snapshotEmbeddedAsset = "src";
      image.alt = target.getAttribute("aria-label") || "Conteúdo gráfico capturado";
      target.replaceWith(image);
    } catch {
      warnings.push("Não foi possível incorporar um canvas protegido por origem externa.");
    }
  });
}

function expandSnapshotContent(clone: Document) {
  clone.querySelectorAll("details").forEach((details) => details.setAttribute("open", ""));
  clone.querySelectorAll<HTMLElement>('[aria-expanded="false"]').forEach((trigger) => {
    trigger.setAttribute("aria-expanded", "true");
    trigger.setAttribute("data-open", "true");
    trigger.setAttribute("data-state", "open");
    const controlled = trigger.getAttribute("aria-controls");
    if (controlled) clone.getElementById(controlled)?.setAttribute("data-snapshot-expanded", "");
  });
  clone
    .querySelectorAll<HTMLElement>(
      [
        '[data-slot="accordion-content"]',
        '[data-slot="collapsible-content"]',
        '[role="tabpanel"]',
        ".dashboard-disclosure-content",
        "[data-snapshot-expanded]",
      ].join(","),
    )
    .forEach((content) => {
      content.dataset.snapshotExpanded = "";
      content.setAttribute("data-open", "true");
      content.setAttribute("data-state", "open");
      content.removeAttribute("data-closed");
      content.removeAttribute("hidden");
      content.removeAttribute("aria-hidden");
      content.classList.remove("hidden");
      content.style.removeProperty("display");
      content.style.setProperty("height", "auto", "important");
      content.style.setProperty("max-height", "none", "important");
      content.style.setProperty("overflow", "visible", "important");
      content.style.setProperty("opacity", "1", "important");
      content.style.setProperty("visibility", "visible", "important");
      content.style.setProperty("grid-template-rows", "1fr", "important");
    });
}

function prepareSnapshotModals(clone: Document): SnapshotModal[] {
  const specific = [
    ...clone.querySelectorAll<HTMLElement>(
      '[data-slot="dialog-content"], [data-slot="alert-dialog-content"]',
    ),
  ];
  const fallback = [
    ...clone.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [role="alertdialog"]'),
  ].filter(
    (element) =>
      !element.matches('[data-slot="dialog-content"], [data-slot="alert-dialog-content"]'),
  );
  const contents = [...specific, ...fallback];
  const overlays = [
    ...clone.querySelectorAll<HTMLElement>(
      '[data-slot="dialog-overlay"], [data-slot="alert-dialog-overlay"]',
    ),
  ];

  return contents.map((content, index) => {
    const layer = String(index);
    const title = content.querySelector<HTMLElement>(
      '[data-slot="dialog-title"], [data-slot="alert-dialog-title"], h1, h2, h3',
    );
    const label = title?.textContent?.trim() || `Modal ${index + 1}`;
    content.dataset.snapshotModalLayer = layer;
    content.setAttribute("data-open", "");
    content.removeAttribute("data-closed");
    content.removeAttribute("hidden");
    content.removeAttribute("aria-hidden");
    const overlay = overlays[index];
    if (overlay) {
      overlay.dataset.snapshotModalLayer = layer;
      overlay.setAttribute("data-open", "");
      overlay.removeAttribute("data-closed");
      overlay.removeAttribute("hidden");
      overlay.removeAttribute("aria-hidden");
    }
    return { index, label };
  });
}

function addModalNavigator(clone: Document, modals: SnapshotModal[]) {
  if (!modals.length) return;
  clone.querySelectorAll("[inert]").forEach((element) => element.removeAttribute("inert"));
  const navigator = clone.createElement("nav");
  navigator.id = "snapshot-modal-navigator";
  navigator.setAttribute("aria-label", "Conteúdo do snapshot");
  const label = clone.createElement("span");
  label.textContent = "Snapshot:";
  navigator.append(label);
  for (const item of [{ index: -1, label: "Tela principal" }, ...modals]) {
    const button = clone.createElement("button");
    button.type = "button";
    button.dataset.snapshotAllow = "";
    button.dataset.snapshotShowModal = String(item.index);
    button.textContent = item.label;
    navigator.append(button);
  }
  clone.body.append(navigator);
}

async function inlineDomAssets(clone: Document, baseUrl: string, warnings: string[]) {
  const candidates: Array<[Element, string]> = [];
  clone
    .querySelectorAll('img[src], source[src], video[poster], input[type="image"][src]')
    .forEach((element) => {
      const attribute = element.hasAttribute("poster") ? "poster" : "src";
      candidates.push([element, attribute]);
    });
  for (const [element, attribute] of candidates) {
    const value = element.getAttribute(attribute);
    if (!value || !isEmbeddableUrl(value)) continue;
    try {
      element.setAttribute(`data-snapshot-original-${attribute}`, value);
      element.setAttribute(attribute, await fetchAsDataUrl(new URL(value, baseUrl).href));
      element.setAttribute("data-snapshot-embedded-asset", attribute);
      if (element.hasAttribute("srcset")) element.removeAttribute("srcset");
    } catch {
      element.removeAttribute(`data-snapshot-original-${attribute}`);
      warnings.push(`Não foi possível incorporar uma mídia: ${new URL(value, baseUrl).pathname}`);
    }
  }
  for (const element of clone.querySelectorAll<HTMLElement>('[style*="url("]')) {
    element.setAttribute(
      "style",
      await rewriteCssUrls(element.getAttribute("style") || "", baseUrl, warnings),
    );
  }
}

function fitSnapshotToSizeLimit(
  clone: Document,
  sourceArchive: HTMLScriptElement,
  sources: SnapshotSource[],
  warnings: string[],
) {
  const targetBytes = MAX_SNAPSHOT_BYTES - SNAPSHOT_SIZE_RESERVE_BYTES;
  const archiveNote =
    "Código JavaScript carregado no momento da captura. Mantido inerte para impedir chamadas e mutações.";
  const setArchivedSources = () => {
    sourceArchive.textContent = safeJson({ note: archiveNote, modules: sources });
  };
  setArchivedSources();

  let html = serializeSnapshot(clone);
  let removedScripts = 0;
  while (snapshotByteSize(html) > targetBytes && sources.length) {
    const largestIndex = sources.reduce(
      (selected, source, index, list) =>
        source.source.length > list[selected].source.length ? index : selected,
      0,
    );
    sources.splice(largestIndex, 1);
    removedScripts += 1;
    setArchivedSources();
    html = serializeSnapshot(clone);
  }
  if (removedScripts) {
    warnings.push(
      `Limite de 5 MB: ${removedScripts} módulo(s) JavaScript pesado(s) não foram arquivados.`,
    );
  }

  let removedMedia = 0;
  const embeddedMedia = [
    ...clone.querySelectorAll<HTMLElement>("[data-snapshot-embedded-asset]"),
  ].sort((left, right) => {
    const leftAttribute = left.dataset.snapshotEmbeddedAsset || "src";
    const rightAttribute = right.dataset.snapshotEmbeddedAsset || "src";
    return (
      (right.getAttribute(rightAttribute)?.length || 0) -
      (left.getAttribute(leftAttribute)?.length || 0)
    );
  });
  for (const element of embeddedMedia) {
    if (snapshotByteSize(html) <= targetBytes) break;
    const attribute = element.dataset.snapshotEmbeddedAsset || "src";
    const original = element.getAttribute(`data-snapshot-original-${attribute}`);
    if (original) element.setAttribute(attribute, original);
    else element.removeAttribute(attribute);
    element.removeAttribute(`data-snapshot-original-${attribute}`);
    element.removeAttribute("data-snapshot-embedded-asset");
    removedMedia += 1;
    html = serializeSnapshot(clone);
  }
  if (removedMedia) {
    warnings.push(`Limite de 5 MB: ${removedMedia} mídia(s) permaneceram como referência externa.`);
  }

  if (snapshotByteSize(html) > targetBytes) {
    const style = clone.querySelector<HTMLStyleElement>("style[data-snapshot-css]");
    const before = style?.textContent || "";
    const after = before.replace(/url\(\s*(?:(["'])data:[\s\S]*?\1|data:[^)]*)\s*\)/gi, 'url("")');
    if (style && after !== before) {
      style.textContent = after;
      warnings.push("Limite de 5 MB: imagens ou fontes incorporadas ao CSS foram omitidas.");
      html = serializeSnapshot(clone);
    }
  }

  clone.querySelectorAll<HTMLElement>("[data-snapshot-embedded-asset]").forEach((element) => {
    const attribute = element.dataset.snapshotEmbeddedAsset || "src";
    element.removeAttribute(`data-snapshot-original-${attribute}`);
    element.removeAttribute("data-snapshot-embedded-asset");
  });
  html = serializeSnapshot(clone);

  if (snapshotByteSize(html) > targetBytes) {
    sourceArchive.remove();
    warnings.push("Limite de 5 MB: o arquivo de fontes JavaScript foi omitido integralmente.");
    html = serializeSnapshot(clone);
  }
  if (snapshotByteSize(html) > targetBytes) {
    throw new Error(
      "O conteúdo estrutural desta tela excede 5 MB mesmo após a compactação dos recursos.",
    );
  }
  return html;
}

async function collectLoadedJavascript(
  doc: Document,
  warnings: string[],
): Promise<SnapshotSource[]> {
  const urls = new Set<string>();
  doc
    .querySelectorAll<HTMLScriptElement>("script[src]")
    .forEach((script) => urls.add(new URL(script.src, doc.baseURI).href));
  performance.getEntriesByType("resource").forEach((entry) => {
    const resource = entry as PerformanceResourceTiming;
    if (resource.initiatorType === "script") urls.add(resource.name);
  });
  const sources: SnapshotSource[] = [];
  for (const url of urls) {
    const parsed = new URL(url, doc.baseURI);
    if (parsed.origin !== location.origin) continue;
    try {
      const response = await fetch(parsed.href, { credentials: "same-origin" });
      if (!response.ok) throw new Error(String(response.status));
      sources.push({ url: `${parsed.pathname}${parsed.search}`, source: await response.text() });
    } catch {
      warnings.push(`Não foi possível arquivar um módulo JavaScript: ${parsed.pathname}`);
    }
  }
  return sources;
}

export function snapshotRuntime(initialModal = -1) {
  return `(() => {
    const message = 'Este é um snapshot estático de desenvolvimento. A ação original não será executada.';
    const showModal = value => {
      document.querySelectorAll('[data-snapshot-modal-layer]').forEach(element => {
        element.style.display = element.dataset.snapshotModalLayer === value ? '' : 'none';
      });
      document.querySelectorAll('[data-snapshot-show-modal]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.snapshotShowModal === value));
      });
    };
    document.querySelectorAll('[data-snapshot-show-modal]').forEach(button => {
      button.addEventListener('click', () => showModal(button.dataset.snapshotShowModal));
    });
    showModal('${initialModal}');
    document.addEventListener('submit', event => { event.preventDefault(); alert(message); });
    document.addEventListener('click', event => {
      const target = event.target instanceof Element ? event.target.closest('a,button') : null;
      if (!target || target.matches('summary,[data-snapshot-allow]')) return;
      if (target instanceof HTMLAnchorElement && target.hash && target.origin === location.origin) return;
      event.preventDefault();
      alert(message);
    });
  })();`;
}

export async function createPageSnapshot(
  doc = document,
  options: SnapshotOptions = {},
): Promise<SnapshotResult> {
  const warnings: string[] = [];
  const clone = doc.cloneNode(true) as Document;
  copyLiveControlState(doc, clone);
  copyCanvasState(doc, clone, warnings);
  if (options.expanded) expandSnapshotContent(clone);
  const modals = prepareSnapshotModals(clone);
  clone
    .querySelectorAll(`${EXCLUDED_SELECTOR}, script, noscript, link[rel="stylesheet"], style`)
    .forEach((element) => element.remove());
  clone.querySelectorAll("base").forEach((element) => element.remove());

  const style = clone.createElement("style");
  style.setAttribute("data-snapshot-css", "");
  style.textContent = `${await collectCss(doc, warnings)}
[data-dev-snapshot-exclude]{display:none!important}
#snapshot-modal-navigator{position:fixed;z-index:2147483647;left:1rem;bottom:1rem;display:flex;max-width:calc(100vw - 2rem);align-items:center;gap:.4rem;overflow-x:auto;border:1px solid var(--border,#dfe5ef);border-radius:.75rem;background:var(--card,#fff);color:var(--card-foreground,#10182b);padding:.45rem;box-shadow:0 16px 45px rgba(0,0,0,.22);font:600 12px/1.2 Arial,sans-serif}
#snapshot-modal-navigator span{padding:.45rem}
#snapshot-modal-navigator button{white-space:nowrap;border:1px solid var(--border,#dfe5ef);border-radius:.55rem;background:transparent;color:inherit;padding:.5rem .65rem;cursor:pointer}
#snapshot-modal-navigator button[aria-pressed="true"]{background:var(--primary,#0a2a72);color:var(--primary-foreground,#fff)}`;
  clone.head.append(style);
  await inlineDomAssets(clone, doc.baseURI, warnings);
  addModalNavigator(clone, modals);

  const sourceArchive = clone.createElement("script");
  sourceArchive.type = "application/json";
  sourceArchive.id = "mandato-prime-javascript-sources";
  clone.body.append(sourceArchive);
  const sources = await collectLoadedJavascript(doc, warnings);

  const runtime = clone.createElement("script");
  runtime.setAttribute("data-snapshot-runtime", "");
  runtime.textContent = snapshotRuntime(modals.at(-1)?.index ?? -1);
  clone.body.append(runtime);

  const metadata = clone.createElement("meta");
  metadata.name = "mandato-prime-snapshot";
  metadata.content = `captured-at=${new Date().toISOString()}; route=${location.pathname}; mode=${options.expanded ? "expanded" : "current"}; warnings=${warnings.length}`;
  clone.head.append(metadata);
  const title =
    clone.querySelector("title") || clone.head.appendChild(clone.createElement("title"));
  title.textContent = `${doc.title || "Mandato Prime"} · snapshot dev`;

  let html = fitSnapshotToSizeLimit(clone, sourceArchive, sources, warnings);
  metadata.content = `captured-at=${new Date().toISOString()}; route=${location.pathname}; mode=${options.expanded ? "expanded" : "current"}; warnings=${warnings.length}; max-bytes=${MAX_SNAPSHOT_BYTES}`;
  html = serializeSnapshot(clone);
  const sizeBytes = snapshotByteSize(html);
  if (sizeBytes > MAX_SNAPSHOT_BYTES) {
    throw new Error("O snapshot ultrapassou o limite máximo de 5 MB e não foi baixado.");
  }

  return {
    filename: options.expanded
      ? expandedSnapshotFilename(location.pathname)
      : snapshotFilename(location.pathname),
    html,
    sizeBytes,
    warnings,
  };
}

export function downloadPageSnapshot(result: SnapshotResult) {
  const blob = new Blob([result.html], { type: "text/html;charset=utf-8" });
  if (blob.size > MAX_SNAPSHOT_BYTES) {
    throw new Error("O snapshot ultrapassou o limite máximo de 5 MB e não foi baixado.");
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = result.filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
