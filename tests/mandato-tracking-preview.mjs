import { buildMandatoFixture, serveMandatoFixture } from "./helpers/mandato-fixture.mjs";
const fixture = await buildMandatoFixture("tracking");
if (!process.argv.includes("--build-only")) serveMandatoFixture(fixture, Number(process.env.TRACKING_PREVIEW_PORT || 5198));
