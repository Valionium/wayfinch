import { createHash } from 'node:crypto';
import { parseAst, type ESTree, type Plugin } from 'vite';
import { layouts } from '../src/ui/element.ts';

const ids = new Map(layouts.map((key, index) => [key, index]));

// Only compress a complete, known layout of a DOM element. Standalone
// expressions are copied in place. Components, spreads and computed keys
// keep normal Preact behavior and there is no runtime template evaluation.
export function compactElements(code: string, catalogue = false) {
  const edits: [number, number, string][] = [];
  function describe(node: ESTree.Node) {
    if (node.type !== 'CallExpression') return;
    if (node.callee.type !== 'Identifier' || node.callee.name !== 'wfH' || node.optional) return;
    const [tag, props] = node.arguments;
    if (tag?.type !== 'Literal' || typeof tag.value !== 'string' || !/^[a-z0-9]+$/.test(tag.value)) return;
    let generic = tag.value, specific = tag.value;
    const values: { value: ESTree.Node; fixed: boolean }[] = [];
    if (props?.type === 'ObjectExpression' && props.properties.length) {
      for (const p of props.properties) {
        if (p.type !== 'Property' || p.computed || p.method || p.kind !== 'init') return;
        const key = p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' ? p.key.value : null;
        if (typeof key !== 'string' || !/^[\w-]+$/.test(key)) return;
        const { value } = p;
        const literal = value.type === 'Literal' && typeof value.value === 'string' && /^[\w -]+$/.test(value.value) ? value.value : '';
        generic += ' ' + key;
        specific += ' ' + key + (literal ? '=' + literal.replaceAll(' ', '~') : '');
        values.push({ value, fixed: !!literal });
      }
    } else if (props?.type !== 'Literal' || props.value !== null) return;
    // Keep selectors, non-DOM keys and free-form values outside the layout.
    // These are static tag and attribute declarations, never expressions.
    const safe = !/ (?:data-|id\b|constructor\b|__proto__|dangerouslySetInnerHTML)/.test(specific);
    return { generic, specific, values, safe, end: props.end };
  }
  // Preorder rows name intrinsic elements and count their immediate children.
  // An empty row is one opaque child expression. Attribute slots come first,
  // as in JSX. Leave iterators and component boundaries intact.
  function tree(node: ESTree.Node, rows: string[], slots: ESTree.Node[]) {
    const shape = describe(node);
    if (shape?.safe && node.type === 'CallExpression' && !node.arguments.some(a => a.type === 'SpreadElement')) {
      rows.push(shape.specific + ':' + (node.arguments.length - 2));
      for (const { value, fixed } of shape.values) if (!fixed) slots.push(value);
      for (const child of node.arguments.slice(2)) tree(child, rows, slots);
    } else {
      rows.push('');
      slots.push(node);
    }
  }
  function replace(node: ESTree.CallExpression) {
    const shape = describe(node);
    if (!shape) return;
    const { generic, specific, values, safe } = shape;
    if (catalogue && safe && node.arguments.length > 2) {
      const rows: string[] = [], slots: ESTree.Node[] = [];
      tree(node, rows, slots);
      if (rows.slice(1).some(Boolean)) {
        let prefix = 'wfElement(__screenFrame(' + JSON.stringify(rows.join('|')) + ')';
        let from = node.start;
        for (const slot of slots) {
          edits.push([from, slot.start, prefix + ',(']);
          visit(slot);
          from = slot.end;
          prefix = ')';
        }
        edits.push([from, node.end, prefix + ')']);
        return true;
      }
    }
    const sheet = catalogue && specific.length >= 14 && safe;
    const full = ids.get(specific) ?? (sheet ? '__screenFrame(' + JSON.stringify(specific) + ')' : undefined);
    const index = full ?? ids.get(generic);
    if (index === undefined) return;
    let prefix = 'wfElement(' + index;
    let from = node.start;
    for (const { value, fixed } of values) {
      if (fixed && full !== undefined) continue;
      edits.push([from, value.start, prefix + ',(']);
      prefix = ')';
      from = value.end;
    }
    edits.push([from, shape.end, prefix]);
  }
  function visit(node: ESTree.Node) {
    if (node.type === 'CallExpression' && replace(node)) return;
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) visit(item);
      } else if (child?.type) visit(child);
    }
  }
  visit(parseAst(code));
  for (const [from, to, str] of edits.sort((a, b) => b[0] - a[0])) code = code.slice(0, from) + str + code.slice(to);
  return code;
}

// The startup layouts are ordered static attributes, just like the layouts
// shipped with lazy screen catalogues. Inline them so rendering never waits
// on a second request. Any change to their order also invalidates the reader.
const attributes = JSON.stringify(layouts).replaceAll('<', '\\u003c');
const sheetId = 'wf-layouts-' + createHash('sha256').update(attributes).digest('hex').slice(0, 16);

export const compactJsx: Plugin = {
  name: 'wf-compact-jsx', apply: 'build', enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler: () => [{ tag: 'script', attrs: { id: sheetId, type: 'application/json' }, children: attributes, injectTo: 'head' }],
  },
  transform(code, id) {
    if (id.endsWith('/src/ui/element.ts')) {
      const field = /(?:export )?const layouts = \[[\s\S]*?\];/;
      if (!field.test(code)) throw Error('Missing JSX layout catalogue');
      return code.replace(field, 'const layouts = JSON.parse(document.getElementById("' + sheetId + '").textContent);');
    }
    if (!id.endsWith('.tsx') || !code.includes('wfH(')) return;
    if (code.includes('wfElement')) throw Error('Reserved JSX helper name');
    // Only the panels already served with a screen catalogue. Do not
    // introduce another fetch or a new dependency during startup.
    const sheet = /\/src\/(?:ui\/(?:finch\/(?:panel|assistant)|you\/[\w-]+|carry-check|tab-top|trip\/(?!trip\.|route-map\.|journal\.|recap\.|personal-pace\.|bike-hint\.|offline-status\.|day-plan\.)[\w-]+)|tools\/(?:tyre|finder|learn|care)\/[\w-]+)\.tsx$/.test(id.replaceAll('\\', '/'));
    const result = compactElements(code, sheet);
    if (result !== code) return "import { element as wfElement } from '/src/ui/element.ts';\n" + result;
  },
};
