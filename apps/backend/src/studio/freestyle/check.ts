import { FREESTYLE_MODULE_CHARACTERS, FREESTYLE_SHADOWED } from '@slovo/contracts/studio';
import { parse } from 'acorn';

/**
 * The static check of a free-style module (#2256) before it is stored. The
 * module is only parsed here, never run: it runs in a browser alone (the
 * page's sandboxed Player frame, the render browser of `studio-render`),
 * where the names below are also shadowed and the function constructors
 * locked. The check refuses every way out of the drawing API it can see in
 * the source: modules, network, storage, code from strings, the page and
 * the prototype chain.
 */

/**
 * Names a module may not mention anywhere: as a variable, a property, a key
 * or a string. They reach code from strings, the network, storage or the
 * prototype chain from any object, so `x.constructor` is as bad as
 * `constructor`.
 */
const REACHING = new Set([
  // modules and code from strings
  'require',
  'import',
  'eval',
  'Function',
  'AsyncFunction',
  'GeneratorFunction',
  'setTimeout',
  'setInterval',
  'setImmediate',
  'queueMicrotask',
  'importScripts',
  'WebAssembly',
  // network
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'WebTransport',
  'EventSource',
  'RTCPeerConnection',
  'sendBeacon',
  'Worker',
  'SharedWorker',
  'ServiceWorker',
  'serviceWorker',
  'BroadcastChannel',
  'MessageChannel',
  'postMessage',
  // storage
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'caches',
  'cookieStore',
  // the global object and the prototype chain
  'globalThis',
  'constructor',
  'prototype',
  '__proto__',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
  'getPrototypeOf',
  'setPrototypeOf',
  'prepareStackTrace',
  'captureStackTrace',
  'Reflect',
  'Proxy',
]);

/**
 * Names a module may not use as a variable, though they are fine as a key or
 * a property (`{ top: 0 }`, `box.open`): the globals of the page, and every
 * name the browser's runner shadows, which a module may not declare again.
 */
const GLOBALS = new Set<string>([
  ...REACHING,
  ...FREESTYLE_SHADOWED,
  'Image',
  'Audio',
  'navigator',
  'cookie',
  'storage',
  'ownerDocument',
  'defaultView',
]);

/** Why a module was refused: it does not compile, or it reaches past the API. */
export type ModuleCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly kind: 'compile' | 'forbidden'; readonly error: string };

interface Node {
  readonly type: string;
  readonly [key: string]: unknown;
}

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { type?: unknown }).type === 'string';

function children(node: Node): Node[] {
  return Object.entries(node).flatMap(([key, value]) => {
    if (key === 'loc' || key === 'range') return [];
    if (Array.isArray(value)) return value.filter(isNode);
    return isNode(value) ? [value] : [];
  });
}

/** A computed key the source may build a forbidden name with: a string, or text joined with `+`. */
function buildsText(key: Node): boolean {
  if (key.type === 'TemplateLiteral') return true;
  if (key.type === 'Literal') return typeof key['value'] === 'string';
  if (key.type === 'BinaryExpression' && key['operator'] === '+') {
    return [key['left'], key['right']].some((side) => isNode(side) && buildsText(side));
  }
  return key.type === 'CallExpression' || key.type === 'TaggedTemplateExpression';
}

/** Whether a node is the name of a key or a property, not a variable: `x.top`, `{ top: 0 }`, `top:` as a label. */
type Role = 'variable' | 'name';

/** The children of a node, each with its role: the plain key of a property, member or class field is a name. */
function childrenWithRoles(node: Node): [Node, Role][] {
  const named = new Set<unknown>();
  if (node.type === 'MemberExpression' && node['computed'] !== true) named.add(node['property']);
  if (
    (node.type === 'Property' && node['shorthand'] !== true) ||
    node.type === 'MethodDefinition' ||
    node.type === 'PropertyDefinition'
  ) {
    if (node['computed'] !== true) named.add(node['key']);
  }
  if (
    node.type === 'LabeledStatement' ||
    node.type === 'BreakStatement' ||
    node.type === 'ContinueStatement'
  ) {
    named.add(node['label']);
  }
  return children(node).map((child) => [child, named.has(child) ? 'name' : 'variable']);
}

function forbidden(node: Node, role: Role): string | undefined {
  switch (node.type) {
    case 'ImportExpression':
    case 'ImportDeclaration':
    case 'ExportNamedDeclaration':
    case 'ExportDefaultDeclaration':
    case 'ExportAllDeclaration':
    case 'MetaProperty':
      return 'import';
    case 'WithStatement':
      return 'with';
    case 'Identifier':
    case 'PrivateIdentifier': {
      const name = String(node['name']);
      return (role === 'name' ? REACHING : GLOBALS).has(name) ? name : undefined;
    }
    case 'Literal': {
      const value = node['value'];
      return typeof value === 'string' && REACHING.has(value.trim()) ? value.trim() : undefined;
    }
    case 'TemplateElement': {
      const value = (node['value'] as { cooked?: string | null } | undefined)?.cooked ?? '';
      return REACHING.has(value.trim()) ? value.trim() : undefined;
    }
    case 'MemberExpression': {
      const property = node['property'];
      return node['computed'] === true && isNode(property) && buildsText(property)
        ? 'a property named by text'
        : undefined;
    }
    default:
      return undefined;
  }
}

/** Checks a module: it compiles as a script, declares `function Video`, and reaches nothing forbidden. */
export function checkModule(source: string): ModuleCheck {
  if (source.trim() === '') return { ok: false, kind: 'compile', error: 'the module is empty' };
  if (source.length > FREESTYLE_MODULE_CHARACTERS) {
    return {
      ok: false,
      kind: 'compile',
      error: `the module is longer than ${String(FREESTYLE_MODULE_CHARACTERS)} characters`,
    };
  }
  let program: Node;
  try {
    program = parse(source, { ecmaVersion: 2024, sourceType: 'script' }) as unknown as Node;
  } catch (cause) {
    return {
      ok: false,
      kind: 'compile',
      error: cause instanceof Error ? cause.message : String(cause),
    };
  }
  const body = Array.isArray(program['body']) ? program['body'].filter(isNode) : [];
  const declaresVideo = body.some(
    (statement) =>
      statement.type === 'FunctionDeclaration' &&
      isNode(statement['id']) &&
      statement['id']['name'] === 'Video',
  );
  const stack: [Node, Role][] = [[program, 'variable']];
  for (let entry = stack.pop(); entry !== undefined; entry = stack.pop()) {
    const [node, role] = entry;
    const name = forbidden(node, role);
    if (name !== undefined) {
      return { ok: false, kind: 'forbidden', error: `the module may not use ${name}` };
    }
    stack.push(...childrenWithRoles(node));
  }
  if (!declaresVideo) {
    return { ok: false, kind: 'compile', error: 'the module declares no top-level function Video' };
  }
  return { ok: true };
}

/** The module in a reply: the first fenced code block, or the whole reply when it has none. */
export function readModule(reply: string): string {
  const fenced = /```(?:[a-z]*)\n([\s\S]*?)```/i.exec(reply);
  return (fenced?.[1] ?? reply).trim();
}
