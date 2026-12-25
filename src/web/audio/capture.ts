import workletUrl from './capture-worklet.js?url&no-inline';
import { createChunker, createResamplerState, floatToPcm16, resample } from './resample';

export const SAMPLE_RATE = 16_000;
/** 50 ms. */
export const CHUNK_SAMPLES = 800;

export class MicrophoneError extends Error {
  readonly reason: 'refused' | 'unavailable';
  constructor(reason: 'refused' | 'unavailable') {
    super(reason);
    this.name = 'MicrophoneError';
    this.reason = reason;
  }
}

export interface Microphone {
  stop(): void;
}

export type StartMicrophone = (onChunk: (pcm: Int16Array) => void) => Promise<Microphone>;

/** 16 kHz mono PCM16, in chunks of 50 ms. */
export const startMicrophone: StartMicrophone = async (onChunk) => {
  if (!navigator.mediaDevices?.getUserMedia) throw new MicrophoneError('unavailable');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    const refused = name === 'NotAllowedError' || name === 'SecurityError';
    throw new MicrophoneError(refused ? 'refused' : 'unavailable');
  }

  const stopTracks = () => stream.getTracks().forEach((track) => track.stop());
  let context: AudioContext | null = null;
  try {
    // The device's own rate (usually 44.1 or 48 kHz); resample() brings it to 16 kHz.
    context = new AudioContext();
    await context.audioWorklet.addModule(workletUrl);
    const rate = context.sampleRate;
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, 'bhav-capture', {
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    const chunk = createChunker(CHUNK_SAMPLES, onChunk);
    let state = createResamplerState(rate, SAMPLE_RATE);
    node.port.onmessage = (event: MessageEvent<Float32Array>) => {
      const result = resample(state, event.data, rate, SAMPLE_RATE);
      state = result.state;
      chunk(floatToPcm16(result.output));
    };
    source.connect(node);
    await context.resume();
    const running = context;
    return {
      stop() {
        node.port.onmessage = null;
        source.disconnect();
        stopTracks();
        void running.close();
      },
    };
  } catch {
    stopTracks();
    void context?.close();
    throw new MicrophoneError('unavailable');
  }
};
