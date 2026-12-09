import { buildMandatoFixture, serveMandatoFixture } from "./helpers/mandato-fixture.mjs";
const fixture = await buildMandatoFixture("integrations");
if (!process.argv.includes("--build-only")) serveMandatoFixture(fixture, Number(process.env.INTEGRATIONS_PREVIEW_PORT || 5197));
