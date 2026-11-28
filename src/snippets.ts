/**
 * C# snippets run in the Editor through `unity command script eval`. Each is a statement body that
 * returns a JSON string. Names are fully qualified because a snippet has no `using` lines. Every
 * change is recorded with UnityEditor.Undo so the user can undo it in the Editor.
 */

export interface Vec3 {
	x: number;
	y: number;
	z: number;
}

/** A C# string literal (verbatim), or `null`. */
export const cs = (value: string | undefined | null): string => (value === undefined || value === null ? 'null' : `@"${value.replaceAll('"', '""')}"`);

/** A C# float literal in invariant culture. */
export const csFloat = (n: number): string => {
	if (!Number.isFinite(n)) throw new Error(`not a finite number: ${n}`);
	return `${n}f`.replace(/^(-?)\./, '$10.');
};

export const csVec = (v: Vec3): string => `new UnityEngine.Vector3(${csFloat(v.x)}, ${csFloat(v.y)}, ${csFloat(v.z)})`;

/** Shared helpers: JSON quoting, numbers, vectors, paths and finding an object by its path. */
const PRELUDE = `
System.Func<string, string> Q = s => s == null ? "null" : "\\"" + s.Replace("\\\\", "\\\\\\\\").Replace("\\"", "\\\\\\"").Replace("\\n", "\\\\n").Replace("\\r", "\\\\r").Replace("\\t", "\\\\t") + "\\"";
System.Func<float, string> F = f => f.ToString("0.####", System.Globalization.CultureInfo.InvariantCulture);
System.Func<UnityEngine.Vector3, string> V = v => "[" + F(v.x) + "," + F(v.y) + "," + F(v.z) + "]";
System.Func<string, string> Err = m => "{\\"error\\":" + Q(m) + "}";
var scene = UnityEngine.SceneManagement.SceneManager.GetActiveScene();
System.Func<UnityEngine.Transform, string> PathOf = t => {
	var p = t.name;
	for (var up = t.parent; up != null; up = up.parent) p = up.name + "/" + p;
	return p;
};
System.Func<string, UnityEngine.GameObject> Find = path => {
	var parts = path.Trim('/').Split('/');
	foreach (var root in scene.GetRootGameObjects()) {
		if (root.name != parts[0]) continue;
		if (parts.Length == 1) return root;
		var found = root.transform.Find(string.Join("/", parts, 1, parts.Length - 1));
		if (found != null) return found.gameObject;
	}
	return null;
};
`;

const body = (code: string) => `${PRELUDE}${code}`.trim();

/**
 * A snippet that changes the scene: its Undo records go into one named group of their own, so
 * unity.editor.undo (Ctrl+Z) undoes exactly this change, also when calls arrive back to back.
 */
const changing = (label: string, code: string) => {
	const end = code.lastIndexOf('\nreturn ');
	if (end < 0) throw new Error('a changing snippet must end with a return');
	const open = `UnityEditor.Undo.IncrementCurrentGroup();\nvar undoGroup = UnityEditor.Undo.GetCurrentGroup();\nUnityEditor.Undo.SetCurrentGroupName(${cs(label)});\n`;
	const close = '\nUnityEditor.Undo.CollapseUndoOperations(undoGroup);\nUnityEditor.Undo.IncrementCurrentGroup();';
	return body(`${open}${code.slice(0, end)}${close}${code.slice(end)}`);
};

export function sceneRead(options: { maxObjects: number; maxDepth: number; includeInactive: boolean }): string {
	return body(`
var sb = new System.Text.StringBuilder();
var count = 0;
var truncated = false;
var stack = new System.Collections.Generic.Stack<System.Tuple<UnityEngine.Transform, int>>();
var roots = scene.GetRootGameObjects();
for (var i = roots.Length - 1; i >= 0; i--) stack.Push(System.Tuple.Create(roots[i].transform, 0));
while (stack.Count > 0) {
	var item = stack.Pop();
	var t = item.Item1;
	var go = t.gameObject;
	if (!${options.includeInactive ? 'true' : 'false'} && !go.activeInHierarchy) continue;
	if (count >= ${options.maxObjects}) { truncated = true; break; }
	if (count > 0) sb.Append(",");
	count++;
	var components = new System.Collections.Generic.List<string>();
	foreach (var c in go.GetComponents<UnityEngine.Component>()) if (c != null && !(c is UnityEngine.Transform)) components.Add(Q(c.GetType().Name));
	sb.Append("{\\"path\\":" + Q(PathOf(t)) + ",\\"active\\":" + (go.activeSelf ? "true" : "false") + ",\\"tag\\":" + Q(go.tag)
		+ ",\\"position\\":" + V(t.localPosition) + ",\\"rotation\\":" + V(t.localEulerAngles) + ",\\"scale\\":" + V(t.localScale)
		+ ",\\"children\\":" + t.childCount + ",\\"components\\":[" + string.Join(",", components) + "]}");
	if (item.Item2 + 1 < ${options.maxDepth}) for (var i = t.childCount - 1; i >= 0; i--) stack.Push(System.Tuple.Create(t.GetChild(i), item.Item2 + 1));
	else if (t.childCount > 0) truncated = true;
}
return "{\\"scene\\":" + Q(scene.name) + ",\\"path\\":" + Q(scene.path) + ",\\"dirty\\":" + (scene.isDirty ? "true" : "false")
	+ ",\\"truncated\\":" + (truncated ? "true" : "false") + ",\\"objects\\":[" + sb + "]}";
`);
}

