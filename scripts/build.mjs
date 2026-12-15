import { build } from "esbuild";
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const dist = path.join(root, "dist");
const publicDir = path.join(root, "public");

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

await build({
  entryPoints: {
    background: path.join(root, "src/background/index.ts"),
    content: path.join(root, "src/content/index.ts"),
    popup: path.join(root, "src/popup/index.ts"),
    options: path.join(root, "src/options/index.ts")
  },
  bundle: true,
  outdir: dist,
  format: "iife",
  platform: "browser",
  target: ["firefox142"],
  sourcemap: false,
  minify: false,
  legalComments: "none",
  charset: "utf8",
  logLevel: "info"
});

for (const entry of await readdir(publicDir)) {
  await cp(path.join(publicDir, entry), path.join(dist, entry), {
    recursive: true
  });
}

await cp(path.join(root, "LICENSE"), path.join(dist, "LICENSE"));

console.log("Built extension into dist/");
