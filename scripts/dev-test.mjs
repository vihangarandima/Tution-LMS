// Starts a throwaway copy of the site on port 3100, using .env.testing
import { spawn } from "node:child_process";
process.loadEnvFile(".env.testing");
const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3100"], { stdio: "inherit" });
p.on("exit", (c) => process.exit(c ?? 0));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => p.kill(s));
