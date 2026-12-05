# CLAUDE.md

Lee y sigue [`AGENTS.md`](AGENTS.md): ramas (`develop`; `main` despliega), comandos de lint, tests y build, formato de commits y, sobre todo, la sección **Documentación**: cada cambio visible actualiza `CHANGELOG.md` y el documento correspondiente de `docs/` en el mismo commit o PR.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- graphify-out/ is git-ignored on purpose (.gitignore): the graph is rebuilt locally by `graphify update .` and the git hooks. Never stage or commit it (no `git add -f`), and do not suggest skipping the graph rebuild or its hooks.
