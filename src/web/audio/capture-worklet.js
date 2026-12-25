/* Runs on the audio thread. It only hands raw samples over; the maths is in resample.ts. */
/* global AudioWorkletProcessor, registerProcessor */
class BhavCapture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel) {
      const copy = channel.slice();
      this.port.postMessage(copy, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor('bhav-capture', BhavCapture);
