/**
 * AudioWorkletProcessor for low-latency PCM16 mono capture at 16 kHz.
 * - Downsamples from the AudioContext's hardware rate (e.g., 44.1 kHz / 48 kHz) to 16 kHz.
 * - Packs Float32 samples into signed Int16 PCM chunks (~40ms = 640 samples per frame).
 * - Reports RMS audio level for smooth UI waveform / orb reactivity.
 */
class Pcm16CaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const processorOptions = (options && options.processorOptions) || {};
    this.targetSampleRate = Number(processorOptions.targetSampleRate) || 16000;
    this.chunkSamples = Number(processorOptions.chunkSamples) || 640; // ~40ms at 16kHz
    this.ratio = sampleRate / this.targetSampleRate;
    this.resamplePos = 0;
    this.buffer = new Int16Array(this.chunkSamples);
    this.bufferOffset = 0;
    this.rmsAccum = 0;
    this.rmsCount = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    const channel = input[0];
    const inputLen = channel.length;

    // Linear interpolation resampling from hardware sampleRate to targetSampleRate
    while (this.resamplePos < inputLen) {
      const idx = Math.floor(this.resamplePos);
      const frac = this.resamplePos - idx;
      const s0 = channel[idx] || 0;
      const s1 = idx + 1 < inputLen ? channel[idx + 1] : s0;
      let sample = s0 + (s1 - s0) * frac;

      if (sample > 1) sample = 1;
      else if (sample < -1) sample = -1;

      this.rmsAccum += sample * sample;
      this.rmsCount += 1;

      this.buffer[this.bufferOffset++] =
        sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);

      if (this.bufferOffset >= this.chunkSamples) {
        const rms = this.rmsCount > 0 ? Math.sqrt(this.rmsAccum / this.rmsCount) : 0;
        const out = new Int16Array(this.buffer);
        this.port.postMessage({ pcm16: out.buffer, rms }, [out.buffer]);
        this.bufferOffset = 0;
        this.rmsAccum = 0;
        this.rmsCount = 0;
      }

      this.resamplePos += this.ratio;
    }

    this.resamplePos -= inputLen;
    return true;
  }
}

registerProcessor('pcm16-capture-processor', Pcm16CaptureProcessor);
