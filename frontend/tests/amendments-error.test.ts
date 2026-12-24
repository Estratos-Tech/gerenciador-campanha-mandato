import assert from "node:assert/strict";
import test from "node:test";
import { AmendmentCallError, amendmentErrorMessage } from "../src/lib/backend/amendments";

test("erro interno do retrato mostra a etapa e a referência sem expor o texto opaco", () => {
  const result = amendmentErrorMessage(new AmendmentCallError("unifiedSearch", "request-123", "internal", null, "internal [0]"));
  assert.match(result, /retrato das emendas/);
  assert.match(result, /Código: internal/);
  assert.match(result, /Referência: request-123/);
  assert.doesNotMatch(result, /internal \[0\]/);
});
