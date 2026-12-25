/* Everything the screens need from outside, so that tests can swap it. */
import { createContext, useContext } from 'react';
import { startMicrophone, type StartMicrophone } from './audio/capture';
import { createPlayer, type Player } from './audio/player';
import type { BhavClient } from './data/client';
import { createExampleClient } from './data/example';

export interface Services {
  /** For real sessions. */
  live: BhavClient;
  /** For ids and tokens that start with `example`. */
  example: BhavClient;
  startMicrophone: StartMicrophone;
  createPlayer: () => Player;
}

export function defaultServices(): Services {
  const example = createExampleClient();
  // Until the server exists, the example client stands in for the live one.
  return { live: example, example, startMicrophone, createPlayer: () => createPlayer() };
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
