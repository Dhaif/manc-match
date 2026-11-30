// MapLibre runs tile parsing in a web worker. Bundlers do not resolve its
// default worker URL, so the worker file is served from /public instead.

import { copyFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("maplibre-gl/package.json")) + "/dist";
const out = resolve(dirname(fileURLToPath(import.meta.url)), "../public/maplibre-gl-worker.mjs");

await copyFile(`${dist}/maplibre-gl-worker.mjs`, out);
