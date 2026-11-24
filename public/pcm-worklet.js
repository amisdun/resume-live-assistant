// AudioWorklet: float samples (the AudioContext runs at 16 kHz) -> interleaved 16-bit PCM,
// ~100 ms per message. `processorOptions.channels`: 1 (mono) or 2 (them + you, kept separate).
class PcmWorklet extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.channels = options?.processorOptions?.channels ?? 1;
    this.frames = 1600;
    this.buffer = new Int16Array(this.frames * this.channels);
    this.length = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const frames = input[0].length;
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < this.channels; c++) {
        const data = input[c] ?? input[0];
        const sample = Math.max(-1, Math.min(1, data[i]));
        this.buffer[this.length++] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      }
      if (this.length === this.buffer.length) {
        this.port.postMessage(this.buffer.buffer, [this.buffer.buffer]);
        this.buffer = new Int16Array(this.frames * this.channels);
        this.length = 0;
      }
    }
    return true;
  }
}
registerProcessor('pcm-worklet', PcmWorklet);
