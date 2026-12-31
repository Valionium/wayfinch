import { h, type ComponentChildren } from 'preact';

// Common intrinsic JSX calls, in attribute order. A bare key takes its
// value from the call. Only fixed strings are stored here. A tilde encodes
// a space in those strings. The build always imports this same table.
export const layouts = [
  'div class', 'p', 'p class', 'button type class onClick', 'span', 'small', 'label', 'p role', 'strong',
  'span class', 'button class type onClick', 'li key', 'label class', 'option value', 'summary class', 'label for',
  'b', 'p class role', 'div', 'summary', 'button class onClick', 'button type class disabled onClick', 'h3',
  'option key value', 'input type checked onChange', 'ul', 'a class href', 'ul class', 'select value onChange', 'li',
  'dt', 'h2', 'a href', 'details', 'td', 'dd', 'button class disabled onClick', 'section class',
  'button class type disabled onClick', 'th scope', 'button type class lang onClick', 'fieldset disabled', 'tr',
  'a href target rel', 'legend', 'div class ref', 'span aria-hidden', 'form onSubmit', 'div class role aria-label',
  'label key class', 'input type name value checked onChange', 'span lang', 'button type class aria-label onClick',
  'div role', 'p class lang', 'p class id', 'section class aria-labelledby', 'input type checked disabled onChange',
  'g class', 'input name inputMode value onInput', 'path d', 'p class aria-live', 'label class for',
  'fieldset class', 'ul class aria-label', 'div class key', 'button type class aria-pressed onClick',
  'p class role lang', 'div class lang', 'h2 id', 'button type class aria-expanded aria-controls onClick',
  'button type onClick', 'span class aria-hidden', 'input type name checked onChange', 'h2 class',
  'button key type class onClick', 'ol class', 'h4', 'button type aria-label onClick', 'strong class',
  'input inputMode maxLength value onInput', 'button class disabled', 'div class aria-hidden',
  'button type class ref onClick', 'dl', 'time dateTime', 'button class type disabled', 'p class=muted',
  'button type=button class=btn onClick', 'p role=status', 'summary class=btn~linky',
  'button class=btn type=button onClick', 'p role=alert', 'div class=row', 'div class=field',
  'button class=btn onClick', 'input type=checkbox checked onChange', 'button type=button class=btn~linky onClick',
  'button type=button class=btn~btn-primary onClick', 'p class=notice', 'label class=choice-option',
  'span class=muted', 'div class=with-info', 'p class=field-problem role=alert', 'a class=btn href',
  'span class=visually-hidden', 'button type=button class=btn disabled onClick', 'p class=notice role=status',
  'button class=btn~linky type=button onClick', 'button type=button class=btn lang onClick',
  'button type=button class=btn~btn-primary disabled onClick', 'div class=journal-length', 'span aria-hidden=true',
  'button class=btn disabled onClick', 'p class=tool-line', 'input type=checkbox checked disabled onChange',
  'th scope=row', 'div class=trip-next', 'div role=status', 'button class=btn~linky type=button disabled onClick',
  'div class=bp-actions', 'a href target=_blank rel=noopener~noreferrer',
  'button class=btn~btn-primary type=button onClick', 'a class=btn~btn-primary href',
  'button type=button class=trip-step-change onClick', 'button class=btn type=button disabled onClick',
  'button type=button onClick', 'span class=tyre-label', 'button type=button aria-label onClick',
  'fieldset class=field~choice', 'input inputMode=numeric maxLength value onInput', 'div class=service-actions',
  'button class=btn~linky onClick', 'div class=bp-box', 'label class=ah-field', 'th scope=col',
  'button class=btn~btn-primary type=submit disabled', 'div class=cost-pair', 'div class=cost-grid',
];

function parse(row: string) {
  return row.split(' ').map(field => field.replaceAll('~', ' ').split('='));
}
const fields = layouts.map(parse);
const lazy = new Map<string, string[][]>();

function layout(index: number | string) {
  if (typeof index === 'number') return fields[index]!;
  let row = lazy.get(index);
  if (!row) lazy.set(index, row = parse(index));
  return row;
}

export function element(index: number | string, ...args: unknown[]) {
  const tree = typeof index === 'string' && index.includes('|') && index.split('|');
  let at = 0, next = 0;
  function build(id: number | string, count?: number) {
    const row = layout(id);
    const props: Record<string, unknown> | null = row.length > 1 ? {} : null;
    for (let i = 1; i < row.length; i++) {
      const [key, fixed] = row[i]!;
      props![key!] = fixed ?? args[next++];
    }
    const children: ComponentChildren[] = tree ? [] : args.slice(next) as ComponentChildren[];
    if (tree && count !== undefined) {
      for (let i = 0; i < count; i++) {
        const [child, n] = tree[at++]!.split(':');
        children.push(child ? build(child, Number(n)) : args[next++] as ComponentChildren);
      }
    }
    return h(row[0]![0]!, props, ...children);
  }
  if (!tree) return build(index);
  const [tag, n] = tree[at++]!.split(':');
  return build(tag!, Number(n));
}
