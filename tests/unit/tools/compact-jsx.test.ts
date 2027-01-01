// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { h, render, type VNode } from 'preact';
import { runInNewContext } from 'node:vm';
import { compactElements } from '../../../tools/compact-jsx.ts';
import { element, layouts } from '../../../src/ui/element.ts';

test('[PERF-JS-FIRST] initial nested layouts reuse the element reader without fetching a lazy catalogue', () => {
  const source = 'wfH("div",{class:"ride-row"},wfH("button",{type:"button",onClick:tap},label))';
  const code = compactElements(source, 'initial');
  expect(code).toContain('__initialFrame(');
  expect(code).not.toContain('__screenFrame');
  const tap = () => null;
  const row = runInNewContext(code, { wfElement: element, __initialFrame: (s: string) => s, tap, label: '<ride>' });
  expect(row.props.class).toBe('ride-row');
  expect(row.props.children.props).toEqual({ type: 'button', onClick: tap, children: '<ride>' });
});

test('[PERF-JS-LAZY] only authored layout strings go to an integrity-checked screen catalogue, never field values or handlers', () => {
  const source = 'wfH("input",{type:"text",class:"budget price",inputMode:"decimal",name:"amount",value:amount,onInput:changed})';
  const code = compactElements(source, true);
  expect(code).toContain('__screenFrame("input type=text class=budget~price inputMode=decimal name=amount value onInput")');
  const changed = () => undefined;
  for (const amount of ['5,55', 'private = ~ _', '']) {
    const vnode = runInNewContext(code, { wfElement: element, __screenFrame: (v: string) => v, amount, changed });
    expect(vnode.props).toEqual({ type: 'text', class: 'budget price', name: 'amount', inputMode: 'decimal', value: amount, onInput: changed });
  }
  expect(compactElements(source)).toBe(source);
  for (const prop of ['id:"form"', '"data-shop":true', '__proto__:x', 'dangerouslySetInnerHTML:html', '...attrs']) {
    expect(compactElements('wfH("div",{class:"store",title:"extra",onClick:changed,' + prop + '})', true)).not.toContain('__screenFrame');
  }
});

test('[PERF-JS-LAZY] catalogue layouts preserve nested handlers, dynamic strings, child order and keys', () => {
  const source = 'wfH("li",{key:i,class:"road-choice",lang:l},wfH("button",{type:"button",class:"btn choice~a",disabled:false,ref:r,onClick:c},"Pick"))';
  const code = compactElements(source, true);
  expect(code).toContain('__screenFrame');
  const c = () => null, r = { current: null };
  const result = runInNewContext(code, { wfElement: element, wfH: h, __screenFrame: (s: string) => s, i: 7, l: 'de', c, r });
  expect(result.key).toBe(7);
  expect(result.props.lang).toBe('de');
  expect(result.props.children.ref).toBe(r);
  expect(result.props.children.props).toEqual({ type: 'button', class: 'btn choice~a', disabled: false, onClick: c, children: 'Pick' });
});

test('[PERF-JS-LAZY] static form trees share one layout and preserve slots, evaluation order, nesting and escaped text', () => {
  const expression = 'wfH("div",{class:"new form",title:next(0)},wfH("p",null,next(1),wfH("strong",null,next(2)),"!"),wfH("input",{value:next(3),onInput:write,ref:input}),next(4),wfH("button",{onClick:save,type:"button"},next(5)))';
  const compact = compactElements(expression, true);
  expect(compact.match(/wfElement\(/g)).toHaveLength(1);
  expect(compact.match(/__screenFrame\(/g)).toHaveLength(1);
  const seen: number[] = [];
  const input = { current: null as HTMLInputElement | null };
  let saved = 0;
  const result = runInNewContext(compact, {
    wfElement: element, __screenFrame: (frame: string) => {
      expect(frame).not.toMatch(/next|write|save|!|<img/);
      return frame;
    },
    next: (i: number) => {
      seen.push(i);
      return ['Check', 'Try ', '<img />', 'a:|b', null, 'Save'][i];
    },
    write: () => seen.push(6), input, save: () => { saved++; },
  });
  const host = document.createElement('main');
  render(result, host);
  expect(seen).toEqual([0, 1, 2, 3, 4, 5]);
  expect(host.firstElementChild!.outerHTML).toBe('<div class="new form" title="Check"><p>Try <strong>&lt;img /&gt;</strong>!</p><input><button type="button">Save</button></div>');
  expect(input.current).toBe(host.querySelector('input'));
  expect(input.current?.value).toBe('a:|b');
  input.current!.dispatchEvent(new Event('input'));
  host.querySelector('button')!.click();
  expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6]);
  expect(saved).toBe(1);
});

test('[PERF-JS-LAZY] nested layouts leave refs, keyed rows, components, arbitrary strings and child spreads in the caller', () => {
  const source = 'wfH("li",{key:k,ref:r},wfH("a",{href:u,target:"_blank",rel:"noopener noreferrer"},wfH(Label,{text:s})),wfH("span",null,...more))';
  const code = compactElements(source, true);
  expect(code).toContain('__screenFrame');
  const r = { current: null };
  const Label = () => null;
  const node = runInNewContext(code, { wfH: h, wfElement: element, __screenFrame: (s: string) => s,
    Label, s: 'x:|y~z', u: '/read?a=b#c', more: ['a', 'b'], k: 7, r });
  expect(node.key).toBe(7);
  expect(node.ref).toBe(r);
  const [link, span] = node.props.children;
  expect(link.props).toMatchObject({ href: '/read?a=b#c', rel: 'noopener noreferrer', target: '_blank' });
  expect(link.props.children.type).toBe(Label);
  expect(link.props.children.props.text).toBe('x:|y~z');
  expect(span.props.children).toEqual(['a', 'b']);
  expect(compactElements('wfH("div",null,wfH("span",null,field))')).not.toContain('__screenFrame');
});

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
