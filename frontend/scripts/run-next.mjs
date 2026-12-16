import { spawn } from "node:child_process";
import path from "node:path";

const mode = process.argv[2] === "start" ? "start" : "dev";
const args = process.argv.slice(3);

const defaultPort = mode === "dev" ? "5173" : "3000";
let port = process.env.PORT || defaultPort;
for (const arg of args) {
  if (arg.startsWith("--port=")) {
    port = arg.split("=")[1] || defaultPort;
  }
}

const nextBin = path.resolve(process.cwd(), "node_modules", ".bin", "next");
const child = spawn(nextBin, [mode, "-p", port, "-H", "0.0.0.0"], {
  stdio: "inherit",
  env: process.env,
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    child.kill(sig);
  });
}

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
