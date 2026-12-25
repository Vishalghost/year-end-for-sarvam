import { z } from 'zod';
import { Hub } from './http/hub';
import { createHttpServer } from './http/server';
import { createSarvam, loadConfig, SarvamError } from './sarvam';

const count = (fallback: number) => z.coerce.number().positive().default(fallback);
const settings = z
  .object({
    PORT: count(8787),
    DAILY_CREDIT_CAP: count(60),
    MAX_LIVE_SESSIONS: count(1),
    SESSIONS_PER_HOUR: count(10),
    TRUST_PROXY: z.enum(['0', '1']).default('0'),
  })
  .parse(Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== '')));

/** Today's date in India. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format();

try {
  const sarvam = createSarvam(loadConfig(process.env));
  const hub = new Hub(
    sarvam,
    {
      dailyCredits: settings.DAILY_CREDIT_CAP,
      liveSessions: settings.MAX_LIVE_SESSIONS,
      sessionsPerHour: settings.SESSIONS_PER_HOUR,
      draftsPerHour: 3 * settings.SESSIONS_PER_HOUR,
    },
    today,
  );
  const { server, close } = createHttpServer({
    hub,
    today,
    webRoot: 'dist',
    trustProxy: settings.TRUST_PROXY === '1',
  });
  server.listen(settings.PORT, () => {
    console.log(`Bhav is on http://localhost:${settings.PORT}`);
    console.log(`Spent ${sarvam.spent().toFixed(2)} credits so far.`);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, close);
} catch (error) {
  if (!(error instanceof SarvamError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
