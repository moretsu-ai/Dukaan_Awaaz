/**
 * Web Audio API 16kHz, 16-bit, mono PCM WAV recorder for Wispr Flow STT.
 * Never produces .webm or compressed audio — outputs genuine RIFF/WAVE PCM16.
 */

const TARGET_SAMPLE_RATE = 16000;

function mergeFloat32Chunks(chunks: Float32Array[]): Float32Array {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.length;
  }
  const result = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function downsampleTo16kHz(samples: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === TARGET_SAMPLE_RATE || samples.length === 0) {
    return samples;
  }
  const ratio = sourceRate / TARGET_SAMPLE_RATE;
  const targetLength = Math.max(1, Math.round(samples.length / ratio));
  const output = new Float32Array(targetLength);

  for (let i = 0; i < targetLength; i += 1) {
    const srcPos = i * ratio;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(idx0 + 1, samples.length - 1);
    const frac = srcPos - idx0;
    output[i] = samples[idx0] * (1 - frac) + samples[idx1] * frac;
  }
  return output;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function encodePcm16MonoWav(samples: Float32Array, sampleRate = TARGET_SAMPLE_RATE): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const dataByteLength = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, "WAVE");

  // fmt sub-chunk (PCM = 1)
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  writeAscii(view, 36, "data");
  view.setUint32(40, dataByteLength, true);

  let byteOffset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(byteOffset, int16, true);
    byteOffset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export class PcmWavRecorder {
  private audioContext: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];
  private sourceSampleRate = 48000;
  private recording = false;

  get isRecording(): boolean {
    return this.recording;
  }

  async start(onLevel?: (level0to1: number) => void): Promise<void> {
    if (this.recording) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone recording is not supported in this browser.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx = window.AudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    this.stream = stream;
    this.audioContext = ctx;
    this.sourceSampleRate = ctx.sampleRate;
    this.chunks = [];
    this.recording = true;

    const source = ctx.createMediaStreamSource(stream);
    // ScriptProcessorNode provides universal cross-browser raw Float32 PCM frames
    const processor = ctx.createScriptProcessor(4096, 1, 1);

    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      if (!this.recording) return;
      const input = event.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input.length);
      copy.set(input);
      this.chunks.push(copy);

      if (onLevel) {
        let sumSq = 0;
        for (let i = 0; i < copy.length; i += 1) {
          sumSq += copy[i] * copy[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, copy.length));
        onLevel(Math.min(1, rms * 5.5));
      }
    };

    source.connect(processor);
    processor.connect(ctx.destination);
    this.sourceNode = source;
    this.processorNode = processor;
  }

  async stop(): Promise<Blob> {
    this.recording = false;
    const merged = mergeFloat32Chunks(this.chunks);
    const downsampled = downsampleTo16kHz(merged, this.sourceSampleRate);
    await this.cleanup();
    return encodePcm16MonoWav(downsampled, TARGET_SAMPLE_RATE);
  }

  async cancel(): Promise<void> {
    this.recording = false;
    this.chunks = [];
    await this.cleanup();
  }

  private async cleanup(): Promise<void> {
    try {
      this.processorNode?.disconnect();
      this.sourceNode?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
    }
    if (this.audioContext && this.audioContext.state !== "closed") {
      try {
        await this.audioContext.close();
      } catch {
        // ignore close errors
      }
    }
    this.processorNode = null;
    this.sourceNode = null;
    this.stream = null;
    this.audioContext = null;
  }
}