export const PRIMITIVES = ['Cube', 'Sphere', 'Capsule', 'Cylinder', 'Plane', 'Quad'] as const;

export interface CreateInput {
	primitive?: (typeof PRIMITIVES)[number];
	prefab?: string;
	name?: string;
	parent?: string;
	position?: Vec3;
	rotation?: Vec3;
	scale?: Vec3;
}

export function objectCreate(input: CreateInput): string {
	const label = `AI: create ${input.name ?? input.primitive ?? 'object'}`;
	const make = input.prefab
		? `var asset = UnityEditor.AssetDatabase.LoadAssetAtPath<UnityEngine.GameObject>(${cs(input.prefab)});
if (asset == null) return Err("No prefab at " + ${cs(input.prefab)});
go = (UnityEngine.GameObject)UnityEditor.PrefabUtility.InstantiatePrefab(asset, scene);`
		: input.primitive
			? `go = UnityEngine.GameObject.CreatePrimitive(UnityEngine.PrimitiveType.${input.primitive});`
			: `go = new UnityEngine.GameObject(${cs(input.name ?? 'GameObject')});`;
	return changing(label, `
UnityEngine.GameObject go;
${make}
UnityEditor.Undo.RegisterCreatedObjectUndo(go, "AI: create " + go.name);
${input.name ? `go.name = ${cs(input.name)};` : ''}
${
	input.parent
		? `var parent = Find(${cs(input.parent)});
if (parent == null) { UnityEditor.Undo.DestroyObjectImmediate(go); return Err("No object at " + ${cs(input.parent)}); }
UnityEditor.Undo.SetTransformParent(go.transform, parent.transform, "AI: set parent");`
		: ''
}
${input.position ? `go.transform.localPosition = ${csVec(input.position)};` : ''}
${input.rotation ? `go.transform.localEulerAngles = ${csVec(input.rotation)};` : ''}
${input.scale ? `go.transform.localScale = ${csVec(input.scale)};` : ''}
UnityEditor.Selection.activeGameObject = go;
UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(go.scene);
return "{\\"created\\":" + Q(PathOf(go.transform)) + ",\\"position\\":" + V(go.transform.position) + "}";
`);
}

export interface TransformInput {
	path: string;
	position?: Vec3;
	rotation?: Vec3;
	scale?: Vec3;
	space?: 'local' | 'world';
}

export function objectTransform(input: TransformInput): string {
	const world = input.space === 'world';
	return changing(`AI: transform ${input.path}`, `
var go = Find(${cs(input.path)});
if (go == null) return Err("No object at " + ${cs(input.path)});
UnityEditor.Undo.RecordObject(go.transform, "AI: transform " + go.name);
${input.position ? `go.transform.${world ? 'position' : 'localPosition'} = ${csVec(input.position)};` : ''}
${input.rotation ? `go.transform.${world ? 'eulerAngles' : 'localEulerAngles'} = ${csVec(input.rotation)};` : ''}
${input.scale ? `go.transform.localScale = ${csVec(input.scale)};` : ''}
UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(go.scene);
return "{\\"path\\":" + Q(PathOf(go.transform)) + ",\\"position\\":" + V(go.transform.localPosition) + ",\\"rotation\\":" + V(go.transform.localEulerAngles) + ",\\"scale\\":" + V(go.transform.localScale) + "}";
`);
}

