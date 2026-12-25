import type { AudioSink } from '../data/client';
import { SAMPLE_RATE } from './capture';

export interface Player extends AudioSink {
  close(): void;
}

/**
 * Plays PCM16 chunks back to back. The context runs at 16 kHz so that chunks are not resampled
 * one by one, which would click at the joins. Create it from a tap, or the browser stays silent.
 */
export function createPlayer(
  makeContext: () => AudioContext = () => new AudioContext({ sampleRate: SAMPLE_RATE }),
): Player {
  const context = makeContext();
  const playing = new Set<AudioBufferSourceNode>();
  let nextAt = 0;
  void context.resume();

  const stop = () => {
    for (const source of playing) source.stop();
    playing.clear();
    nextAt = 0;
  };

  return {
    play(pcm) {
      if (pcm.length === 0) return;
      const buffer = context.createBuffer(1, pcm.length, SAMPLE_RATE);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) channel[i] = (pcm[i] ?? 0) / 0x8000;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      // A small lead only when starting or after running dry, to absorb jitter.
      const at = nextAt > context.currentTime ? nextAt : context.currentTime + 0.06;
      source.start(at);
      nextAt = at + buffer.duration;
      playing.add(source);
      source.onended = () => playing.delete(source);
    },
    stop,
    close() {
      stop();
      void context.close();
    },
  };
}
