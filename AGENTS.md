# Agent Guide: ai-unity

`ai-unity` is the **Integrations** package of the IT Kamianets AI Framework (AI ITKP):
Unity Editor tools: inspect scenes, create, move, rotate, scale and delete objects, and set materials.

The framework documentation is the source of truth for what this package does:

- Package page: https://ai.itkamianets.com/packages/ai-unity
- All packages, as Markdown for agents: https://ai.itkamianets.com/packages.md
- Architecture: https://ai.itkamianets.com/docs/architecture
- Security: https://ai.itkamianets.com/docs/security

Status: 0.1.1 (on npm as `@wawjs/ai-unity`). Seven tools drive an open Editor through the Unity CLI (`unity command script eval`).
Verified on 2026-11-29 against a real headless Unity 6000.6.5 Editor (Pipeline package 1.0.1, Unity CLI
1.0.0-beta.13); unit tests use a fake CLI.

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
- Every changing snippet goes through `changing(label, code)`: its own Undo group, so one undo reverts exactly one
  change (in batch mode, without this, back-to-back evals share one group and undo reverts them all).
- Snippets have no `using` lines: write `UnityEngine.` / `UnityEditor.` in full. They return a JSON string;
  `{ "error": "..." }` becomes a tool error for the model.
- Pipeline command names come from the Editor; `unity command --detail full --format json` lists them.
  `unityMcp()` exposes all of them through `unity mcp`.

## Stack and commands

- Node.js 24 LTS, TypeScript 7, ESM only, as few runtime dependencies as possible.
- `npm test` builds `src/` to `dist/` and runs `node --test` on `test/**/*.test.js`. Tests import from `dist/`.
- CI (`.github/workflows/ci.yml`) runs `npm test` on every push to `master` and on pull requests, plus the changeset check, a release dry run and the pkg.pr.new preview.
- Published to npm as `@wawjs/ai-unity` only from pull requests (Changesets, trusted publishing); see "Pull requests and releases". `ai-core` comes from npm at an exact version (`"@wawjs/ai-core": "0.4.2"`): exact versions only, never `^`, `~` or `||`, and `.npmrc` has `save-exact=true` (owner decision 2026-12-20).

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

- Re-check a changed snippet in a real Editor: `unity projects create` a throwaway project, `unity pipeline install`,
  start `Unity.exe -batchmode -nographics -projectPath <p>` without `-quit`, `unity status --until-ready`, then run the tools.
- `unity.object.find` by name or component, component add/remove, and reading the selection.
- Read scenes as `3d-scene-schema` JSON from the 3D engine.

## Pull requests and releases (agents open them)

Follow `CONTRIBUTING.md`. The owner reviews and merges; agents never merge a pull request, never merge the release
pull request and never tag, publish or create a GitHub release by hand.

1. `git switch master && git pull`, then `git switch -c <type>/<topic>` (`fix/`, `feat/`, `docs/`, `chore/`).
2. Make the change with its tests and docs; run `npm test`.
3. Write the changeset by hand as `.changeset/<topic>.md` (`'@wawjs/ai-unity': patch|minor` and one or two sentences
   for app developers). `src/`, `package.json`, `README.md`, `AI.md`, `BREAKING.md` and `LICENSE` ship; a change to
   them needs a changeset, or an empty one (`npx changeset --empty`) when it ships nothing. CI, tests and
   repository docs need none. Keep `README.md`, `AI.md` and `BREAKING.md` in step with the code.
4. Commit in conventional style with a plain message, push the branch, and open the pull request with
   `gh pr create --base master` and a body that follows `.github/PULL_REQUEST_TEMPLATE.md`; request a Copilot review.
5. Watch CI and fix failures on the branch. The Changeset job fails when shipped files changed without a
   changeset; the Preview job publishes a pkg.pr.new build (never commit its URL).
6. After the owner merges, the Release workflow opens or updates "chore(release): publish". Check its version bump
   and `CHANGELOG.md` entry and tell the owner; merging it releases.

How a release works: `.github/workflows/release.yml` runs `changesets/action` with `scripts/release.mjs` as the
publish script. It builds, publishes `./` when the version is not on npm yet with `npm publish --provenance`
(trusted publishing over OIDC, no npm token in the repository), creates the tag `@wawjs/ai-unity@<version>` and
writes it to `CHANGESETS_OUTPUT`; the action pushes the tag and creates the GitHub release from `CHANGELOG.md`.
`npm run release:dry-run` shows what would be published. The package's trusted publisher on npmjs.com is
`IT-Kamianets/ai-unity` with `release.yml`.

## Writing and commits

- Never use the em dash in any text: code, comments, docs or commit messages.
- Commit messages carry no Co-Authored-By or other AI attribution.
- When the API or status changes, update the catalog of the site repository
  (https://github.com/IT-Kamianets/ai.itkamianets.com, `src/data/catalog/packages.json` and `src/i18n/ua.json`) and the package docs
  in webart-work.
