import { expect, test } from 'vitest';
import { minify } from 'terser';
import { importNames } from '../../../tools/module-names.ts';

test('[PERF-JS-FIRST] reuse the public alias of a local binding once and leave re-exports alone', async () => {
  const code = `const value=42; export {value as y,value as z}; export {value as x} from './other.js';`;
  const names = importNames(code);
  expect(names.vars.props).toEqual({ $value: 'y' });
  const result = await minify(code, { nameCache: names, module: true });
  expect(result.code).toContain('export{y,y as z}');
  expect(result.code).toContain('export{value as x}from');
});

test('[PERF-JS-LAZY] reuse short exports without sharing names between chunks, shadowing globals or changing public keys', async () => {
  const source = `
    import {a as first,b as second,extra} from './one.js';
    import {a as other,do as action,word as title} from './two.js';
    export const result = (a) => ({ a, b, first, second, other, action, title, extra });`;
  const names = importNames(source);
  expect(names).toEqual({ vars: { props: { $first: 'a' } } });
  const { code } = await minify(source, { module: true, nameCache: names });
  expect(code).toContain('import{a,');
  const url = (s: string) => 'data:text/javascript;base64,' + Buffer.from(s).toString('base64');
  const linked = code!.replace('./one.js', url('export const a=1,b=2,extra=8'))
    .replace('./two.js', url('const item=4; export {item as do}; export const a=3,word=5'));
  const module = await import(/* @vite-ignore */ url('const b=7;' + linked));
  expect(module.result(6)).toEqual({ a: 6, b: 7, first: 1, second: 2, other: 3, action: 4, title: 5, extra: 8 });
  expect(importNames('import {a as other} from "./two.js";')).toEqual({ vars: { props: { $other: 'a' } } });
});

test('[PERF-JS-FIRST] keep default, namespace and quoted imports intact and prefer the largest group for repeated exports', () => {
  const code = `import x, * as all from './a.js';
    import {a as standalone} from './b.js';
    import {a as shared, b as more, "x-y" as quoted} from './c.js';`;
  expect(importNames(code)).toEqual({ vars: { props: { $shared: 'a', $more: 'b' } } });
});
