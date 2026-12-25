/*
 * Measures the wait between a supplier finishing a sentence and Bhav's first sound, using the
 * real services. A synthetic voice plays the supplier, sent at the speed of real speech.
 * Costs roughly 10 rupees. Run: npm run speed-test
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import WebSocket from 'ws';

const key = process.env.SARVAM_API_KEY?.trim();
if (!key) {
  console.error('SARVAM_API_KEY is empty. Paste your key into .env, then run this again.');
  process.exit(1);
}
const auth = { 'api-subscription-key': key };
const API = 'https://api.sarvam.ai';
const RATE = 16000;
const CHUNK_MS = 50;
const CHUNK = (RATE * 2 * CHUNK_MS) / 1000;
const SILENCE_MS = 600;

const CASES = [
  {
    code: 'en-IN',
    name: 'English',
    supplier: 'dev_en_conversational',
    bhav: 'simran_en_customer',
    lines: [
      'Rice is sixty two rupees a kilo.',
      'No, I can only do sixty.',
      'Delivery is one hundred rupees extra.',
      'I can give seven days credit.',
      'Yes, that is correct.',
    ],
  },
  {
    code: 'hi-IN',
    name: 'Hindi',
    supplier: 'rahul_hi_conversational',
    bhav: 'ritu_hi_customer',
    lines: [
      'चावल बासठ रुपये किलो है।',
      'नहीं, साठ से कम नहीं होगा।',
      'डिलीवरी के सौ रुपये अलग लगेंगे।',
      'सात दिन का उधार दे सकता हूँ।',
      'हाँ, सही है।',
    ],
  },
  {
    code: 'ta-IN',
    name: 'Tamil',
    supplier: 'arun_ta_customer',
    bhav: 'nila_ta_customer',
    lines: [
      'அரிசி கிலோ அறுபத்திரண்டு ரூபாய்.',
      'இல்லை, அறுபதுக்கு கீழே முடியாது.',
      'டெலிவரிக்கு நூறு ரூபாய் தனி.',
      'ஏழு நாள் கடன் தரலாம்.',
      'ஆமாம், சரிதான்.',
    ],
  },
  {
    code: 'te-IN',
    name: 'Telugu',
    supplier: 'charan_te_companion',
    bhav: 'bindu_te_customer',
    lines: [
      'బియ్యం కిలో అరవై రెండు రూపాయలు.',
      'లేదు, అరవై కంటే తక్కువ కుదరదు.',
      'డెలివరీకి వంద రూపాయలు అదనం.',
      'ఏడు రోజులు అప్పు ఇవ్వగలను.',
      'అవును, సరిగ్గా ఉంది.',
    ],
  },
];

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const safe = (text: string) => text.replaceAll(key, '[key]').slice(0, 300);

async function post(path: string, body: unknown): Promise<Response> {
  const response = await fetch(API + path, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${path} ${response.status}: ${safe(await response.text())}`);
  return response;
}

const usage = { characters: 0, audioSeconds: 0, tokensIn: 0, tokensOut: 0 };

function speech(text: string, code: string, speaker: string) {
  usage.characters += text.length;
  return post('/text-to-speech/stream', {
    text,
    language_code: code,
    speaker,
    model: 'bulbul:v4-flash',
    output_audio_codec: 'linear16',
    speech_sample_rate: RATE,
  });
}

/** Cuts the quiet tail, so that "end of speech" is the last audible sample. */
function trimEnd(pcm: Buffer): Buffer {
  let end = pcm.length - (pcm.length % 2);
  while (end > 2 && Math.abs(pcm.readInt16LE(end - 2)) < 500) end -= 2;
  return pcm.subarray(0, end);
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['pricePerKgRupees', 'deliveryChargeRupees', 'creditDays', 'answer'],
  properties: {
    pricePerKgRupees: { type: ['number', 'null'] },
    deliveryChargeRupees: { type: ['number', 'null'] },
    creditDays: { type: ['number', 'null'] },
    answer: { type: ['string', 'null'], enum: ['yes', 'no', null] },
  },
};

