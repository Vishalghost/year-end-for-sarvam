import { useEffect, useRef, useState } from 'react';
import { MicrophoneError, type Microphone } from '../audio/capture';
import { ClientError, type OwnerCapture, type SpokenDraft } from '../data/client';
import { useServices } from '../services';

export type SpeakState =
  | { name: 'idle' }
  | { name: 'asking' }
  | { name: 'listening' }
  | { name: 'thinking' }
  | { name: 'error'; reason: 'refused' | 'unavailable' | 'busy' | 'failed' };

function reasonFor(error: unknown): Extract<SpeakState, { name: 'error' }>['reason'] {
  if (error instanceof MicrophoneError) return error.reason;
  if (error instanceof ClientError && error.code === 'busy') return 'busy';
  return 'failed';
}

export function useSpeak(onDraft: (draft: SpokenDraft) => void) {
  const { live, startMicrophone } = useServices();
  const [state, setState] = useState<SpeakState>({ name: 'idle' });
  const active = useRef<{ mic?: Microphone; capture?: OwnerCapture }>({});
  // Anything still pending from an older attempt is ignored.
  const attempt = useRef(0);

  const release = () => {
    attempt.current += 1;
    active.current.mic?.stop();
    active.current.capture?.cancel();
    active.current = {};
  };
  useEffect(() => release, []);

  const start = async () => {
    release();
    const mine = attempt.current;
    setState({ name: 'asking' });
    try {
      const capture = await live.captureRequest();
      if (mine !== attempt.current) return capture.cancel();
      active.current.capture = capture;
      const mic = await startMicrophone((pcm) => capture.send(pcm));
      if (mine !== attempt.current) return mic.stop();
      active.current.mic = mic;
      setState({ name: 'listening' });
    } catch (error) {
      if (mine !== attempt.current) return;
      release();
      setState({ name: 'error', reason: reasonFor(error) });
    }
  };

  const finish = async () => {
    const { mic, capture } = active.current;
    if (!capture) return;
    const mine = attempt.current;
    mic?.stop();
    active.current.mic = undefined;
    setState({ name: 'thinking' });
    try {
      const draft = await capture.finish();
      if (mine !== attempt.current) return;
      active.current = {};
      onDraft(draft);
      setState({ name: 'idle' });
    } catch (error) {
      if (mine !== attempt.current) return;
      release();
      setState({ name: 'error', reason: reasonFor(error) });
    }
  };

  return {
    state,
    press() {
      if (state.name === 'listening') void finish();
      else if (state.name === 'asking') {
        release();
        setState({ name: 'idle' });
      } else if (state.name !== 'thinking') void start();
    },
  };
}
