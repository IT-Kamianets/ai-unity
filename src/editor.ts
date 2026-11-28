import { execFile } from 'node:child_process';

/** Runs the `unity` CLI; resolves with its exit code and output (never rejects for a non-zero exit). */
export type UnityRunner = (args: string[], options: { signal?: AbortSignal; timeoutMs: number }) => Promise<{ code: number; stdout: string; stderr: string }>;

export const defaultRunner =
	(command = 'unity'): UnityRunner =>
	(args, { signal, timeoutMs }) =>
		new Promise((resolve) => {
			execFile(
				command,
				args,
				{ signal, timeout: timeoutMs, windowsHide: true, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, UNITY_NO_AGENT_HINTS: '1', UNITY_NO_BANNER: '1' } },
				(error, stdout, stderr) => {
					const code = error ? (typeof (error as { code?: unknown }).code === 'number' ? ((error as { code: number }).code) : -1) : 0;
					resolve({ code, stdout: String(stdout), stderr: String(stderr) || (error && code === -1 ? error.message : '') });
				},
			);
		});

export class UnityError extends Error {
	constructor(
		message: string,
		readonly code?: string,
	) {
		super(message);
		this.name = 'UnityError';
	}
}

/** Advice for the agent when the CLI could not reach a usable Editor. */
const ADVICE: Record<string, string> = {
	STATUS_NO_INSTANCES: 'Open the project in Unity 6000.6 and add the Pipeline package once with "unity pipeline install --project-path <project>".',
	EDITOR_NOT_RUNNING: 'Open the project in the Unity Editor first.',
	STATUS_SAFE_MODE: 'The Editor is in Safe Mode because of compile errors; fix them first.',
	STATUS_PIPELINE_LOAD_PENDING: 'The Pipeline package is installed but not loaded yet; switch to the Unity window so it refreshes.',
};

/**
 * Reads the CLI's answer: the JSON envelope ({ success, data, errors }) or, for commands the Editor
 * streams itself, the command's own JSON. Returns the result value or throws a UnityError.
 */
export function parseCliOutput(result: { code: number; stdout: string; stderr: string }): unknown {
	const text = result.stdout.trim();
	let value: unknown;
	const lines = text.split(/\r?\n/).filter(Boolean);
	try {
		value = text ? JSON.parse(text) : undefined;
	} catch {
		// Streamed output: one JSON value per line; the last one is the result.
		try {
			value = lines.length ? JSON.parse(lines.at(-1)!) : undefined;
		} catch {
			value = text;
		}
	}
	if (value && typeof value === 'object' && 'success' in value && ('errors' in value || 'data' in value)) {
		const envelope = value as { success: boolean; data?: unknown; errors?: Array<{ code?: string; message?: string }> };
		if (!envelope.success) {
			const first = envelope.errors?.[0];
			const advice = first?.code ? ADVICE[first.code] : undefined;
			throw new UnityError(`${first?.message ?? 'The Unity command failed.'}${advice ? ` ${advice}` : ''}`, first?.code);
		}
		value = envelope.data;
	} else if (result.code !== 0) {
		const message = (typeof value === 'string' ? value : '') || result.stderr.trim() || `unity exited with code ${result.code}`;
		if (result.code === -1 && /ENOENT|not found|not recognized/i.test(message)) {
			throw new UnityError('The unity command is not installed. Install the Unity CLI (https://unity.com/install.sh or install.ps1) and open a new terminal.', 'CLI_MISSING');
		}
		throw new UnityError(message, String(result.code));
	}
	// script eval wraps the snippet's return value; unwrap the usual shapes.
	if (value && typeof value === 'object' && !Array.isArray(value)) {
		const v = value as Record<string, unknown>;
		for (const key of ['result', 'returnValue', 'value', 'output']) if (key in v) return v[key];
	}
	return value;
}

/** The snippet returns a JSON string; parse it when it is one. */
export function parseSnippetResult(value: unknown): unknown {
	if (typeof value !== 'string') return value;
	const trimmed = value.trim();
	if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return value;
	try {
		return JSON.parse(trimmed);
	} catch {
		return value;
	}
}
