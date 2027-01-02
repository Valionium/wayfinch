// One short question. Stop all tracks before decoding. Neither the recording
// nor its transcript is stored. Cancellation also covers a late permission.
export function record(language: 'en' | 'de', events: {
  recording: (finish: () => void) => void; thinking: () => void;
  final: (text: string) => void; fail: (why: 'mic' | 'silent' | 'worker') => void;
}) {
  let live = true;
  let audio: AudioContext | undefined;
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let worker: Worker | undefined;
  let poll: ReturnType<typeof setInterval>;
  let timer: ReturnType<typeof setTimeout>;
  function release() {
    clearInterval(poll);
    if (recorder?.state === 'recording') recorder.stop();
    stream?.getTracks().forEach(track => track.stop());
    stream = undefined;
    void audio?.close().catch(() => {});
    audio = undefined;
  }
  function cancel() {
    live = false;
    clearTimeout(timer);
    worker?.terminate();
    release();
  }
  function fail(why: 'mic' | 'silent' | 'worker') {
    if (!live) return;
    cancel();
    events.fail(why);
  }
  async function decode(blob: Blob) {
    if (!live) return;
    try {
      const context = new OfflineAudioContext(1, 1, 16000);
      const data = await context.decodeAudioData(await blob.arrayBuffer());
      if (!live) return;
      const samples = data.getChannelData(0);
      // Silence can otherwise produce a plausible-looking Whisper transcript.
      let voiced = 0;
      for (const sample of samples) if (Math.abs(sample) > .012) voiced++;
      if (voiced < 400 || samples.length < 4800) return fail('silent');
      worker = new Worker('/tools/dictation/worker.js', { type: 'module' });
      worker.onerror = () => fail('worker');
      worker.onmessage = ({ data }) => {
        if (!live) return;
        if (data.failed) return fail('worker');
        if (!data.text) return fail('silent');
        cancel();
        events.final(data.text);
      };
      worker.postMessage({ audio: samples, language }, [samples.buffer]);
    } catch { fail('worker'); }
  }
  async function start() {
    try {
      audio = new AudioContext();
      const ready = audio.resume().then(() => true, () => false);
      const input = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
      if (!live) { input.getTracks().forEach(track => track.stop()); return; }
      stream = input;
      if (!await ready) return fail('mic');
      if (!live) return;
      const meter = audio.createAnalyser();
      meter.fftSize = 2048;
      audio.createMediaStreamSource(stream).connect(meter);
      const samples = new Float32Array(meter.fftSize);
      recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = e => { if (live) chunks.push(e.data); };
      recorder.onerror = () => fail('mic');
      recorder.onstop = () => {
        if (!live) return;
        release();
        events.thinking();
        clearTimeout(timer);
        timer = setTimeout(() => fail('worker'), 120000);
        void decode(new Blob(chunks, { type: chunks[0]?.type }));
      };
      recorder.start();
      const finish = () => { if (live) release(); };
      events.recording(finish);
      let active = 0, quiet = 0;
      poll = setInterval(() => {
        meter.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
        if (rms > .015) { active++; quiet = 0; }
        else if (active >= 3 && ++quiet >= 15) finish();
      }, 100);
      clearTimeout(timer);
      timer = setTimeout(finish, 20000);
    } catch { queueMicrotask(() => fail('mic')); }
  }
  timer = setTimeout(() => fail('mic'), 30000);
  void start();
  return cancel;
}
