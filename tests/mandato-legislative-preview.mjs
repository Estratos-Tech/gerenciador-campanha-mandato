import { buildMandatoFixture, serveMandatoFixture } from "./helpers/mandato-fixture.mjs";
const fixture = await buildMandatoFixture("legislative");
if (!process.argv.includes("--build-only")) serveMandatoFixture(fixture, Number(process.env.LEGISLATIVE_PREVIEW_PORT || 5200));
