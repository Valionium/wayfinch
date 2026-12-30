import { normalizePath, parseAst, type Plugin } from 'vite';

// The pinned package exports a single class. A bundler cannot remove unused
// prototype methods by itself. Keep the original constructor and pointOnLine
// verbatim, including the package's longitude wrap and coordinate scaling.
export function projectionSource(source: string): string {
  const declaration = parseAst(source).body.find(n => n.type === 'ExportDefaultDeclaration')?.declaration;
  if (declaration?.type !== 'ClassDeclaration' || declaration.id?.name !== 'CheapRuler')
    throw Error('Unexpected projection library');
  const body = declaration.body;
  const methods = body.body.filter(m => m.type === 'MethodDefinition' && !m.static && !m.computed
    && m.key.type === 'Identifier' && (m.kind === 'constructor' || m.key.name === 'pointOnLine'));
  if (methods.length !== 2) throw Error('Missing projection methods');
  return source.slice(0, body.start + 1) + methods.map(m => source.slice(m.start, m.end)).join('\n') + source.slice(body.end - 1);
}

export const projectionBuild: Plugin = {
  name: 'wf-projection', apply: 'build', enforce: 'pre',
  transform(code, id) {
    if (normalizePath(id).endsWith('/node_modules/cheap-ruler/index.js')) return projectionSource(code);
  },
};