export function objectDelete(path: string): string {
	return changing(`AI: delete ${path}`, `
var go = Find(${cs(path)});
if (go == null) return Err("No object at " + ${cs(path)});
var name = PathOf(go.transform);
var owner = go.scene;
UnityEditor.Undo.DestroyObjectImmediate(go);
UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(owner);
return "{\\"deleted\\":" + Q(name) + "}";
`);
}

export interface MaterialInput {
	path: string;
	/** An existing material asset, such as `Assets/Materials/Wood.mat`. */
	material?: string;
	/** A color as `#rrggbb` or `#rrggbbaa`, or a color name Unity knows (`red`). */
	color?: string;
	/** A texture asset for the main map. */
	texture?: string;
}

/**
 * Assigns a material asset, or makes a new material asset (a copy of the current one, in
 * Assets/AIUnity/Materials) with a new color or texture, so shared materials are never changed.
 */
export function materialSet(input: MaterialInput): string {
	const recolor = input.color !== undefined || input.texture !== undefined;
	return changing(`AI: material ${input.path}`, `
var go = Find(${cs(input.path)});
if (go == null) return Err("No object at " + ${cs(input.path)});
var renderer = go.GetComponent<UnityEngine.Renderer>();
if (renderer == null) return Err(go.name + " has no Renderer to show a material.");
UnityEngine.Material chosen = renderer.sharedMaterial;
${
	input.material
		? `chosen = UnityEditor.AssetDatabase.LoadAssetAtPath<UnityEngine.Material>(${cs(input.material)});
if (chosen == null) return Err("No material at " + ${cs(input.material)});`
		: ''
}
var made = "";
${
	recolor
		? `UnityEngine.Material copy;
if (chosen != null) copy = new UnityEngine.Material(chosen);
else {
	var shader = UnityEngine.Shader.Find("Universal Render Pipeline/Lit");
	if (shader == null) shader = UnityEngine.Shader.Find("Standard");
	copy = new UnityEngine.Material(shader);
}
${
	input.color !== undefined
		? `UnityEngine.Color color;
if (!UnityEngine.ColorUtility.TryParseHtmlString(${cs(input.color)}, out color)) return Err("Not a color: " + ${cs(input.color)});
if (copy.HasProperty("_BaseColor")) copy.SetColor("_BaseColor", color);
if (copy.HasProperty("_Color")) copy.SetColor("_Color", color);`
		: ''
}
${
	input.texture !== undefined
		? `var texture = UnityEditor.AssetDatabase.LoadAssetAtPath<UnityEngine.Texture>(${cs(input.texture)});
if (texture == null) return Err("No texture at " + ${cs(input.texture)});
if (copy.HasProperty("_BaseMap")) copy.SetTexture("_BaseMap", texture);
if (copy.HasProperty("_MainTex")) copy.SetTexture("_MainTex", texture);`
		: ''
}
if (!UnityEditor.AssetDatabase.IsValidFolder("Assets/AIUnity")) UnityEditor.AssetDatabase.CreateFolder("Assets", "AIUnity");
if (!UnityEditor.AssetDatabase.IsValidFolder("Assets/AIUnity/Materials")) UnityEditor.AssetDatabase.CreateFolder("Assets/AIUnity", "Materials");
made = UnityEditor.AssetDatabase.GenerateUniqueAssetPath("Assets/AIUnity/Materials/" + go.name + ".mat");
UnityEditor.AssetDatabase.CreateAsset(copy, made);
chosen = copy;`
		: ''
}
UnityEditor.Undo.RecordObject(renderer, "AI: material " + go.name);
renderer.sharedMaterial = chosen;
UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(go.scene);
return "{\\"path\\":" + Q(PathOf(go.transform)) + ",\\"material\\":" + Q(chosen == null ? null : UnityEditor.AssetDatabase.GetAssetPath(chosen)) + ",\\"created\\":" + (made == "" ? "null" : Q(made)) + "}";
`);
}

export function sceneSave(): string {
	return body(`
if (string.IsNullOrEmpty(scene.path)) return Err("The scene was never saved; save it once in the Editor to give it a file.");
if (!UnityEditor.SceneManagement.EditorSceneManager.SaveScene(scene)) return Err("Unity could not save " + scene.path);
return "{\\"saved\\":" + Q(scene.path) + "}";
`);
}

export function editorUndo(): string {
	return body(`
UnityEditor.Undo.PerformUndo();
UnityEditor.Undo.IncrementCurrentGroup();
return "{\\"undone\\":true}";
`);
}
