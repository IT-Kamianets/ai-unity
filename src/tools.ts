import { defineTool, mcpTools, type JsonSchema, type McpServerOptions, type McpToolset, type Tool, type ToolOutput } from '@wawjs/ai-core';
import { defaultRunner, parseCliOutput, parseSnippetResult, UnityError, type UnityRunner } from './editor.js';
import * as snippets from './snippets.js';

export interface UnityOptions {
	/** The Unity project folder whose open Editor the tools drive. */
	project: string;
	/** The Unity CLI command. Default `unity`. */
	command?: string;
	/** Milliseconds one Editor call may take. Default 60000. */
	timeoutMs?: number;
	/** Replace how the CLI is run (tests). */
	run?: UnityRunner;
}

const vec: JsonSchema = {
	type: 'object',
	properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } },
	required: ['x', 'y', 'z'],
	additionalProperties: false,
};

const show = (v?: snippets.Vec3) => (v ? `(${v.x}, ${v.y}, ${v.z})` : '');

/** Runs a C# snippet in the open Editor and returns its JSON result. */
export function editorClient(options: UnityOptions) {
	const run = options.run ?? defaultRunner(options.command);
	const timeoutMs = options.timeoutMs ?? 60_000;
	const target = ['--project-path', options.project];
	return {
		async eval(code: string, signal?: AbortSignal): Promise<unknown> {
			const result = await run(['command', 'script', 'eval', code, ...target, '--format', 'json', '--caller', 'plugin', '--skill', 'ai-unity'], { signal, timeoutMs });
			return parseSnippetResult(parseCliOutput(result));
		},
		async status(signal?: AbortSignal): Promise<unknown> {
			return parseCliOutput(await run(['status', ...target, '--format', 'json'], { signal, timeoutMs }));
		},
	};
}

/** Turns a snippet result into tool output: `{ error }` results become errors for the model. */
function output(value: unknown): ToolOutput {
	if (value && typeof value === 'object' && 'error' in value) return { output: String((value as { error: unknown }).error), isError: true };
	return typeof value === 'string' ? value : JSON.stringify(value);
}

/** Runs a snippet; Editor problems come back to the model as errors it can explain to the user. */
async function call(client: ReturnType<typeof editorClient>, code: string, signal: AbortSignal): Promise<ToolOutput> {
	try {
		return output(await client.eval(code, signal));
	} catch (error) {
		if (error instanceof UnityError) return { output: error.message, isError: true };
		throw error;
	}
}

