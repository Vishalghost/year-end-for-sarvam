// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupplierView } from '../../shared/types';
import { App } from '../App';
import { MicrophoneError } from '../audio/capture';
import type { BhavClient } from '../data/client';
import { createExampleClient } from '../data/example';
import { ServicesContext, type Services } from '../services';

function open(path: string, change: Partial<BhavClient> = {}, extra: Partial<Services> = {}) {
  window.location.hash = path;
  const client = { ...createExampleClient({ today: '2026-12-25' }), ...change };
  const services: Services = {
    live: client,
    example: client,
    startMicrophone: async () => ({ stop: () => {} }),
    createPlayer: () => ({ play: () => {}, stop: () => {}, close: () => {} }),
    ...extra,
  };
  render(
    <ServicesContext value={services}>
      <App />
    </ServicesContext>,
  );
  return client;
}

const refused = async (): Promise<never> => {
  throw new MicrophoneError('refused');
};
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const click = (name: RegExp | string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('ask', () => {
  it('does not start the calls until the form is valid', async () => {
    const createSession = vi.fn(async () => ({ sessionId: 'example' }));
    open('/', { createSession });
    await click('Start the calls');
    expect(createSession).not.toHaveBeenCalled();
    expect(screen.getByText('Enter the item name.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Toor dal' } });
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText(/Highest price per kg/), { target: { value: '135' } });
    fireEvent.change(screen.getByLabelText('Deliver by'), { target: { value: '2099-01-01' } });
    await click('Start the calls');
    expect(createSession).toHaveBeenCalledOnce();
  });

  it('gives a link for a real person', async () => {
    open('/');
    fireEvent.click(screen.getAllByLabelText('Invite a real person')[0]!);
    await tick(10);
    const link = screen.getByLabelText<HTMLInputElement>('Invite link for supplier 1');
    expect(link.value).toContain('#/join/example-hi');
  });

  it('says so when the microphone is refused', async () => {
    open('/', {}, { startMicrophone: refused });
    await click('Speak');
    expect(screen.getByRole('alert').textContent).toContain('microphone is blocked');
    expect(screen.getByRole('button', { name: 'Speak' })).toBeTruthy();
  });
});

describe('choose', () => {
  it('asks to confirm, repeating the terms, before approving', async () => {
    const client = createExampleClient({ today: '2026-12-25' });
    const approve = vi.fn(client.approve);
    open('/s/example', { ...client, approve });
    await tick(30_000);

    await click(/Approve this offer from Gupta Traders/);
    expect(approve).not.toHaveBeenCalled();
    const confirm = screen.getByRole('group', { name: /Order from Gupta Traders/ });
    expect(confirm.textContent).toContain('₹132 per kg');
    expect(confirm.textContent).toContain('Total ₹9,320');
    expect(confirm.textContent).toContain('No payment is taken');

    await click('Yes, approve');
    expect(approve).toHaveBeenCalledWith('example', 'gupta');
    const summary = screen.getByRole('region', { name: 'You approved Gupta Traders' });
    expect(within(summary).getByText('₹880 less than their first price')).toBeTruthy();
  });
});

describe('supplier page', () => {
  it('never renders limits, even if they arrive by mistake', async () => {
    const client = createExampleClient({ today: '2026-12-25' });
    const leaky: BhavClient['subscribeSupplier'] = (token, listener) =>
      client.subscribeSupplier(token, (event) => {
        if (event.type !== 'view') return listener(event);
        const items = event.view.request.items.map((item) => ({ ...item, maxPricePaise: 98765 }));
        const view = { ...event.view, request: { ...event.view.request, items } };
        listener({ type: 'view', view: view as SupplierView });
      });
    open('/join/example-en', { ...client, subscribeSupplier: leaky });
    expect(screen.getByText(/AI that is calling for a shop/)).toBeTruthy();
    expect(screen.getByText('The audio is not stored.')).toBeTruthy();
    await click('Join the call');
    await tick(20_000);
    expect(screen.getByText('Your terms so far')).toBeTruthy();
    expect(document.body.innerHTML).not.toMatch(/987|highest|limit|Gupta|Murugan/i);
  });

  it('is in the supplier language', () => {
    open('/join/example-te');
    expect(screen.getByRole('button', { name: 'కాల్‌లో చేరండి' })).toBeTruthy();
    expect(screen.getByRole('main').lang).toBe('te-IN');
  });

  it('offers typing when the microphone is refused', async () => {
    const join = vi.fn(async () => {});
    open('/join/example-en', { join }, { startMicrophone: refused });
    await click('Join the call');
    expect(screen.getByRole('alert').textContent).toContain('microphone is blocked');
    expect(join).not.toHaveBeenCalled();
    await click('Join and type instead');
    expect(screen.getByLabelText('Or type your answer')).toBeTruthy();
  });
});
