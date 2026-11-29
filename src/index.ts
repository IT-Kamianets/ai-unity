/**
 * ai-unity: Unity Editor tools for agents of the IT Kamianets AI Framework (AI ITKP).
 * https://ai.itkamianets.com/packages/ai-unity
 */

export { unityTools, unityStatus, unityMcp, editorClient, type UnityOptions } from './tools.js';
export { parseCliOutput, parseSnippetResult, defaultRunner, UnityError, type UnityRunner } from './editor.js';
export * as snippets from './snippets.js';

/** The npm name of this package. */
export const packageName = '@wawjs/ai-unity';
