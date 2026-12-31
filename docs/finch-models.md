# Comparing local Finch models

Basic is the built-in reference search and trip logic. It runs with the app
assets already on the device. Standard is an optional additional explanation
of eligible public help, requested one answer at a time. It does not get the
typed question, addresses, itinerary or worksheet values. A fixed prompt
selects a language and asks either where to find something or how it works.
Quoted controls are checked in order. Numbers, common negations, restrictions
and deletion instructions stop the rewrite. The filter can still miss a
change in meaning. The original, warnings and tappable actions stay independent
of generated text.

| Candidate | GGUF Q4_K_M | Approximate weights | Availability |
| --- | --- | ---: | --- |
| Standard | [Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) | 491 MB | opt-in in Finch |
| Plus | [Qwen2.5 1.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/blob/main/qwen2.5-1.5b-instruct-q4_k_m.gguf) | 1.12 GB | lab only |
| Desktop | [Qwen3 4B](https://huggingface.co/Qwen/Qwen3-4B-GGUF/blob/main/Qwen3-4B-Q4_K_M.gguf) | 2.5 GB | lab only |

The model cards for [Standard](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF),
[Plus](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) and
[Desktop](https://huggingface.co/Qwen/Qwen3-4B-GGUF) list Apache-2.0.
Recheck licences and notices for the exact artifact before any distribution.
[wllama](https://github.com/ngxson/wllama) 4.1.0 uses the MIT licence.
Its WebAssembly binary adds 10,126,184 bytes. The browser also needs
working memory, storage space and temporary buffers for the model. A download
size alone does not establish that a device can run it.

## Reproduce the local check

Use Node 24 with the repository dependencies and Playwright engines installed.
From the repository root run

```sh
node tools/finch-model-bench.ts
node tools/finch-model-bench.ts --browser firefox
node tools/finch-model-bench.ts --browser webkit
node tools/finch-model-bench.ts --weights "path/to/verified-file.gguf"
```

All assets come from disk through intercepted requests in a clean browser.
The tool rejects other requests. After loading local modules it switches the
browser offline, compiles the pinned WASM and asks Basic ten public questions
in English and German. It checks the intended article and probes the answer
filter. The optional file must match one of the recorded SHA-256 digests
before the browser starts. No model is downloaded and no trip is read.

### Laptop run on 31 December 2026

| Browser engine | Correct articles | Basic p95 | WASM compile |
| --- | ---: | ---: | ---: |
| Chromium 156 | 10/10 | 6.4 ms | 13.5 ms |
| Firefox 157 | 10/10 | 7 ms | 71 ms |
| WebKit 27.2 | 10/10 | 11 ms | 30 ms |

These are single checks of the help lookup and compiler, with coarse browser
timers. The p95 is the slowest of ten lookups. Eight references qualified for
rewriting. Both stage-planning answers retain the review step before applying
a change. No weights were present. Inference, peak memory and energy use are
unmeasured. There is no basis yet for enabling Plus or Desktop in the app.

## Comparing real runs

For each candidate keep the same hardware, battery mode, browser version,
single thread, 1,024-token context and 96-token answer budget. Record at least
three cold runs. Each run loads weights once, then uses the production prompt
and checks on every eligible reference. The app releases the model after one
answer. Account for loading time when estimating that first interaction.
A null answer means Finch kept the original. Inspect each accepted German and
English answer beside its reference for complete actions, unchanged meaning,
readability and usefulness. An acceptance count alone cannot show accuracy.
For Qwen3, check whether reasoning tokens exhaust the short output limit.

The JSON records system free memory before loading and its minimum sampled
every 250 ms. Other processes affect these values. Measure browser and worker
peak memory separately on representative phones and laptops. With fixed
brightness and airplane mode, compare repeated identical sessions against
Basic, recording elapsed time, power use and failures using the device's
energy monitor. Battery remains null in the CLI. Keep the larger candidates
experimental until measured gains justify those device costs.
