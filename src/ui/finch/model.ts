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
export const installed = async () => (await read()).every(Boolean);
export const remove = () => caches.delete(store);
export async function install(signal: AbortSignal) {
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
async function engine(url: string): Promise<Engine> {
  const path = '/vendor/wllama-4.1.0/index.js';
  const module: typeof import('@wllama/wllama') = await import(/* @vite-ignore */ path);
  const mute = () => {};
  return new module.Wllama({ default: url }, { suppressNativeLog: true,
    logger: { debug: mute, log: mute, warn: mute, error: mute } });
}

const prompts = [
  ['Rewrite the reference as a concise English answer. Use only its words, actions and facts. Keep button names. No preamble.',
    'How do I get to the map?\nReference: In Trip, choose Route map. The map shows your stops.', 'In Trip, choose Route map to see your stops.', 'Reference: '],
  ['Formuliere die Anleitung kurz und einfach auf Deutsch. Nutze nur Wörter und Fakten der Anleitung. Lass die Namen der Schaltflächen unverändert.',
    'Wo ist die Karte?\nAnleitung: Öffne unter Tour die Streckenkarte. Dort siehst du die Stopps.', 'Unter Tour findest du die Streckenkarte mit den Stopps.', 'Anleitung: '],
];

const connectors = 'a an the to on in and or your with open then from for you can it is that this of at see der die das den dem des von in im mit und oder auf an dann unter bei für ein eine einen einer du dein deine findest wähle öffne dort so zu zum zur ist sind kannst auch über dir';
export function grounded(answer: string, reference: string, de: boolean) {
  if (!answer.trim() || /https?:|www\.|<|\b(?:tel|mailto):/i.test(answer)) return false;
  const tokens = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const original = new Set(tokens(reference));
  const extra = new Set(connectors.split(' '));
  const words = tokens(answer);
  const control = /[„“]([^“”]+)[“”]/.exec(reference)?.[1];
  if (control && !answer.toLowerCase().includes(control.toLowerCase())) return false;
  return words.length > 1 && words.every(w => original.has(w) || extra.has(w)) &&
    words.some(w => original.has(w) && !extra.has(w)) &&
    words.filter(w => original.has(w)).length >= words.length * .5 &&
    !(de && /\b(the|and|click|tap|select|open|your|you)\b/i.test(answer));
}
export async function generate(question: string, reference: string, de: boolean, signal: AbortSignal, create = engine) {
  signal.throwIfAborted();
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
    const [system, example, reply, label] = prompts[+de]!;
    const response = await llm.createChatCompletion({
      messages: [
        { role: 'system', content: system! },
        { role: 'user', content: example! },
        { role: 'assistant', content: reply! },
        { role: 'user', content: question + '\n' + label + reference },
      ], temperature: 0, max_tokens: 96, abortSignal: signal,
    });
    signal.throwIfAborted();
    const answer = response.choices[0]?.message.content;
    return typeof answer === 'string' && grounded(answer, reference, de) ? answer.trim() : null;
  } finally {
    signal.removeEventListener('abort', stop);
    URL.revokeObjectURL(url);
    stop();
  }
}
