import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '@wawjs/ai-core';
import { scriptedProvider, textStep, toolStep } from '@wawjs/ai-core/testing';
import { unityTools, unityStatus, parseCliOutput, parseSnippetResult, snippets, packageName } from '../dist/index.js';

/** A fake `unity` CLI: records calls and answers each with the next scripted result. */
function fakeRunner(answers) {
	const calls = [];
	const run = async (args) => {
		calls.push(args);
		const next = answers.shift() ?? { data: { result: '{}' } };
		if (next.raw) return next.raw;
		return { code: next.errors ? 12 : 0, stdout: JSON.stringify({ success: !next.errors, command: 'command', data: next.data ?? null, errors: next.errors ?? [], warnings: [] }), stderr: '' };
	};
	return { run, calls };
}

const tools = (answers) => {
	const fake = fakeRunner(answers);
	const list = unityTools({ project: 'C:/Projects/MyGame', run: fake.run });
	return { fake, list, byName: Object.fromEntries(list.map((t) => [t.name, t])) };
};
const ctx = { sessionId: 's', callId: 'c', signal: new AbortController().signal, cwd: '.' };

test('the entry point exports the package name', () => assert.equal(packageName, '@wawjs/ai-unity'));

test('the tools and their access levels', () => {
	const { list } = tools([]);
	assert.deepEqual(
		list.map((t) => [t.name, t.access.join(',')]),
		[
			['unity.scene.read', 'read'],
			['unity.object.create', 'write'],
			['unity.object.transform', 'write'],
			['unity.object.delete', 'delete'],
			['unity.material.set', 'write'],
			['unity.scene.save', 'write'],
			['unity.editor.undo', 'write'],
		],
	);
});

test('a tool runs script eval against the project and returns the snippet JSON', async () => {
	const scene = { scene: 'Main', path: 'Assets/Scenes/Main.unity', objects: [{ path: 'Table', position: [0, 0, 0] }] };
	const { fake, byName } = tools([{ data: { result: JSON.stringify(scene) } }]);
	const out = await byName['unity.scene.read'].run({}, ctx);
	assert.deepEqual(JSON.parse(out), scene);
	const args = fake.calls[0];
	assert.deepEqual(args.slice(0, 3), ['command', 'script', 'eval']);
	assert.ok(args.includes('--project-path') && args[args.indexOf('--project-path') + 1] === 'C:/Projects/MyGame');
	assert.ok(args.includes('--format') && args[args.indexOf('--format') + 1] === 'json');
	assert.match(args[3], /scene\.GetRootGameObjects\(\)/);
	assert.match(args[3], /< 10\)/, 'default depth');
});

test('snippet errors and Editor errors come back to the model as tool errors', async () => {
	const { byName } = tools([
		{ data: { result: JSON.stringify({ error: 'No object at Lamp' }) } },
		{ errors: [{ code: 'STATUS_NO_INSTANCES', message: 'No Unity Editor instances found.' }] },
	]);
	assert.deepEqual(await byName['unity.object.delete'].run({ path: 'Lamp' }, ctx), { output: 'No object at Lamp', isError: true });
	const offline = await byName['unity.scene.read'].run({}, ctx);
	assert.equal(offline.isError, true);
	assert.match(offline.output, /No Unity Editor instances found\. Open the project in Unity 6000\.6 and add the Pipeline package/);
});

test('tools refuse empty requests before calling Unity', async () => {
	const { fake, byName } = tools([]);
	assert.equal((await byName['unity.object.transform'].run({ path: 'A' }, ctx)).isError, true);
	assert.equal((await byName['unity.material.set'].run({ path: 'A' }, ctx)).isError, true);
	assert.equal((await byName['unity.object.create'].run({ primitive: 'Cube', prefab: 'Assets/a.prefab' }, ctx)).isError, true);
	assert.equal(fake.calls.length, 0);
});

test('parseCliOutput: envelope, streamed output, wrapped results, failures', () => {
	const ok = (value) => ({ code: 0, stdout: value, stderr: '' });
	assert.equal(parseCliOutput(ok(JSON.stringify({ success: true, data: { result: '6000.6.5f1' }, errors: [] }))), '6000.6.5f1');
	assert.equal(parseCliOutput(ok('{"progress":1}\n{"result":"done"}\n')), 'done');
	assert.equal(parseCliOutput(ok('"plain"')), 'plain');
	assert.throws(() => parseCliOutput({ code: 6, stdout: JSON.stringify({ success: false, errors: [{ code: 'STATUS_SAFE_MODE', message: 'Safe Mode.' }] }), stderr: '' }), /Safe Mode\. The Editor is in Safe Mode because of compile errors/);
	assert.throws(() => parseCliOutput({ code: -1, stdout: '', stderr: 'spawn unity ENOENT' }), /Unity CLI/);
	assert.throws(() => parseCliOutput({ code: 1, stdout: '', stderr: 'boom' }), /boom/);
	assert.deepEqual(parseSnippetResult('{"a":1}'), { a: 1 });
	assert.equal(parseSnippetResult('hello'), 'hello');
});

