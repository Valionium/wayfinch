import type { Wllama, ChatCompletionParams } from '@wllama/wllama';

// Pinned public artifacts. Only install() may contact either host. SRI
// checks both downloads before Cache.addAll commits the pair atomically.
const files: string[][] = [
  ['https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/wasm/wllama.wasm', 'sha256-RHm7rQDh2ItDTIRjE86sPke0+5YQfmkVRueOo9mfYvU='],
  ['https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf', 'sha256-dKTajJ/bzRW9H20B1iFBDTHG/ACYb162h4JOe5PXqds='],
];
const store = 'finch-qwen25-4.1.0';

async function read() {
  const cache = await caches.open(store);
  return Promise.all(files.map(([url]) => cache.match(url!, { ignoreVary: true })));
}
export const installed = async () => await caches.has(store) && (await read()).every(Boolean);
export const remove = () => caches.delete(store);
export async function install(signal: AbortSignal) {
  signal.throwIfAborted();
  const device = globalThis.navigator;
  if (device?.onLine === false) throw Error('offline');
  if (!globalThis.caches) throw Error('storage');
  // Quota is an estimate, and unavailable in some private browsers.
  const space = await device?.storage?.estimate?.().catch(() => undefined);
  signal.throwIfAborted();
  if (space?.quota && space.usage !== undefined && space.quota - space.usage < 501_526_216) throw Error('space');
  const cache = await caches.open(store);
  signal.throwIfAborted();
  await cache.addAll(files.map(([url, integrity]) => new Request(url!, {
    signal, integrity, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
  })));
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
  const [wasm, model] = await read();
  if (!wasm || !model) throw Error();
  const url = URL.createObjectURL(await wasm.blob());
  let llm: Engine | undefined;
  const stop = () => { void llm?.exit().catch(() => {}); };
  signal.addEventListener('abort', stop, { once: true });
  try {
    llm = await create(url);
    const weights = await model.blob();
    signal.throwIfAborted();
    await llm.loadModel([weights], { n_ctx: 1024, n_threads: 1 });
    signal.throwIfAborted();
    return await phrase(llm, question, reference, de, signal);
  } finally {
    signal.removeEventListener('abort', stop);
    URL.revokeObjectURL(url);
    stop();
  }
}
