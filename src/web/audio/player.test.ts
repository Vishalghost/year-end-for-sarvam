import { expect, it, vi } from 'vitest';
import { createPlayer } from './player';

function fakeContext() {
  const sources: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  const context = {
    currentTime: 1,
    destination: {},
    resume: async () => {},
    close: async () => {},
    createBuffer: (_: number, length: number, rate: number) => ({
      duration: length / rate,
      getChannelData: () => new Float32Array(length),
    }),
    createBufferSource: () => {
      const source = { connect: () => {}, start: vi.fn(), stop: vi.fn() };
      sources.push(source);
      return source;
    },
  };
  return { sources, context: context as unknown as AudioContext };
}

it('queues chunks end to end and drops them all on stop', () => {
  const { sources, context } = fakeContext();
  const player = createPlayer(() => context);
  player.play(new Int16Array(1600));
  player.play(new Int16Array(1600));
  const first = sources[0]!.start.mock.calls[0]![0] as number;
  expect(sources[1]!.start.mock.calls[0]![0]).toBeCloseTo(first + 0.1);

  player.stop();
  sources.forEach((source) => expect(source.stop).toHaveBeenCalled());
  player.play(new Int16Array(1600));
  expect(sources[2]!.start.mock.calls[0]![0]).toBeCloseTo(first);
});
