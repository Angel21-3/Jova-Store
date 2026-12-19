import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const viteCli = resolve(projectRoot, "node_modules/vite/bin/vite.js");
const result = spawnSync(process.execPath, [viteCli, "build"], {
  cwd: projectRoot,
  env: {
    ...process.env,
    SITES_DEPLOY_TARGET: "vercel",
    NITRO_PRESET: "vercel",
  },
  stdio: "inherit",
});

if (result.error) {
  throw result.error;
}
if (result.status === null) {
  throw new Error(`Vite build terminated by signal ${result.signal}.`);
}

process.exitCode = result.status;
