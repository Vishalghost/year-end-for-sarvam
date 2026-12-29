/* Transcription is paid by the second, so nobody may send sound faster than they can speak it. */
const BYTES_PER_SECOND = 32_000;
/** A little over real time, because clocks differ. */
const REFILL_PER_MS = (BYTES_PER_SECOND * 1.1) / 1000;
/** Sound held up by a slow connection arrives all at once. */
const BURST = 8 * BYTES_PER_SECOND;

export class Pace {
  private left = BURST;
  private at = Date.now();

  /** False if this much more sound is too much, too soon. It should then be dropped. */
  allows(bytes: number): boolean {
    const now = Date.now();
    this.left = Math.min(BURST, this.left + Math.max(0, now - this.at) * REFILL_PER_MS);
    this.at = now;
    if (bytes > this.left) return false;
    this.left -= bytes;
    return true;
  }
}
