import type { Wllama, ChatCompletionParams } from '@wllama/wllama';

// Only install() may contact these hosts. Keep previously verified, whole
// models usable. A single Cache.addAll of 501 MB fails on mobile Chromium.
const files: string[][] = [
  ['https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/wasm/wllama.wasm', 'sha256-RHm7rQDh2ItDTIRjE86sPke0+5YQfmkVRueOo9mfYvU='],
  ['https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf', 'sha256-dKTajJ/bzRW9H20B1iFBDTHG/ACYb162h4JOe5PXqds='],
];
const store = 'finch-qwen25-4.1.0';
const size = 491400032;
const step = 16 * 1024 * 1024;
// SHA-256 of consecutive 16 MiB slices of the verified GGUF above, in order.
// The last slice ends at EOF. Never take digests from download responses.
const blocks = [
  'KLITaWh5j92RXGSmP38eCkGDk0RzWfzXOniqXWfd3Uc=',
  'NdDAkuj6djqMwfbxov6OzGj0kfHOSzgJfqJpHcrhKws=',
  'JCm6O9qzo+19s1ndm3+KXhUNetbKhJhFzYvqbdVBMLs=',
  'v632xPVxm3QvmGD0Tffc+eg7M4P3SuEG3Ikr00IFs7s=',
  'KbJeNN0/8u3dzEmLlkCTLCAM03jmO4KzfsoIV11USH0=',
  'OlP8/p2BU7aiKtfdtS8xqXW+Muo190L2Eb2VzcMLLfI=',
  'O1cMNIKsvMUntk+G/IFfr0OtxhXAZJLIIFqnjYrzG80=',
  'UebcDKNxWgbqUvbGCB0MQB/JbFcKwv7CwgS8MR6eGGc=',
  'Je5rlOtfWQYHIEksfRSMIj9kZXT/9fPGC//PgeneMg0=',
  'IkheUYQIIfXxEMA48eKLPuOTnenRo16P5g95jm2zYy0=',
  'lT0a0tpUHG8Uk3jAxtEztoKvK1vhJKGkO4k0wk2fKd4=',
  'VSGU0/wc4nPrk7aHfEan2OIVggAdyz3AHh1fh4BYLVk=',
  'b4PRv03Z0TLiHlKFwKflpaUJJjPsQAxxUk2FigWCeYs=',
  '7vUo46b0znH/rk67NpN3opWvNbj/hu1UUbmUMmEiP3E=',
  'U/pFonwRcxaj9pqR3OHjGLYOQyC0pY31YG1bmUY8iDQ=',
  'IAWIUe403PdIssu1zVh3Joo9ZwhOixAVG4nnhJ+kKJI=',
  'V21wnwTRcxx9qWLa4CuKQQOH5HYzBvUYpj/pHN492rc=',
  'jYyiAw40PX1vdeEuo+C/3abk/KXhJ0up1Z6HdKkNZSM=',
  'JZIosKHKoHsSK9iLNPAODcvweW/7pIMrB8CTCByCNFY=',
  'RIC/VVMDdGWpQMCT8Z1V6U6L9/Oj3MBKg3UQS7lVzlc=',
  'Tq65Xc9L0OgxVLHcs2TDT8AQLNOZ9EWkA4JvNuXKtuc=',
  'soitkAHqqgHKD9CItGaRZA6y6WwqbDABXk90RZXscZ8=',
  'bdWQu7dehzq6lpzKJ/s3riboMupozaLJg6uH5pZDXIE=',
  'afhZlyaOLRy0skNAsIwfcn8YibVndyAkyntGHmGhhO8=',
  'e9dTjnXQpG0tYJSaRxmm6ttxgZhyDcRvZNbN7qqs1Yc=',
  'KzsvzlFKgHdjNNWjIlEAJt7j/mffcLMc2+PrnMC7rEM=',
  'IN+917uKBUpQT9aWzwJHHOt7IkypCySoaenrr0UhyOI=',
  'pCh3pEfA6uwt3+xzaBOYn9KQRn5Ig/mx/Evf2JpTPq8=',
  'KVl70oSMw63wTaL+mAD0t3G1ArtWqjkZ36PaWuh7RjI=',
  'ikfdtPkL+x6nvd5ufLQ4KUf3O2N8U/XghvpIjcgJczc=',
];
const url = files[1]![0]!;
const keys = blocks.map((_, i) => url + '?chunk=' + i);

