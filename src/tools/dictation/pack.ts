// One multilingual voice pack. Each artifact is immutable and checksummed
// separately so a retry never needs to redownload a verified model file.
const runtime = 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/';
const model = 'https://huggingface.co/Xenova/whisper-tiny/resolve/5332fcc35e32a33b86612b9a57a89be7906102b1/';
const manifest: [string, number, string][] = [
  [runtime + 'transformers.min.js', 897938, 'bcf7cf304e51f470ed59409622b9d6ffbad80dfcf5baf6a40c919e4b9c4ff812'],
  [runtime + 'ort-wasm-simd.wasm', 10014674, '9bd07bababc65f53d061f457233eeae501be7ceb8a2adb9eef52d87fe776d865'],
  [model + 'config.json', 2248, '2b2e4e519084e0ea028b19b153f95202735a971870d6844aa26e559edd292e94'],
  [model + 'preprocessor_config.json', 339, 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d'],
  [model + 'tokenizer_config.json', 282683, '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce'],
  [model + 'tokenizer.json', 2480466, '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566'],
  [model + 'generation_config.json', 3716, '68ac791fcb4999461a313472125042934656240ba1cba7d1c2627fcbb19ac24c'],
  [model + 'onnx/encoder_model_quantized.onnx', 10124910, 'fd9d995b9dcb0520f0dbf6cf68651af639fc385f594d9d876e69ca2802dc438e'],
  [model + 'onnx/decoder_model_merged_quantized.onnx', 30727765, '6c0c125986b007d2e3734bec84c18bda0152071b90b87fadac6d7764499927a0'],
];
export const cacheName = 'finch-whisper-tiny-5332fcc-2.17.2';
export const total = manifest.length;

export async function saved() {
  if (!await caches.has(cacheName)) return 0;
  const keys = new Set((await (await caches.open(cacheName)).keys()).map(k => k.url));
  return manifest.filter(([url]) => keys.has(url)).length;
}

async function checked(response: Response, size: number, hash: string) {
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength === size) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if (Array.from(digest, b => b.toString(16).padStart(2, '0')).join('') === hash) return bytes;
  }
  throw Error('integrity');
}

// The only network path. Never called by recognition, even on a cache miss.
export async function download(signal: AbortSignal, progress: (count: number) => void) {
  const cache = await caches.open(cacheName);
  let count = 0;
  for (const [url, size, hash] of manifest) {
    signal.throwIfAborted();
    const previous = await cache.match(url);
    if (previous) {
      try { await checked(previous, size, hash); progress(++count); continue; }
      catch { await cache.delete(url); }
    }
    const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (!response.ok) throw Error('download');
    const bytes = await checked(response, size, hash);
    signal.throwIfAborted();
    await cache.put(url, new Response(bytes));
    progress(++count);
  }
}

// Recheck executable code, weights and tokenizer in the worker at point of
// use. Don't trust cache names, response headers or previously checked bytes.
export async function localFile(name: string) {
  const entry = manifest.find(([url]) => url.endsWith('/' + name));
  if (!entry) throw Error('missing');
  const [url, size, hash] = entry;
  const cache = await caches.open(cacheName);
  const response = await cache.match(url);
  if (!response) throw Error('missing');
  try {
    const type = name.endsWith('.js') ? 'text/javascript' : name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
    return new Response(await checked(response, size, hash), { headers: { 'Content-Type': type } });
  } catch (error) {
    await cache.delete(url);
    throw error;
  }
}
