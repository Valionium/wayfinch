import { parseForESLint } from '@typescript-eslint/parser';

// The linker already assigns short names to internal exports. Let Terser
// reuse them in each consumer instead of paying for hundreds of "as" pairs.
// Only seed module bindings. Terser handles local scopes and live imports.
export function importNames(code: string) {
  const { ast, scopeManager } = parseForESLint(code, { filePath: 'chunk.js', sourceType: 'module', project: false });
  const taken = new Set(scopeManager.globalScope!.through.map(ref => ref.identifier.name));
  const props: Record<string, string> = {};
  function offer(local: string, name: string) {
    if (!/^[a-zA-Z_$][\w$]?$/.test(name) || /^(do|if|in)$/.test(name) || taken.has(name) || props['$' + local]) return;
    props['$' + local] = name;
    taken.add(name);
  }
  const imports = ast.body.filter(node => node.type === 'ImportDeclaration');
  for (const group of imports.sort((a, b) => b.specifiers.length - a.specifiers.length)) {
    for (const spec of group.specifiers) {
      if (spec.type !== 'ImportSpecifier' || spec.imported.type !== 'Identifier') continue;
      offer(spec.local.name, spec.imported.name);
    }
  }
  for (const group of ast.body) {
    if (group.type !== 'ExportNamedDeclaration' || group.source) continue;
    for (const spec of group.specifiers) {
      if (spec.local.type === 'Identifier' && spec.exported.type === 'Identifier')
        offer(spec.local.name, spec.exported.name);
    }
  }
  return { vars: { props } };
}
