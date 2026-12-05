import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// unit tests by default; `npx vitest run --project eval` runs the live AI evaluation
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["src/**/*.test.ts"] } },
      { extends: true, test: { name: "eval", include: ["eval/**/*.eval.ts"] } },
    ],
  },
});
