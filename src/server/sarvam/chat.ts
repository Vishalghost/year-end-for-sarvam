import { z } from 'zod';
import { SarvamError } from './errors';
import { post, type Core } from './http';
import { price } from './ledger';

export const CHAT_MODEL = 'sarvam-105b-conversations';
export const TRANSLATE_MODEL = 'sarvam-translate:v1';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  /** The longest reply allowed. A reply that hits it is an error. */
  maxTokens: number;
  temperature?: number;
  signal?: AbortSignal;
}

const chatSchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({ content: z.string().nullish() }),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).nullish(),
});

const translationSchema = z.object({ translated_text: z.string().min(1) });

/** Parses a body without quoting it in the error: parser messages include the input. */
async function readJson<S extends z.ZodType>(response: Response, schema: S): Promise<z.output<S>> {
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new SarvamError('bad-response', 'The response was not JSON.');
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new SarvamError('bad-response', 'The response did not have the expected fields.');
  }
  return result.data;
}

export async function chat(
  core: Core,
  timeoutMs: number,
  messages: ChatMessage[],
  options: ChatOptions,
  responseSchema?: object,
): Promise<string> {
  const { maxTokens, signal } = options;
  if (messages.length === 0 || !Number.isInteger(maxTokens) || maxTokens < 1) {
    throw new SarvamError('invalid-request', 'Chat needs messages and a positive maxTokens.');
  }
  const body = {
    model: CHAT_MODEL,
    messages,
    max_tokens: maxTokens,
    temperature: options.temperature ?? 0,
    ...(responseSchema && {
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'reply', strict: true, schema: responseSchema },
      },
    }),
  };
  // A token is at least one byte, so the byte count cannot undercount the input.
  const inputCeiling = Buffer.byteLength(JSON.stringify([messages, responseSchema ?? null]));
  const { value, settle } = await post(
    core,
    {
      path: '/v2/chat/completions',
      body,
      charge: {
        service: 'chat',
        units: inputCeiling + maxTokens,
        credits: price.chat(inputCeiling, maxTokens),
      },
      timeoutMs,
      signal,
      retries: 1,
    },
    (response) => readJson(response, chatSchema),
  );

  const { usage } = value;
  settle(
    'ok',
    usage
      ? {
          units: usage.prompt_tokens + usage.completion_tokens,
          credits: price.chat(usage.prompt_tokens, usage.completion_tokens),
        }
      : undefined,
  );
  const choice = value.choices[0]!;
  if (choice.finish_reason === 'length') {
    throw new SarvamError('truncated', `The reply was cut off at ${maxTokens} tokens.`);
  }
  const content = choice.message.content?.trim() ?? '';
  if (!content || choice.finish_reason === 'content_filter') {
    throw new SarvamError('bad-response', 'The reply had no usable text.');
  }
  return content;
}

export async function chatJson(
  core: Core,
  timeoutMs: number,
  messages: ChatMessage[],
  schema: object,
  options: ChatOptions,
): Promise<string> {
  const content = await chat(core, timeoutMs, messages, options, schema);
  try {
    JSON.parse(content);
  } catch {
    throw new SarvamError('bad-response', 'The reply was not valid JSON.');
  }
  return content;
}

export async function translateToEnglish(
  core: Core,
  timeoutMs: number,
  text: string,
  from: string,
): Promise<string> {
  if (from === 'en-IN' || text.trim() === '') return text;
  const characters = [...text].length;
  if (characters > 2000) {
    throw new SarvamError('invalid-request', 'The text is over the 2,000 character limit.');
  }
  const { value, settle } = await post(
    core,
    {
      path: '/translate',
      body: {
        input: text,
        source_language_code: from,
        target_language_code: 'en-IN',
        model: TRANSLATE_MODEL,
      },
      charge: { service: 'translate', units: characters, credits: price.translation(characters) },
      timeoutMs,
      retries: 0,
    },
    (response) => readJson(response, translationSchema),
  );
  settle('ok');
  return value.translated_text;
}
