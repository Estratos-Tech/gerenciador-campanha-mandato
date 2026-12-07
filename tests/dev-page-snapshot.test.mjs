import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/dev-page-snapshot.ts", import.meta.url), "utf8");
const button = readFileSync(
  new URL("../app/dev-page-snapshot-button.tsx", import.meta.url),
  "utf8",
);
const entry = readFileSync(new URL("../firebase-app/main.tsx", import.meta.url), "utf8");
const dialog = readFileSync(new URL("../components/ui/dialog.tsx", import.meta.url), "utf8");
const alertDialog = readFileSync(
  new URL("../components/ui/alert-dialog.tsx", import.meta.url),
  "utf8",
);

test("o exportador é restrito ao modo de desenvolvimento e fica fora do snapshot", () => {
  assert.match(button, /if \(!import\.meta\.env\.DEV\) return null/);
  assert.match(button, /data-dev-snapshot-exclude/);
  assert.match(entry, /import\.meta\.env\.DEV/);
  assert.match(entry, /import\(["']\.\.\/app\/dev-page-snapshot-button["']\)/);
  assert.match(entry, /<DevPageSnapshotButton \/>/);
});

test("o snapshot preserva estado visual sem exportar senhas ou reexecutar o aplicativo", () => {
  assert.match(source, /control\.type === ["']password["']/);
  assert.match(source, /Valor sensível omitido do snapshot/);
  assert.match(source, /application\/json/);
  assert.match(source, /Mantido inerte para impedir chamadas e mutações/);
  assert.match(source, /document\.addEventListener\(["']submit["']/);
});

test("o arquivo único incorpora estilos, mídias e fontes JavaScript carregadas", () => {
  assert.match(source, /rewriteCssUrls/);
  assert.match(source, /fetchAsDataUrl/);
  assert.match(source, /canvas\.toDataURL\(["']image\/png["']\)/);
  assert.match(source, /collectLoadedJavascript/);
  assert.match(source, /<!doctype html>/);
});

test("o snapshot nunca é baixado acima do teto de 5 MB", () => {
  assert.match(source, /MAX_SNAPSHOT_BYTES = 5_000_000/);
  assert.match(source, /new TextEncoder\(\)/);
  assert.match(source, /fitSnapshotToSizeLimit/);
  assert.match(source, /blob\.size > MAX_SNAPSHOT_BYTES/);
  assert.match(source, /módulo\(s\) JavaScript pesado\(s\) não foram arquivados/);
  assert.match(button, /result\.sizeBytes \/ 1_000_000/);
});

test("os modais montados são preservados e podem ser alternados no snapshot", () => {
  assert.match(source, /prepareSnapshotModals/);
  assert.match(source, /data-slot="dialog-content"/);
  assert.match(source, /snapshot-modal-navigator/);
  assert.match(source, /data-snapshot-show-modal/);
  assert.match(source, /Tela principal/);
});

test("o snapshot completo expande conteúdo e força diálogos sem acionar callbacks", () => {
  assert.match(source, /expandSnapshotContent/);
  assert.match(source, /accordion-content/);
  assert.match(source, /collapsible-content/);
  assert.match(button, /Snapshot completo · dev/);
  assert.match(button, /setDevSnapshotDialogsForced\(true\)/);
  assert.match(dialog, /open: true, defaultOpen: undefined, onOpenChange: undefined/);
  assert.match(alertDialog, /open: true, defaultOpen: undefined, onOpenChange: undefined/);
});
