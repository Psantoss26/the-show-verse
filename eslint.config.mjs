import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTypescript,
  {
    // Copias locales que no son código del proyecto: plugins de Obsidian y worktrees de agentes
    ignores: [".obsidian/**", ".claude/worktrees/**"],
  },
  {
    // Un nombre sin importar no rompe el build: solo falla al abrir la página.
    // En TypeScript ya lo comprueba el compilador.
    files: ["src/**/*.{js,jsx,mjs}"],
    rules: { "no-undef": "error" },
  },
  {
    rules: {
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/rules-of-hooks": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/static-components": "warn",
      "react/no-unescaped-entities": "warn",
    },
  },
];

export default eslintConfig;
