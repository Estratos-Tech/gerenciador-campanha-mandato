import { buildMandatoFixture, serveMandatoFixture } from "./helpers/mandato-fixture.mjs";
const fixture = await buildMandatoFixture("budget");
if (!process.argv.includes("--build-only")) serveMandatoFixture(fixture, Number(process.env.BUDGET_PREVIEW_PORT || 5199));
