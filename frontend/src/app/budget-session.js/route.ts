import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

// Run the local browser bundler as a build tool, outside Turbopack's module graph.
// The standalone server serves the prerendered response.
export const dynamic = "force-static";
export async function GET() {
  const { stdout } = await run(resolve("node_modules/.bin/esbuild"), [
    "src/workers/budget-session.js", "--bundle", "--platform=browser", "--minify",
  ]);
  return new Response(stdout, {
    headers: { "Content-Type": "application/javascript", "Cache-Control": "no-cache" },
  });
}
