import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SessionView, SupplierView } from '../../shared/types';
import { createExampleClient } from './example';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('replays the example up to approval', async () => {
  const client = createExampleClient({ today: '2026-12-25' });
  let view!: SessionView;
  client.subscribeSession('example', (event) => {
    if (event.type === 'view') view = event.view;
  });
  expect(view.ranking).toEqual([]);

  await vi.advanceTimersByTimeAsync(30_000);
  expect(view.ranking).toEqual(['gupta', 'murugan', 'lakshmi']);
  expect(view.calls[0]).toMatchObject({ totalPaise: 932000, savedPaise: 88000 });

  await client.approve('example', 'gupta');
  expect(view.chosenSupplierId).toBe('gupta');
  expect(view.calls.map((call) => call.status)).toEqual(['confirmed', 'ended', 'ended']);
});

it('ends with no deal', async () => {
  const client = createExampleClient();
  let view!: SessionView;
  client.subscribeSession('example-no-deal', (event) => {
    if (event.type === 'view') view = event.view;
  });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(view.ranking).toEqual([]);
  expect(view.calls.every((call) => call.status === 'ended')).toBe(true);
});

it('never puts a limit in what a supplier receives', async () => {
  const client = createExampleClient();
  const views: SupplierView[] = [];
  client.subscribeSupplier('example-ta', (event) => {
    if (event.type === 'view') views.push(event.view);
  });
  await client.join('example-ta');
  await vi.advanceTimersByTimeAsync(20_000);
  expect(views.at(-1)!.supplier.language).toBe('ta-IN');
  expect(JSON.stringify(views)).not.toMatch(/maxPrice|13500|14000/);
});

it('reports unknown and busy links', () => {
  const client = createExampleClient();
  const seen: unknown[] = [];
  client.subscribeSession('nope', (event) => seen.push(event));
  client.subscribeSupplier('example-busy', (event) => seen.push(event));
  expect(seen).toEqual([
    { type: 'gone', reason: 'expired' },
    { type: 'gone', reason: 'busy' },
  ]);
});
