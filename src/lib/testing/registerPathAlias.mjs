// Solo para tests: resuelve el alias "@/…" de Next (jsconfig.json → src/…)
// al ejecutar módulos con `node --test`, que no conoce ese alias.
//
// Las importaciones estáticas se enlazan antes de ejecutar nada, así que el
// test debe importar este archivo primero y cargar el módulo con alias
// mediante `await import(...)`.
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function resolveAliasPath(specifier) {
  const base = path.join(srcDirectory, specifier.slice(2));
  const candidates = [base, `${base}.js`, `${base}.mjs`, `${base}.jsx`, path.join(base, "index.js")];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) || null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    // Los resuelve Next al compilar; en node no existen tal cual.
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    if (/^next\/[a-z]+$/.test(specifier)) return nextResolve(`${specifier}.js`, context);
    if (specifier.startsWith("@/")) {
      const resolved = resolveAliasPath(specifier);
      if (resolved) return nextResolve(pathToFileURL(resolved).href, context);
    }
    return nextResolve(specifier, context);
  },
});
