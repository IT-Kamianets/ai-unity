# Agent Guide: ai-unity

`ai-unity` is the **Integrations** package of the IT Kamianets AI Framework (AI ITKP):
Unity Editor tools: inspect scenes, create, move, rotate, scale and delete objects, and set materials.

The framework documentation is the source of truth for what this package does:

- Package page: https://ai.itkamianets.com/packages/ai-unity
- All packages, as Markdown for agents: https://ai.itkamianets.com/packages.md
- Architecture: https://ai.itkamianets.com/docs/architecture
- Security: https://ai.itkamianets.com/docs/security

Status: 0.1.0. Seven tools drive an open Editor through the Unity CLI (`unity command script eval`);
tested against a fake CLI, and the C# snippets are checked for structure.

## Source map

| File | What it holds |
|---|---|
| `src/tools.ts` | `unityTools` (the seven tools), `unityStatus`, `unityMcp`, `editorClient`. |
| `src/snippets.ts` | The C# statement bodies each tool runs; fully qualified names, Undo for every change. |
| `src/editor.ts` | Running the `unity` CLI and reading its JSON envelope or streamed output; error advice. |

## How it reaches Unity

- The Unity CLI (`unity`, 1.0 beta) drives an open Editor through the project's `com.unity.pipeline` package.
  `unity command script eval "<C#>" --project-path <p> --format json` runs a statement body and returns its
  value. Every call passes `--caller plugin --skill ai-unity`.
- Snippets have no `using` lines: write `UnityEngine.` / `UnityEditor.` in full. They return a JSON string;
  `{ "error": "..." }` becomes a tool error for the model.
- Pipeline command names come from the Editor; `unity command --detail full --format json` lists them.
  `unityMcp()` exposes all of them through `unity mcp`.

## Stack and commands

- Node.js 24 LTS, TypeScript 7, ESM only, as few runtime dependencies as possible.
- `npm test` builds `src/` to `dist/` and runs `node --test` on `test/**/*.test.js`. Tests import from `dist/`.
- CI (`.github/workflows/ci.yml`) runs `npm test` on every push to `master` and on pull requests.
- Do not publish, tag or create releases: the owner releases. `ai-core` comes from `github:IT-Kamianets/ai-core`.

## Framework rules

- Layers, from generic to specific: schemas (`ai-*-schema`), core (`ai-core`), providers (`ai-<provider>`),
  integrations (`ai-<service>`), constructors (`ai-constructor-*`), agent packages (`<agent>-*`).
  Each layer uses only the layers above it.
- Depends on: `ai-core`. Add a framework dependency only when code first uses it.
- Every tool declares what it touches; the user approves privileged actions.
- Secrets stay on the agent host and never reach the model or apps.

## Rules for this package

- All changes go through the Editor so they can be undone there.
- Destructive tools (delete) need the user's approval.
- Unity work runs on the agent host, never in a browser or app.
- Target Unity 6000.6, the same version as the 3D engine packages.

## Next steps

- Run the snippets in a real Unity 6000.6 Editor with the Pipeline package and fix what the compiler reports.
- `unity.object.find` by name or component, component add/remove, and reading the selection.
- Read scenes as `3d-scene-schema` JSON from the 3D engine.

## Writing and commits

- Never use the em dash in any text: code, comments, docs or commit messages.
- Commit messages carry no Co-Authored-By or other AI attribution.
- When the API or status changes, update the catalog of the site repository
  (https://github.com/IT-Kamianets/ai.itkamianets.com, `src/data/catalog/packages.json` and `src/i18n/ua.json`) and the package docs
  in webart-work.