async function understand(text: string) {
  const response = await post('/v2/chat/completions', {
    model: 'sarvam-105b-conversations',
    temperature: 0,
    max_tokens: 200,
    messages: [
      {
        role: 'system',
        content:
          'Extract what a rice supplier said, in any Indian language, as JSON. Use null for anything not said. "answer" is yes or no only if they agree or refuse.',
      },
      { role: 'user', content: text },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'supplier_turn', strict: true, schema: SCHEMA },
    },
  });
  const body = (await response.json()) as {
    choices: { message: { content: string } }[];
    usage?: { prompt_tokens: number; completion_tokens: number };
  };
  usage.tokensIn += body.usage?.prompt_tokens ?? 0;
  usage.tokensOut += body.usage?.completion_tokens ?? 0;
  const content = body.choices[0]?.message.content ?? '';
  let valid = true;
  try {
    JSON.parse(content);
  } catch {
    valid = false;
  }
  return { content, valid };
}

async function word(language: string) {
  const response = await post('/v2/chat/completions', {
    model: 'sarvam-105b-conversations',
    temperature: 0.4,
    max_tokens: 120,
    messages: [
      {
        role: 'system',
        content: `You speak for a small shop, on a call with a supplier. Reply in one short, polite, spoken ${language} sentence in its own script. Output only the sentence.`,
      },
      { role: 'user', content: 'Say: could you do 58 rupees per kilo for 50 kilos of rice?' },
    ],
  });
  const body = (await response.json()) as {
    choices: { message: { content: string } }[];
    usage?: { prompt_tokens: number; completion_tokens: number };
  };
  usage.tokensIn += body.usage?.prompt_tokens ?? 0;
  usage.tokensOut += body.usage?.completion_tokens ?? 0;
  return body.choices[0]?.message.content.trim() ?? '';
}

async function firstSound(text: string, code: string, speaker: string) {
  const response = await speech(text, code, speaker);
  const reader = response.body!.getReader();
  const first = await reader.read();
  const at = performance.now();
  void (async () => {
    while (!(await reader.read()).done);
  })().catch(() => {});
  if (first.done) throw new Error('The voice stream was empty.');
  return at;
}

interface Turn {
  language: string;
  said: string;
  heard: string;
  understood: string;
  validJson: boolean;
  reply: string;
  hearMs: number;
  understandMs: number;
  wordMs: number;
  speakMs: number;
  totalMs: number;
}

