import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

// Restrict shortening to the named English vocabularies. Give a key an
// alias only if every use is a direct member access on its own dictionary.
// Dynamic keys, translation interfaces, public data and ordinary prose keep
// their original spelling. Names must agree across independently built chunks.
export function wordKeys(): Plugin {
  const keys = new Map<string, string>();
  const owners = new Map<string, string>();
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
        if (/\b_Q[0-9a-z]+\b/.test(code)) throw Error('Reserved wording alias');
        const book = /\/core\/wording\/en(-[\w-]+)?\.ts$/.test('/' + file.replaceAll('\\', '/'));
        for (const m of code.matchAll(all)) {
          const i = m.index;
          const owner = owners.get(m[0]);
          if (!owner || book && code.slice(i - 3, i) === '\n  ' && code[i + m[0].length] === ':') continue;
          if (code.slice(i - owner.length - 1, i) !== owner + '.' || /[\w$]/.test(code[i - owner.length - 2] ?? '')) owners.delete(m[0]);
        }
      }
      for (const [name, owner] of owners) if (owner) keys.set(name, '_Q' + keys.size.toString(36));
    },
    transform(code, id) {
      if (!id.includes('/src/') || !/\.tsx?$/.test(id)) return;
      if (id.includes('/core/wording/en')) code = code.replace(/^  (\w+):/gm, (s, key) => keys.has(key) ? '  ' + keys.get(key) + ':' : s);
      return code.replace(/\b([A-Z]{1,6})\.(\w+)/g, (s, name, key) => keys.has(key) && name === owners.get(key) ? name + '.' + keys.get(key) : s);
    },
  };
}
