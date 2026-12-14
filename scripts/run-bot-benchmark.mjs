import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const target = path.join(dir, "bot-benchmark.ts");

if (typeof globalThis.Bun !== "undefined") {
  await import(target);
} else {
  const { createJiti } = await import("jiti");
  const jiti = createJiti(process.cwd());
  await jiti.import(target);
}
