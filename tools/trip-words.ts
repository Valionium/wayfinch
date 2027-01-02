import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { normalizePath, type Plugin } from 'vite';

// These editors already open on demand. Keep a single offline catalog for
// their English phrases (also the German lookup keys), like the lesson data.
// Source, type checking and translations still use readable say('…') calls.
const panels = ['alternatives', 'battery', 'calendar', 'day-plan', 'group', 'journal', 'library', 'meals',
  'navigation', 'night', 'packing-list', 'personal-pace', 'proposals', 'recap', 'replan', 'trip-budget', 'variants'];
const binding = '__wfTripWords';

export function phrases(name: string, code: string) {
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
  const uses: { start: number; end: number; text: string }[] = [];
  function argument(node: ts.Expression) {
    if (ts.isStringLiteral(node) && node.text.length >= 10)
      uses.push({ start: node.getStart(file), end: node.end, text: node.text });
    if (ts.isConditionalExpression(node)) {
      argument(node.whenTrue);
      argument(node.whenFalse);
    }
  }
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
      (node.expression.text === 'say' || node.expression.text === 'translate' || node.expression.text === 'tripText') && node.arguments[0])
      argument(node.arguments[0]);
    ts.forEachChild(node, visit);
  }
  visit(file);
  return uses.sort((a, b) => b.start - a.start);
}

export function tripWords(): Plugin {
  const inputs = new Set<string>();
  const entries = new Map<string, number>();
  let url = '';
  return {
    name: 'wf-trip-words', apply: 'build', enforce: 'pre',
    configResolved(config) {
      for (const panel of panels) inputs.add(normalizePath(resolve(config.root, 'src/ui/trip/' + panel + '.tsx')));
    },
    buildStart() {
      entries.clear();
      for (const path of inputs) {
        this.addWatchFile(path);
        for (const { text } of phrases(path, readFileSync(path, 'utf8')).reverse())
          if (!entries.has(text)) entries.set(text, entries.size);
      }
      const source = JSON.stringify([...entries.keys()]);
      const hash = createHash('sha256').update(source).digest('hex').slice(0, 12);
      const fileName = 'assets/en-planning-' + hash + '.json';
      this.emitFile({ type: 'asset', source, fileName });
      url = '/' + fileName;
    },
    transform(code, path) {
      if (normalizePath(path).endsWith('/src/ui/trip/editor.ts'))
        return 'const __WF_PLANNING_FILE__ = ' + JSON.stringify({ url, size: entries.size }) + ';\n' + code;
      if (!inputs.has(normalizePath(path))) return;
      if (code.includes(binding)) throw new Error('Trip words name collision');
      for (const { text, start, end } of phrases(path, code)) {
        const index = entries.get(text);
        if (index === undefined) throw new Error('Trip words changed during the build');
        code = code.slice(0, start) + binding + '[' + index + ']' + code.slice(end);
      }
      return "import { phrases as " + binding + " } from './editor.ts';\n" + code;
    },
  };
}