async function contents(cache: Cache) {
  return new Set((await cache.keys()).map(key => key.url));
}
export async function savedParts() {
  if (!await caches.has(store)) return 0;
  const cache = await caches.open(store);
  // Caches without key enumeration support only the original whole-file layout.
  if (!cache.keys) return (await Promise.all(files.map(([k]) => cache.match(k!, { ignoreVary: true })))).every(Boolean) ? parts : 0;
  const saved = await contents(cache);
  if (!saved.has(files[0]![0]!)) return 0;
  return saved.has(url) ? parts : 1 + keys.filter(key => saved.has(key)).length;
}
export const parts = keys.length + 1;
export const installed = async () => await savedParts() === parts;
export const remove = () => caches.delete(store);
export async function install(signal: AbortSignal, progress?: (done: number) => void) {
  signal.throwIfAborted();
  const device = globalThis.navigator;
  if (device?.onLine === false) throw Error('offline');
  if (!globalThis.caches) throw Error('storage');
  // Quota is an estimate, and unavailable in some private browsers.
  const space = await device?.storage?.estimate?.().catch(() => undefined);
  signal.throwIfAborted();
  const cache = await caches.open(store);
  signal.throwIfAborted();
  const saved = typeof cache.keys === 'function' ? await contents(cache) : new Set<string>();
  const wasm = files[0]![0]!;
  const bytes = (i: number) => Math.min(step, size - i * step);
  const needed = (saved.has(wasm) ? 0 : 10126184) + (saved.has(url) ? 0 :
    keys.reduce((n, key, i) => n + (saved.has(key) ? 0 : bytes(i)), 0));
  if (space?.quota && space.usage !== undefined && space.quota - space.usage < needed) throw Error('space');
  const options: RequestInit = { signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' };
  const requests = files.map(([key, integrity]) => new Request(key!, { ...options, integrity }));
  if (!cache.keys) return cache.addAll(requests);
  if (!saved.has(wasm)) await cache.addAll([requests[0]!]);
  if (saved.has(url)) return;
  let done = 1 + keys.filter(key => saved.has(key)).length;
  progress?.(done);
  for (const [i, key] of keys.entries()) {
    if (saved.has(key)) continue;
    signal.throwIfAborted();
    const start = i * step;
    const response = await fetch(url, { ...options, headers: { Range: 'bytes=' + start + '-' + (start + bytes(i) - 1) } });
    if (response.status !== 206) {
      await response.body?.cancel();
      throw Error(response.ok ? 'range' : 'network');
    }
    const data = await response.arrayBuffer();
    if (data.byteLength !== bytes(i) || btoa(String.fromCharCode(...new Uint8Array(
      await crypto.subtle.digest('SHA-256', data)))) !== blocks[i]) throw Error('integrity');
    signal.throwIfAborted();
    // CacheStorage rejects partial (206) responses. Each verified slice is
    // a complete local object. A partial set never counts as installed.
    await cache.put(key, new Response(data));
    progress?.(++done);
  }
}

type Engine = Pick<Wllama, 'loadModel' | 'exit'> & {
  createChatCompletion(params: ChatCompletionParams & {stream?: false}): Promise<{
    choices: { message: { content?: unknown } }[];
  }>;
};
export async function engine(url: string): Promise<Engine> {
  const path = '/vendor/wllama-4.1.0/index.js';
  const module: typeof import('@wllama/wllama') = await import(/* @vite-ignore */ path);
  const mute = () => {};
  return new module.Wllama({ default: url }, { suppressNativeLog: true,
    logger: { debug: mute, log: mute, warn: mute, error: mute } });
}

const prompts = [
  ['Rewrite the reference as a concise English answer. Use only its words, actions and facts. Keep button names. No preamble.',
    'How do I get to the map?\nReference: In Trip, choose Route map. The map shows your stops.', 'In Trip, choose Route map to see your stops.', 'Reference: ',
    'Where can I find this?', 'How does this work?'],
  ['Formuliere die Anleitung kurz und einfach auf Deutsch. Nutze nur Wörter und Fakten der Anleitung. Lass die Namen der Schaltflächen unverändert.',
    'Wo ist die Karte?\nAnleitung: Öffne unter Tour die Streckenkarte. Dort siehst du die Stopps.', 'Unter Tour findest du die Streckenkarte mit den Stopps.', 'Anleitung: ',
    'Wo finde ich das?', 'Wie funktioniert das?'],
];

const connectors = 'a an the to on in and or your with open then from for you can it is that this of at see der die das den dem des von in im mit und oder auf an dann unter bei für ein eine einen einer du dein deine findest wähle öffne dort so zu zum zur ist sind kannst auch über dir';
// Keep restrictions, quantities and irreversible operations in the original
// wording. A word list cannot prove that a paraphrase preserves their scope.
export const canRewrite = (text: string) => !/\d|https?:|www\.|n['’]t\b|\b(?:no|never|not|cannot|only|without|must|unless|before|until|delete|bevor|erst|nicht|nie|nur|ohne|muss|kein\w*|lösch\w*)\b/i.test(text);
export function grounded(answer: string, reference: string, de: boolean) {
  if (!canRewrite(reference) || !answer.trim() || /https?:|www\.|<|\p{Cf}|\b(?:tel|mailto):/iu.test(answer)) return false;
  const tokens = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const original = new Set(tokens(reference));
  const extra = new Set(connectors.split(' '));
  const words = tokens(answer);
  if (words.length > tokens(reference).length + 3) return false;
  if (/(.+[.!?])\s*\1/i.test(answer)) return false;
  let rest = ' ' + words.join(' ') + ' ';
  for (const [, control] of reference.toLowerCase().matchAll(/[„“"]([^“”"]+)[“”"]/g)) {
    const name = ' ' + tokens(control!).join(' ') + ' ';
    const at = rest.indexOf(name);
    if (at < 0) return false;
    rest = rest.slice(at + name.length - 1);
  }
  return words.length > 1 && words.every(w => original.has(w) || extra.has(w)) &&
    words.some(w => original.has(w) && !extra.has(w)) &&
    words.filter(w => original.has(w)).length >= words.length * .5 &&
    !(de && /\b(the|and|click|tap|select|open|your|you)\b/i.test(answer));
}
export async function phrase(llm: Engine, question: string, reference: string, de: boolean, signal: AbortSignal) {
  // The local model sees a generic request and public reference wording.
  // Keep typed names, locations and instructions out of its input.
  const [system, example, reply, label, where, how] = prompts[+de]!;
  const response = await llm.createChatCompletion({
    messages: [
      { role: 'system', content: system! },
      { role: 'user', content: example! },
      { role: 'assistant', content: reply! },
      { role: 'user', content: (/\b(wo|where|wohin)\b/i.test(question) ? where : how) + '\n' + label + reference },
    ], temperature: 0, max_tokens: 96, abortSignal: signal,
  });
  signal.throwIfAborted();
  const answer = response.choices[0]?.message.content;
  return typeof answer === 'string' && grounded(answer, reference, de) ? answer.trim() : null;
}
export async function generate(question: string, reference: string, de: boolean, signal: AbortSignal, create = engine) {
  signal.throwIfAborted();
  if (!canRewrite(reference)) return null;
  const cache = await caches.open(store);
  const get = (key: string) => cache.match(key, { ignoreVary: true });
  const wasm = await get(files[0]![0]!);
  const model = await get(url);
  if (!wasm) throw Error();
  const runtime = URL.createObjectURL(await wasm.blob());
  let llm: Engine | undefined;
  const stop = () => { void llm?.exit().catch(() => {}); };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const slices: Blob[] = [];
    if (!model) for (const key of keys) {
      signal.throwIfAborted();
      const slice = await get(key);
      if (!slice) throw Error();
      slices.push(await slice.blob());
    }
    const weights = model ? await model.blob() : new Blob(slices);
    signal.throwIfAborted();
    llm = await create(runtime);
    signal.throwIfAborted();
    await llm.loadModel([weights], { n_ctx: 1024, n_threads: 1 });
    signal.throwIfAborted();
    return await phrase(llm, question, reference, de, signal);
  } finally {
    signal.removeEventListener('abort', stop);
    URL.revokeObjectURL(runtime);
    stop();
  }
}
