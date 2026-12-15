# AI.md: @wawjs/ai-unity

For coding agents that use or change this package. People read `README.md`.

## What it is

Unity Editor tools for agents built on `@wawjs/ai-core` (AI ITKP, layer Integrations). They drive an open Unity
Editor through the Unity CLI (`unity command script eval`), so every change can be undone in the Editor. Targets
Unity 6000.6, the version of the 3D engine packages. ESM only, Node.js 24, one dependency: `@wawjs/ai-core`.

## Public API

- `unityTools({ project, command?, timeoutMs?, run? })` returns `Tool[]` for one project:
  `unity.scene.read` (read), `unity.object.create` (write), `unity.object.transform` (write),
  `unity.object.delete` (delete), `unity.material.set` (write), `unity.scene.save` (write),
  `unity.editor.undo` (write).
- `unityStatus({ project })`: `{ ready, message }`, whether an Editor with the Pipeline package is open.
- `unityMcp({ project, include?, exclude? })`: every command the open Editor exposes through Unity's own MCP
  server (`unity mcp`) as `ai-core` tools. Call `close()` when done.
- `editorClient`, `parseCliOutput`, `parseSnippetResult`, `defaultRunner`, `UnityError`, `UnityRunner`.
- `snippets`: the C# behind each tool, for review and tests.
- `packageName`: `'@wawjs/ai-unity'`.

```ts
import { unityTools, unityStatus } from '@wawjs/ai-unity';

const project = 'C:/Projects/MyGame';
console.log((await unityStatus({ project })).message);
const tools = unityTools({ project });
```

## Rules for using it

- All changes go through the Editor so they can be undone there. Do not edit scene files on disk.
- Write and delete tools ask the user first through `ai-core` permissions. Do not mark them trusted.
- Unity work runs on the agent host, never in a browser or an app.
- When no Editor is ready, the tools answer with the reason and the fix (open the project, install the Pipeline
  package, leave Safe Mode). Pass that on to the user; do not retry blindly.
- `unity.material.set` creates new materials in `Assets/AIUnity/Materials`; shared materials stay unchanged.

## Traps

- Tests inject a fake runner (`run`); they never start Unity and never use the network.
- The C# in `src/snippets.ts` is sent as text to the Editor: escape user values, and keep each snippet's
  result format in step with `parseSnippetResult`.
- Tests import from `dist/`: run `npm test` (it builds first).
