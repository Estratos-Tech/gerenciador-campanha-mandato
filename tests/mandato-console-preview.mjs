// Standalone synthetic preview; shares the exact build used by the E2E suite.
import { buildMandatoFixture, serveMandatoFixture } from "./helpers/mandato-fixture.mjs";
const fixture = await buildMandatoFixture("console");
if (!process.argv.includes("--build-only"))
  serveMandatoFixture(fixture, Number(process.env.CONSOLE_PREVIEW_PORT || 5196));
