/* Everything the screens need from outside, so that tests can swap it. */
import { createContext, useContext } from 'react';
import { startMicrophone, type StartMicrophone } from './audio/capture';
import { createPlayer, type Player } from './audio/player';
import type { BhavClient } from './data/client';
import { createExampleClient } from './data/example';
import { createLiveClient } from './data/live';

export interface Services {
  /** For real sessions. */
  live: BhavClient;
  /** For ids and tokens that start with `example`. */
  example: BhavClient;
  startMicrophone: StartMicrophone;
  createPlayer: () => Player;
}

/** Without a server the example stands in for the live client, and the screens say so. */
export function defaultServices(hasServer: boolean): Services {
  const example = createExampleClient();
  return {
    live: hasServer ? createLiveClient() : example,
    example,
    startMicrophone,
    createPlayer: () => createPlayer(),
  };
}

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('ServicesContext is missing');
  return services;
}

export function useClientFor(id: string): BhavClient {
  const { live, example } = useServices();
  return id.startsWith('example') ? example : live;
}