/** The Unity tools for createAgent, for one project. They drive its open Editor through the Unity CLI. */
export function unityTools(options: UnityOptions): Tool[] {
	const client = editorClient(options);
	return [
		defineTool<{ maxObjects?: number; maxDepth?: number; includeInactive?: boolean }>({
			name: 'unity.scene.read',
			description:
				'Reads the open scene in the Unity Editor: every object with its path (Parent/Child), active state, tag, local position, rotation (degrees) and scale, child count and components. Use it before changing the scene.',
			input: {
				type: 'object',
				properties: {
					maxObjects: { type: 'integer', minimum: 1, maximum: 5000, description: 'Default 500.' },
					maxDepth: { type: 'integer', minimum: 1, maximum: 50, description: 'Default 10.' },
					includeInactive: { type: 'boolean', description: 'Default true.' },
				},
				additionalProperties: false,
			},
			access: ['read'],
			run: (input, { signal }) =>
				call(client, snippets.sceneRead({ maxObjects: input.maxObjects ?? 500, maxDepth: input.maxDepth ?? 10, includeInactive: input.includeInactive ?? true }), signal),
		}),
		defineTool<snippets.CreateInput>({
			name: 'unity.object.create',
			description:
				'Creates an object in the open scene: a primitive (Cube, Sphere, Capsule, Cylinder, Plane, Quad), an instance of a prefab asset, or an empty object. Optionally names it, puts it under a parent path, and sets local position, rotation (degrees) and scale. Undoable in the Editor.',
			input: {
				type: 'object',
				properties: {
					primitive: { enum: snippets.PRIMITIVES },
					prefab: { type: 'string', description: 'A prefab asset path, such as Assets/Prefabs/Chair.prefab.' },
					name: { type: 'string', minLength: 1 },
					parent: { type: 'string', description: 'The path of the parent object, such as Room/Table.' },
					position: vec,
					rotation: vec,
					scale: vec,
				},
				additionalProperties: false,
			},
			access: ['write'],
			summary: (i) => `Create ${i.prefab ?? i.primitive ?? 'an empty object'}${i.name ? ` named ${i.name}` : ''}${i.parent ? ` under ${i.parent}` : ''} ${show(i.position)}`.trim(),
			run: (input, { signal }) => {
				if (input.primitive && input.prefab) return { output: 'Give either primitive or prefab, not both.', isError: true };
				return call(client, snippets.objectCreate(input), signal);
			},
		}),
		defineTool<snippets.TransformInput>({
			name: 'unity.object.transform',
			description: 'Moves, rotates (degrees) and scales an object found by its path (Parent/Child). Values are local unless space is world. Undoable in the Editor.',
			input: {
				type: 'object',
				properties: {
					path: { type: 'string', minLength: 1 },
					position: vec,
					rotation: vec,
					scale: vec,
					space: { enum: ['local', 'world'] },
				},
				required: ['path'],
				additionalProperties: false,
			},
			access: ['write'],
			summary: (i) => `Transform ${i.path}${i.position ? ` to ${show(i.position)}` : ''}${i.rotation ? ` rotation ${show(i.rotation)}` : ''}${i.scale ? ` scale ${show(i.scale)}` : ''}`,
			run: (input, { signal }) => {
				if (!input.position && !input.rotation && !input.scale) return { output: 'Give position, rotation or scale.', isError: true };
				return call(client, snippets.objectTransform(input), signal);
			},
		}),
		defineTool<{ path: string }>({
			name: 'unity.object.delete',
			description: 'Deletes an object (and its children) found by its path. Undoable in the Editor.',
			input: { type: 'object', properties: { path: { type: 'string', minLength: 1 } }, required: ['path'], additionalProperties: false },
			access: ['delete'],
			summary: ({ path }) => `Delete ${path} and its children from the open scene.`,
			run: ({ path }, { signal }) => call(client, snippets.objectDelete(path), signal),
		}),
		defineTool<snippets.MaterialInput>({
			name: 'unity.material.set',
			description:
				'Sets the material of an object with a Renderer: assigns a material asset, or changes the color (#rrggbb or a name such as red) or main texture by making a new material asset in Assets/AIUnity/Materials, so shared materials stay unchanged.',
			input: {
				type: 'object',
				properties: {
					path: { type: 'string', minLength: 1 },
					material: { type: 'string', description: 'A material asset path.' },
					color: { type: 'string' },
					texture: { type: 'string', description: 'A texture asset path.' },
				},
				required: ['path'],
				additionalProperties: false,
			},
			access: ['write'],
			summary: (i) => `Set the material of ${i.path}${i.material ? ` to ${i.material}` : ''}${i.color ? ` color ${i.color}` : ''}${i.texture ? ` texture ${i.texture}` : ''}`,
			run: (input, { signal }) => {
				if (!input.material && input.color === undefined && input.texture === undefined) return { output: 'Give material, color or texture.', isError: true };
				return call(client, snippets.materialSet(input), signal);
			},
		}),
		defineTool<Record<string, never>>({
			name: 'unity.scene.save',
			description: 'Saves the open scene to its file.',
			input: { type: 'object', additionalProperties: false },
			access: ['write'],
			summary: () => 'Save the open scene.',
			run: (_input, { signal }) => call(client, snippets.sceneSave(), signal),
		}),
		defineTool<Record<string, never>>({
			name: 'unity.editor.undo',
			description: 'Undoes the last change in the Unity Editor, like Ctrl+Z.',
			input: { type: 'object', additionalProperties: false },
			access: ['write'],
			summary: () => 'Undo the last change in the Unity Editor.',
			run: (_input, { signal }) => call(client, snippets.editorUndo(), signal),
		}),
	];
}

/** Whether a Unity Editor with the Pipeline package is open for the project. */
export async function unityStatus(options: UnityOptions): Promise<{ ready: boolean; message: string; details?: unknown }> {
	try {
		const details = await editorClient(options).status();
		return { ready: true, message: 'A Unity Editor is ready for the project.', details };
	} catch (error) {
		return { ready: false, message: error instanceof Error ? error.message : String(error) };
	}
}

/**
 * Every command the open Editor exposes, through Unity's own MCP server (`unity mcp`). Use it when
 * the agent needs more than the tools above; call `close()` when done.
 */
export function unityMcp(options: { project: string; command?: string } & Partial<Pick<McpServerOptions, 'include' | 'exclude' | 'access' | 'timeoutMs'>>): Promise<McpToolset> {
	const { project, command, ...rest } = options;
	return mcpTools({ name: 'unity', command: command ?? 'unity', args: ['mcp', '--project-path', project], ...rest });
}
