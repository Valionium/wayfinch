import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import ts from 'typescript';

function fields(id: string, code: string, visit: (owner: string, key: string, property: ts.PropertyAssignment) => void) {
  const file = ts.createSourceFile(id, code, ts.ScriptTarget.Latest);
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      const object = decl.initializer && ts.isAsExpression(decl.initializer) ? decl.initializer.expression : decl.initializer;
      if (!object || !ts.isObjectLiteralExpression(object)) continue;
      for (const p of object.properties)
        if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name)) visit(decl.name.getText(file), p.name.text, p);
    }
  }
}

// Restrict shortening to the named English vocabularies. Give a key an
// alias only if every use is a direct member access on its own dictionary.
// Dynamic keys, translation interfaces, public data and ordinary prose keep
// their original spelling. Names must agree across independently built chunks.
export function wordKeys(shell = false): Plugin {
  const keys = new Map<string, string>();
  const slots = new Map<string, number>();
  let text = '', bookId = '';
  const owners = new Map<string, string>();
  const used = new Set<string>();
  return {
    name: 'wf-vocabulary-keys', apply: 'build', enforce: 'pre',
    configResolved({ root }) {
      const dir = join(root, 'src');
      const books = join(dir, 'core', 'wording');
      for (const file of readdirSync(books).sort()) {
        if (!/^en(-[\w-]+)?\.ts$/.test(file)) continue;
        const code = readFileSync(join(books, file), 'utf8');
        for (const group of code.matchAll(/^export const ([A-Z]{1,6}) = \{([\s\S]*?)^\}/gm)) {
          for (const field of group[2]!.matchAll(/^  ([a-z]\w*[A-Z]\w+):/gm)) {
            const name = field[1]!;
            // The screen text pass identifies these keys to keep installation
            // help available when the translation data cannot be fetched.
            if (name.startsWith('youInstall')) continue;
            owners.set(name, owners.has(name) ? '' : group[1]!);
          }
        }
      }
      const all = new RegExp('\\b(' + [...owners.keys()].join('|') + ')\\b', 'g');
      for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
        if (!/\.tsx?$/.test(file)) continue;
        const code = readFileSync(join(dir, file), 'utf8');
        const book = /\/core\/wording\/en(-[\w-]+)?\.ts$/.test('/' + file.replaceAll('\\', '/'));
        if (book && /\b_[0-9a-z]+\b/.test(code) || /\b[A-Z]{1,6}\._[0-9a-z]+\b/.test(code)) throw Error('Reserved wording alias');
        for (const m of code.matchAll(all)) {
          const i = m.index;
          const owner = owners.get(m[0]);
          if (!owner || book && code.slice(i - 3, i) === '\n  ' && code[i + m[0].length] === ':') continue;
          if (code.slice(i - owner.length - 1, i) !== owner + '.' || /[\w$]/.test(code[i - owner.length - 2] ?? '')) owners.delete(m[0]);
          else used.add(m[0]);
        }
      }
      for (const [name, owner] of owners) if (owner && used.has(name)) keys.set(name, '_' + keys.size.toString(36));
      if (!shell) return;
      // Private text on the first screen needs no property names on the wire.
      // Keep public/dynamic words, functions and the first bike hint in JS.
      // Record the positions before transform so lazy import order cannot affect them.
      const path = join(books, 'en.ts');
      const labels: (string | string[])[] = [];
      fields(path, readFileSync(path, 'utf8'), (owner, name, p) => {
        if (owner !== 'W' || !keys.has(name) || owners.get(name) !== owner || name.startsWith('bikeHint')) return;
        const value = p.initializer;
        if (ts.isStringLiteral(value)) slots.set(name, labels.push(value.text) - 1);
        // Text fragments with one plain substitution per parameter, in
        // declaration order. Leave all formatting and optional arguments alone.
        if (!ts.isArrowFunction(value) || !ts.isTemplateExpression(value.body) || value.modifiers?.length) return;
        const { head, templateSpans } = value.body;
        if (templateSpans.length !== value.parameters.length || !templateSpans.every(({ expression }, i) => {
          const param = value.parameters[i]!;
          return !param.initializer && !param.dotDotDotToken && !param.questionToken && ts.isIdentifier(param.name)
            && ts.isIdentifier(expression) && expression.text === param.name.text;
        })) return;
        slots.set(name, labels.push([head.text, ...templateSpans.map(s => s.literal.text)]) - 1);
      });
      if (!labels.length) throw Error('No startup labels');
      // A literal </script> must never close the inert JSON data block.
      text = JSON.stringify(labels).replaceAll('<', '\\u003c');
      bookId = 'wf-en-' + createHash('sha256').update(text).digest('hex').slice(0, 16);
    },
    transformIndexHtml: {
      order: 'post',
      handler: () => shell ? [{ tag: 'script', attrs: { type: 'application/json', id: bookId }, children: text, injectTo: 'head' }] : [],
    },
    transform(code, id) {
      if (!id.includes('/src/') || !/\.tsx?$/.test(id)) return;
      if (id.includes('/core/wording/en')) {
        // Only omit unused, side-effect-free entries in already private vocabularies.
        // Leave dynamic lookups and all shared keys intact.
        const omit: ts.Node[] = [];
        fields(id, code, (owner, name, p) => {
          if (owners.get(name) === owner && (!used.has(name) || slots.has(name))
            && (ts.isStringLiteral(p.initializer) || ts.isArrowFunction(p.initializer))) omit.push(p);
        });
        for (const p of omit.reverse()) code = code.slice(0, p.pos) + code.slice(p.end).replace(/^\s*,/, '');
        if (shell && id.endsWith('/core/wording/en.ts')) {
          const head = 'export const W = {';
          if (!code.includes(head)) throw Error('Missing startup dictionary');
          const data = 'JSON.parse(document.getElementById("' + bookId + '").textContent)';
          const format = 'parts=>Array.isArray(parts)?(...values)=>parts.reduce((s,p,i)=>s+`${values[i-1]}`+p):parts';
          code = code.replace(head, head + '...' + data + '.map(' + format + '),');
        }
        code = code.replace(/^  (\w+):/gm, (s, key) => keys.has(key) ? '  ' + keys.get(key) + ':' : s);
      }
      return code.replace(/\b([A-Z]{1,6})\.(\w+)/g, (s, name, key) => {
        if (!keys.has(key) || name !== owners.get(key)) return s;
        return slots.has(key) ? name + '[' + slots.get(key) + ']' : name + '.' + keys.get(key);
      });
    },
  };
}
