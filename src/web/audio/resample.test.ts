import { describe, expect, it } from 'vitest';
import { createChunker, createResamplerState, floatToPcm16, resample } from './resample';

const tone = (hz: number, rate: number, seconds = 0.5) =>
  Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));

function run(input: Float32Array, inRate: number, blockSize: number): number[] {
  let state = createResamplerState(inRate, 16000);
  const out: number[] = [];
  for (let at = 0; at < input.length; at += blockSize) {
    const result = resample(state, input.subarray(at, at + blockSize), inRate, 16000);
    state = result.state;
    out.push(...result.output);
  }
  return out;
}

// Ignore the filter's run-in at the start.
const rms = (samples: number[]) => {
  const body = samples.slice(200);
  return Math.sqrt(body.reduce((sum, s) => sum + s * s, 0) / body.length);
};

describe.each([48000, 44100])('resampling %i Hz to 16 kHz', (rate) => {
  it('keeps speech frequencies in level and in time', () => {
    const out = run(tone(1000, rate), rate, 128);
    expect(Math.abs(out.length - 8000)).toBeLessThan(40);
    const expected = tone(1000, 16000);
    for (let i = 200; i < 7900; i += 97) expect(out[i]).toBeCloseTo(expected[i]!, 2);
  });

  it('removes what would fold back into speech', () => {
    expect(rms(run(tone(12000, rate), rate, 128))).toBeLessThan(0.01);
  });

  it('gives the same result however the input is cut', () => {
    const input = tone(700, rate, 0.1);
    const whole = run(input, rate, input.length);
    const pieces = run(input, rate, 128);
    expect(pieces.length).toBe(whole.length);
    pieces.forEach((sample, i) => expect(sample).toBeCloseTo(whole[i]!, 5));
  });
});

describe('PCM16', () => {
  it('clips to the 16 bit range', () => {
    expect([...floatToPcm16(Float32Array.from([0, 1, -1, 2, -2]))]).toEqual([
      0, 32767, -32768, 32767, -32768,
    ]);
  });

  it('cuts into equal chunks and keeps the rest', () => {
    const chunks: number[][] = [];
    const push = createChunker(4, (chunk) => chunks.push([...chunk]));
    push(Int16Array.from([1, 2, 3]));
    push(Int16Array.from([4, 5, 6, 7, 8, 9]));
    expect(chunks).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]);
  });
});
