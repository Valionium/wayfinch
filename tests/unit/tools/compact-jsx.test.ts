// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { h, render, type VNode } from 'preact';
import { runInNewContext } from 'node:vm';
import { compactElements } from '../../../tools/compact-jsx.ts';
import { element, layouts } from '../../../src/ui/element.ts';

function renderWith(source: string, values: Record<string, unknown> = {}) {
  const shape = compactElements(source);
  expect(shape).not.toBe(source);
  const vnode = runInNewContext(shape, { wfH: h, wfElement: element, ...values }) as VNode;
  const root = document.createElement('main');
  render(vnode, root);
  return root;
}

test('[PERF-JS-LAZY] preserve events, child order, disabled fields, input values, nulls and refs in compact elements', () => {
  const log: string[] = [];
  const ref = { current: null as HTMLElement | null };
  const host = renderWith('wfH("div",{class:"box",ref},wfH("button",{type:"button",class:"btn",onClick:click},wfH("span",null,"Press")," here"),null,wfH("input",{type:"checkbox",checked:true,disabled:off,onChange:click}))',
    { click: () => log.push('pressed'), ref, off: true });
  const button = host.querySelector('button')!;
  expect(ref.current).toBe(host.firstElementChild);
  expect(button.outerHTML).toBe('<button type="button" class="btn"><span>Press</span> here</button>');
  expect(host.querySelector('input')).toMatchObject({ type: 'checkbox', checked: true, disabled: true });
  button.click();
  host.querySelector('input')!.click();
  expect(log).toEqual(['pressed']);
});

test('[PERF-JS-LAZY] links keep the target, rel and dynamic URL, including underscores and punctuation', () => {
  const link = renderWith('wfH("a",{href:u,target:"_blank",rel:"noopener noreferrer"},"open")', { u: '#/trip?a=_b~c' }).firstElementChild!;
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  expect(link.getAttribute('href')).toBe('#/trip?a=_b~c');
  expect(renderWith('wfH("p",{class:"btn_btn-primary"},"ok")').firstElementChild!.className).toBe('btn_btn-primary');
  expect(renderWith('wfH("p",{class:"btn~btn-primary"},"ok")').firstElementChild!.className).toBe('btn~btn-primary');
});

test('[PERF-JS-LAZY] preserve property evaluation order and leave components, spreads, accessors and runtime keys alone', () => {
  for (const x of ['wfH(Example,null,"test")', 'wfH("p",{...attrs})', 'wfH("p",{[key]:value})',
    'wfH("p",{get class(){return "p"}})', 'wfH("p",{class:value,other:0})', 'other("p",null)'])
    expect(compactElements(x)).toBe(x);
  const seen: string[] = [];
  const root = renderWith('wfH("div",{class:(record("first"),"row")},record("second"),wfH("strong",null,record("third")))', {
    record(s: string) { seen.push(s); return s; },
  });
  expect(seen).toEqual(['first', 'second', 'third']);
  expect(root.innerHTML).toBe('<div class="row">second<strong>third</strong></div>');
  expect(new Set(layouts).size).toBe(layouts.length);
});

test('[PERF-JS-LAZY] every generated layout reconstructs its tag, props and children in order', () => {
  for (const layout of layouts) {
    const [tag, ...keys] = layout.split(' ');
    const props = Object.fromEntries(keys.map((pair, i) => {
      const [key, fixed] = pair.split('=');
      return [key, fixed?.replaceAll('~', ' ') ?? 'test_' + i];
    }));
    const call = 'wfH(' + JSON.stringify(tag) + ',' + (keys.length ? JSON.stringify(props) : 'null') + ',"a",2)';
    const script = compactElements(call);
    expect(script, layout).toMatch(/^wfElement\(/);
    const actual = runInNewContext(script, { wfElement: element }) as VNode;
    const expected = h(tag!, props, 'a', 2);
    expect(actual.type).toBe(expected.type);
    expect(actual.props, layout).toEqual(expected.props);
    expect(actual.key).toBe(expected.key);
    expect(actual.ref).toBe(expected.ref);
  }
});
