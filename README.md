# ai-unity

Unity Editor tools: inspect scenes, create, move, rotate, scale and delete objects, and set materials.

Part of the [IT Kamianets AI Framework](https://ai.itkamianets.com) (AI ITKP), layer **Integrations**.
Package page: https://ai.itkamianets.com/packages/ai-unity

> Status: **initialized**. The repository, build, tests and CI are set up; the API below is planned
> and not written yet. Names and APIs may still change. Not published to npm yet.

Lets an agent work in a running Unity Editor. The first version drives the Editor through Unity's own command line and MCP server, so the Unity project needs no extra package. If a tool needs something they do not offer, a small Editor package joins the IT Kamianets 3D Engine (https://3d.itkamianets.com). This choice will be revisited once the first tools work.

## Planned API

| API | What it does |
|---|---|
| `unityTools(options)` | The Unity tools for `createAgent`, for one project. |
| `unity.scene.read` | Returns the open scene's hierarchy with transforms, components and tags. |
| `unity.object.create` | Creates a primitive, a prefab or an empty object. |
| `unity.object.transform` | Moves, rotates and scales an object. |
| `unity.object.delete` | Deletes an object. Needs the user's approval. |
| `unity.material.set` | Assigns a material or changes its color or texture. |

## Depends on / used by

- Depends on: `ai-core`
- Used by: `ai-constructor-cli` (optional)

## Development

Node.js 24 LTS, TypeScript, ESM only.

```bash
npm install
npm test      # builds to dist/ and runs node --test
```

To work on it next to an agent, clone it, `npm link` it and link it in the agent
(see [Build an agent](https://ai.itkamianets.com/docs/build-an-agent)).

## License

MIT
