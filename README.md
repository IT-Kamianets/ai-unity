# ai-unity

Unity Editor tools for agents of the [IT Kamianets AI Framework](https://ai.itkamianets.com) (AI ITKP):
read the open scene, create, move, rotate, scale and delete objects, set materials, save and undo.
Layer **Integrations**.

> Status: **0.1.1**, on npm as `@wawjs/ai-unity`. Every tool was run against a real headless Unity 6000.6.5 Editor with the Pipeline
> package 1.0.1 (create, parent, local and world transforms, material copies, delete, step-by-step undo);
> unit tests run against a fake CLI.

## How it talks to Unity

No Unity-side package of our own: the tools use Unity's own [CLI](https://unity.com) (`unity`), which
drives an **open** Editor through the project's Pipeline package (`com.unity.pipeline`, Unity 6.0+). Each
tool sends a short C# snippet with `unity command script eval --project-path <project>` and reads a JSON
answer. Every change is recorded with `UnityEditor.Undo`, so the user can undo it in the Editor (Ctrl+Z).

Setup on the agent host, once per project:

```bash
unity pipeline install --project-path C:/Projects/MyGame   # adds com.unity.pipeline
unity open C:/Projects/MyGame                               # or open it from the Hub
unity status --project-path C:/Projects/MyGame              # state "ready"
```

## Install

```bash
npm install @wawjs/ai-unity
```

Node.js 24, [`@wawjs/ai-core`](https://github.com/IT-Kamianets/ai-core), the Unity CLI, and a Unity 6000.6 Editor
with the project open.

## Use it

```ts
import { createAgent } from '@wawjs/ai-core';
import { unityTools, unityStatus } from '@wawjs/ai-unity';

const project = 'C:/Projects/MyGame';
console.log((await unityStatus({ project })).message);
const agent = createAgent({ name: 'my-agent', provider, tools: [...unityTools({ project })] });
```

| Tool | Access | What it does |
|---|---|---|
| `unity.scene.read` | read | The open scene: every object's path (`Parent/Child`), active state, tag, local position, rotation (degrees), scale, child count and components. |
| `unity.object.create` | write | A primitive (Cube, Sphere, Capsule, Cylinder, Plane, Quad), a prefab instance or an empty object, with name, parent, position, rotation and scale. |
| `unity.object.transform` | write | Moves, rotates and scales an object, local or world. |
| `unity.object.delete` | delete | Deletes an object and its children. |
| `unity.material.set` | write | Assigns a material asset, or a new color or texture as a new material in `Assets/AIUnity/Materials` (shared materials stay unchanged). |
| `unity.scene.save` | write | Saves the open scene. |
| `unity.editor.undo` | write | Undoes the last change. |

Write and delete tools ask the user first (`ai-core` permissions). When no Editor is ready, the tools
answer the model with the reason and the fix (open the project, install the Pipeline package, leave Safe
Mode).

| API | What it does |
|---|---|
| `unityTools({ project, command?, timeoutMs?, run? })` | The tools above for one project. |
| `unityStatus({ project })` | `{ ready, message }`: whether an Editor with the Pipeline package is open. |
| `unityMcp({ project, include?, exclude? })` | Every command the open Editor exposes, through Unity's own MCP server (`unity mcp`), as ai-core tools. Call `close()` when done. |
| `snippets` | The C# behind each tool, for review and tests. |

## Development

```bash
npm install
npm test   # tools against a fake unity CLI; C# snippets checked for structure
```

## Contributing

Every change ships through a pull request with a changeset. Merging the "chore(release): publish" pull
request that Changesets opens publishes to npm with provenance. See [CONTRIBUTING.md](CONTRIBUTING.md). For
coding agents, see [AI.md](AI.md); breaking changes are in [BREAKING.md](BREAKING.md).

## License

MIT
