import { build } from "esbuild";
import { cp, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(rootDir, "src");
const distDir = path.join(rootDir, "dist");

export async function runBuild() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  await Promise.all([
    build({
      entryPoints: [path.join(srcDir, "content", "index.ts")],
      outfile: path.join(distDir, "content.js"),
      bundle: true,
      format: "iife",
      target: ["chrome114"],
      minify: true,
      legalComments: "none",
      charset: "utf8",
    }),
    build({
      entryPoints: [path.join(srcDir, "background.ts")],
      outfile: path.join(distDir, "background.js"),
      bundle: true,
      format: "iife",
      target: ["chrome114"],
      minify: true,
      legalComments: "none",
      charset: "utf8",
    }),
    build({
      entryPoints: [path.join(srcDir, "popup.ts")],
      outfile: path.join(distDir, "popup.js"),
      bundle: true,
      format: "iife",
      target: ["chrome114"],
      minify: true,
      legalComments: "none",
      charset: "utf8",
    }),
    cp(path.join(srcDir, "manifest.json"), path.join(distDir, "manifest.json")),
    cp(path.join(srcDir, "popup.html"), path.join(distDir, "popup.html")),
    cp(path.join(srcDir, "icons"), path.join(distDir, "icons"), { recursive: true }),
  ]);

  const files = [
    "manifest.json",
    "popup.html",
    "popup.js",
    "background.js",
    "content.js",
    "icons/icon-16.png",
    "icons/icon-48.png",
    "icons/icon-128.png",
  ];
  console.log("Build completed (dist/):");
  for (const file of files) {
    const info = await stat(path.join(distDir, file));
    console.log(`  ${file.padEnd(20)} ${(info.size / 1024).toFixed(2)} KB (${info.size} B)`);
  }
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  await runBuild();
}