test('generated C#: literals are escaped, every change is recorded with Undo', () => {
	assert.equal(snippets.cs('a "quoted" name'), '@"a ""quoted"" name"');
	assert.equal(snippets.cs(undefined), 'null');
	assert.equal(snippets.csFloat(1.5), '1.5f');
	assert.equal(snippets.csFloat(-0.25), '-0.25f');
	assert.throws(() => snippets.csFloat(Number.NaN), /finite/);

	const create = snippets.objectCreate({ primitive: 'Cube', name: 'Red "Box"', parent: 'Room/Table', position: { x: 0, y: 1.2, z: 0 } });
	assert.match(create, /UnityEngine\.PrimitiveType\.Cube/);
	assert.match(create, /Undo\.RegisterCreatedObjectUndo/);
	assert.match(create, /Undo\.SetTransformParent/);
	assert.match(create, /go\.name = @"Red ""Box""";/);
	assert.match(create, /new UnityEngine\.Vector3\(0f, 1\.2f, 0f\)/);
	assert.doesNotMatch(create, /^using /m, 'no using lines in a statement body');

	const prefab = snippets.objectCreate({ prefab: 'Assets/Chair.prefab' });
	assert.match(prefab, /PrefabUtility\.InstantiatePrefab/);

	assert.match(snippets.objectTransform({ path: 'A', position: { x: 1, y: 2, z: 3 }, space: 'world' }), /Undo\.RecordObject\(go\.transform[\s\S]*go\.transform\.position = /);
	assert.match(snippets.objectTransform({ path: 'A', rotation: { x: 0, y: 90, z: 0 } }), /localEulerAngles = /);
	assert.match(snippets.objectDelete('A/B'), /Undo\.DestroyObjectImmediate\(go\)/);

	const material = snippets.materialSet({ path: 'Cube', color: '#ff0000' });
	assert.match(material, /ColorUtility\.TryParseHtmlString\(@"#ff0000"/);
	assert.match(material, /Assets\/AIUnity\/Materials/);
	assert.match(material, /Undo\.RecordObject\(renderer/);
	assert.doesNotMatch(snippets.materialSet({ path: 'Cube', material: 'Assets/M.mat' }), /CreateAsset/, 'assigning an asset makes no copy');
	assert.match(snippets.editorUndo(), /Undo\.PerformUndo\(\)/);
	for (const code of [create, prefab, snippets.objectDelete('A'), material]) {
		assert.match(code, /Undo\.IncrementCurrentGroup\(\);\nvar undoGroup = UnityEditor\.Undo\.GetCurrentGroup\(\);\nUnityEditor\.Undo\.SetCurrentGroupName\(@"AI: /, 'each change opens its own Undo group');
		assert.match(code, /CollapseUndoOperations\(undoGroup\);\nUnityEditor\.Undo\.IncrementCurrentGroup\(\);\nreturn /, 'and closes it before returning');
	}
	assert.match(snippets.sceneSave(), /EditorSceneManager\.SaveScene\(scene\)/);
});

test('generated C# has balanced braces, parentheses and quotes', () => {
	const all = [
		snippets.sceneRead({ maxObjects: 10, maxDepth: 3, includeInactive: false }),
		snippets.objectCreate({ primitive: 'Sphere', name: 'x', parent: 'p', position: { x: 1, y: 2, z: 3 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } }),
		snippets.objectTransform({ path: 'p', position: { x: 1, y: 2, z: 3 } }),
		snippets.objectDelete('p'),
		snippets.materialSet({ path: 'p', color: 'red', texture: 'Assets/t.png' }),
		snippets.sceneSave(),
		snippets.editorUndo(),
	];
	for (const code of all) {
		// Drop string literals (normal and verbatim) and char literals, then count brackets.
		const stripped = code.replace(/@"(?:[^"]|"")*"/g, '""').replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/'(?:\\.|[^'\\])'/g, "''");
		for (const [open, close] of ['{}', '()', '[]']) {
			assert.equal(stripped.split(open).length, stripped.split(close).length, `${open}${close} unbalanced in:\n${code}`);
		}
		assert.match(code.trim(), /return [^;]+;$/, 'ends with a return');
	}
});

test('an agent builds a scene through the tools', async () => {
	const { fake, list } = tools([
		{ data: { result: JSON.stringify({ scene: 'Main', objects: [{ path: 'Table', position: [0, 0, 0] }] }) } },
		{ data: { result: JSON.stringify({ created: 'Cube', position: [0, 1.2, 0] }) } },
		{ data: { result: JSON.stringify({ path: 'Cube', material: 'Assets/AIUnity/Materials/Cube.mat', created: 'Assets/AIUnity/Materials/Cube.mat' }) } },
	]);
	const provider = scriptedProvider([
		toolStep('unity.scene.read', {}),
		toolStep('unity.object.create', { primitive: 'Cube', position: { x: 0, y: 1.2, z: 0 } }),
		toolStep('unity.material.set', { path: 'Cube', color: 'red' }),
		textStep('The red cube is on the table; undo it in Unity with Ctrl+Z.'),
	]);
	const asked = [];
	const result = await createAgent({ name: 'u', provider, tools: list }).run('Put a red cube on the table', { approve: async (r) => (asked.push(r.summary), { approved: true }) });
	assert.equal(result.stopReason, 'end');
	assert.equal(fake.calls.length, 3);
	assert.deepEqual(asked, ['Create Cube (0, 1.2, 0)', 'Set the material of Cube color red']);
});

test('unityStatus reports a missing Editor without throwing', async () => {
	const fake = fakeRunner([{ errors: [{ code: 'STATUS_NO_INSTANCES', message: 'No Unity Editor instances found.' }] }]);
	const status = await unityStatus({ project: 'P', run: fake.run });
	assert.equal(status.ready, false);
	assert.match(status.message, /Pipeline package/);
	assert.deepEqual(fake.calls[0].slice(0, 1), ['status']);
});
