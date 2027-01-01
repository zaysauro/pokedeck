// Lets Node run the TypeScript sources directly: resolves "@/..." and imports without an extension.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const src = new URL("../src/", import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    const base = spec.startsWith("@/") ? new URL(spec.slice(2), src) : /^\.\.?\//.test(spec) && ctx.parentURL ? new URL(spec, ctx.parentURL) : null;
    if (base && !existsSync(fileURLToPath(base))) {
      const ts = new URL(`${base.href}.ts`);
      if (existsSync(fileURLToPath(ts))) return next(ts.href, ctx);
    }
    return next(base ? base.href : spec, ctx);
  },
});