async function runLanguage(test: (typeof CASES)[number]): Promise<Turn[]> {
  const clips = await Promise.all(
    test.lines.map(async (line) =>
      trimEnd(Buffer.from(await (await speech(line, test.code, test.supplier)).arrayBuffer())),
    ),
  );
  const query = new URLSearchParams({
    language_code: test.code,
    model: 'saaras:v4',
    stream_type: 'fast',
    mode: 'transcribe',
    encoding: 'linear16',
    sample_rate: String(RATE),
    silence_duration_ms: String(SILENCE_MS),
  });
  const socket = new WebSocket(`wss://api.sarvam.ai/speech-to-text-realtime/ws?${query}`, {
    headers: auth,
  });
  let onFinal: ((text: string) => void) | null = null;
  let onFail: ((error: Error) => void) | null = null;
  let failure: Error | null = null;
  const fail = (message: string) => {
    failure ??= new Error(safe(message));
    onFail?.(failure);
  };
  socket.on('message', (data) => {
    const message = JSON.parse(String(data)) as { event?: string; type?: string; text?: string };
    const name = message.event ?? message.type;
    if (name === 'transcript.final' && message.text) onFinal?.(message.text);
    if (name === 'error') fail(`Transcription: ${String(data)}`);
  });
  socket.on('error', (error) => fail(`Transcription socket: ${error.message}`));
  socket.on('close', (code, reason) => fail(`Transcription closed: ${code} ${String(reason)}`));
  await new Promise<void>((done, reject) => {
    onFail = reject;
    socket.once('open', () => done());
  });

  const quiet = Buffer.alloc(CHUNK);
  const turns: Turn[] = [];
  try {
    for (const [i, clip] of clips.entries()) {
      let endOfSpeech = 0;
      let stop = false;
      let parts: string[] = [];
      const heard = new Promise<{ text: string; at: number }>((done, reject) => {
        onFail = reject;
        if (failure) reject(failure);
        setTimeout(() => reject(new Error(`No transcript for "${test.lines[i]}"`)), 20_000).unref();
        onFinal = (text) => {
          parts.push(text);
          // A final before the clip has finished is only part of the sentence.
          if (endOfSpeech) done({ text: parts.join(' '), at: performance.now() });
        };
      });
      const pump = (async () => {
        const started = performance.now();
        for (let n = 0; !stop && !failure; n++) {
          const part = clip.subarray(n * CHUNK, (n + 1) * CHUNK);
          const audio =
            part.length === CHUNK ? part : Buffer.concat([part, quiet]).subarray(0, CHUNK);
          socket.send(JSON.stringify({ event: 'audio_input', audio: audio.toString('base64') }));
          usage.audioSeconds += CHUNK_MS / 1000;
          await sleep(Math.max(0, started + (n + 1) * CHUNK_MS - performance.now()));
          if (!endOfSpeech && (n + 1) * CHUNK >= clip.length) endOfSpeech = performance.now();
        }
      })();
      const { text, at: t1 } = await heard.finally(() => (stop = true));
      await pump;
      const { content, valid } = await understand(text);
      const t2 = performance.now();
      const reply = await word(test.name);
      const t3 = performance.now();
      const t4 = await firstSound(reply, test.code, test.bhav);
      parts = [];
      turns.push({
        language: test.name,
        said: test.lines[i]!,
        heard: text,
        understood: content,
        validJson: valid,
        reply,
        hearMs: t1 - endOfSpeech,
        understandMs: t2 - t1,
        wordMs: t3 - t2,
        speakMs: t4 - t3,
        totalMs: t4 - endOfSpeech,
      });
    }
  } finally {
    onFail = null;
    socket.close();
  }
  return turns;
}

const at = (values: number[], q: number) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * q))]!;

const results = await Promise.allSettled(CASES.map(runLanguage));
const turns = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
results.forEach((r, i) => {
  if (r.status === 'rejected') console.log(`${CASES[i]!.name} FAILED: ${safe(String(r.reason))}`);
});
mkdirSync('private', { recursive: true });
writeFileSync('private/speed-test.json', JSON.stringify({ at: new Date(), turns, usage }, null, 2));

if (turns.length) {
  console.log(`\n${turns.length} turns, milliseconds   typical / slowest 10%`);
  for (const step of ['hearMs', 'understandMs', 'wordMs', 'speakMs', 'totalMs'] as const) {
    const values = turns.map((t) => t[step]);
    console.log(
      `  ${step.padEnd(13)} ${Math.round(at(values, 0.5))} / ${Math.round(at(values, 0.9))}`,
    );
  }
  for (const t of turns) {
    console.log(
      `\n[${t.language}] ${Math.round(t.totalMs)} ms\n  said:  ${t.said}\n  heard: ${t.heard}\n  json:  ${t.validJson ? '' : 'INVALID '}${t.understood}\n  reply: ${t.reply}`,
    );
  }
}
const rupees =
  (usage.characters * 2) / 1000 +
  (usage.audioSeconds / 60) * 0.49 +
  (usage.tokensIn * 10 + usage.tokensOut * 25) / 1e6;
console.log(`\nEstimated cost: ₹${rupees.toFixed(2)}`, usage);
process.exit(results.some((r) => r.status === 'rejected') ? 1 : 0);
