/*
 * Streaming sample-rate conversion with a windowed-sinc low-pass filter, so that sound above
 * half the output rate does not fold back into speech. Pure: state goes in and comes out.
 */
export interface ResamplerState {
  /** Input still needed by the filter. */
  buffer: Float32Array;
  /** Where the next output sample falls, as an index into `buffer`. */
  position: number;
}

const ZERO_CROSSINGS = 16;

function cutoffFor(inRate: number, outRate: number): number {
  // In cycles per input sample, a little under the lower Nyquist limit.
  return 0.5 * Math.min(1, outRate / inRate) * 0.9;
}

function halfWidth(inRate: number, outRate: number): number {
  return Math.ceil(ZERO_CROSSINGS / (2 * cutoffFor(inRate, outRate)));
}

export function createResamplerState(inRate: number, outRate: number): ResamplerState {
  const half = halfWidth(inRate, outRate);
  return { buffer: new Float32Array(half), position: half };
}

export function resample(
  state: ResamplerState,
  input: Float32Array,
  inRate: number,
  outRate: number,
): { output: Float32Array; state: ResamplerState } {
  const buffer = new Float32Array(state.buffer.length + input.length);
  buffer.set(state.buffer);
  buffer.set(input, state.buffer.length);

  if (inRate === outRate) {
    const output = buffer.slice(state.position);
    return { output, state: { buffer: new Float32Array(0), position: 0 } };
  }

  const cutoff = cutoffFor(inRate, outRate);
  const half = halfWidth(inRate, outRate);
  const step = inRate / outRate;
  const out: number[] = [];
  let position = state.position;

  while (Math.floor(position) + half < buffer.length) {
    let sum = 0;
    let weights = 0;
    for (let i = Math.floor(position) - half + 1; i <= Math.floor(position) + half; i++) {
      const x = i - position;
      const sinc = x === 0 ? 1 : Math.sin(2 * Math.PI * cutoff * x) / (2 * Math.PI * cutoff * x);
      const phase = (Math.PI * x) / half;
      const blackman = 0.42 + 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase);
      const weight = sinc * blackman;
      sum += weight * (buffer[i] ?? 0);
      weights += weight;
    }
    out.push(sum / weights);
    position += step;
  }

  const drop = Math.min(buffer.length, Math.max(0, Math.floor(position) - half));
  return {
    output: Float32Array.from(out),
    state: { buffer: buffer.slice(drop), position: position - drop },
  };
}

export function floatToPcm16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i] ?? 0));
    out[i] = Math.round(sample < 0 ? sample * 0x8000 : sample * 0x7fff);
  }
  return out;
}

/** Cuts a stream into equal chunks, keeping the remainder for next time. */
export function createChunker(size: number, emit: (chunk: Int16Array) => void) {
  let pending = new Int16Array(size);
  let filled = 0;
  return (input: Int16Array) => {
    let read = 0;
    while (read < input.length) {
      const take = Math.min(size - filled, input.length - read);
      pending.set(input.subarray(read, read + take), filled);
      filled += take;
      read += take;
      if (filled === size) {
        emit(pending);
        pending = new Int16Array(size);
        filled = 0;
      }
    }
  };
}
