import { execSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
let failed = false;

try {
  const tracked = execSync("git ls-files", { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  for (const f of tracked) {
    if (/(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example")) {
      console.error(`Tracked env file: ${f}`);
      failed = true;
    }
  }
} catch {
  // not a git repo yet
}

const keyShape = /(?:COINGECKO|CG)[A-Z0-9_]*(?:API)?[_-]?KEY["'\s:=]+[a-zA-Z0-9_\-]{16,}/i;
const skipDirs = new Set(["node_modules", ".next", ".git", "coverage", "dist"]);

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skipDirs.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|jsx|mjs|json|md|env)$/.test(name) && !name.endsWith(".env.example")) {
      const text = readFileSync(p, "utf8");
      if (keyShape.test(text) && !text.includes("YOUR_API_KEY") && !text.includes("COINGECKO_API_KEY=")) {
        // allow .env.example style empty assignments handled above
        if (/x-cg-pro-api-key:\s*["']?[a-zA-Z0-9]{20,}/.test(text)) {
          console.error(`Possible hardcoded key in ${p}`);
          failed = true;
        }
      }
    }
  }
}

walk(root);

if (failed) {
  console.error("check-secrets failed");
  process.exit(1);
}
console.log("check-secrets ok");
