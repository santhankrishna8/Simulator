import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Many tests emulate seconds of a running chip, which a shared CI machine does slowly.
  test: { testTimeout: 30_000, environment: "node", exclude: [...configDefaults.exclude, "e2e/**", ".claude/**"] },
});
