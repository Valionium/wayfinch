import { localFile } from './pack.ts';

// A disposable worker per utterance. Both the model loader and the WASM
// runtime see only the fixed local manifest, never the network.
self.fetch = input => localFile(String(input instanceof Request ? input.url : input).split('/').pop()!);
self.onmessage = async ({ data: { audio, language } }) => {
  try {
    const module = URL.createObjectURL(await (await localFile('transformers.min.js')).blob());
    const { env, pipeline } = await import(/* @vite-ignore */ module).finally(() => URL.revokeObjectURL(module));
    env.allowRemoteModels = env.useBrowserCache = false;
    env.localModelPath = '/model/';
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.wasmPaths = '/ort/';
    const recognize = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', { quantized: true });
    const result = await recognize(audio, { language, task: 'transcribe', max_new_tokens: 80 });
    self.postMessage({ text: result.text.trim().slice(0, 240) });
  } catch {
    self.postMessage({ failed: true });
  }
};
