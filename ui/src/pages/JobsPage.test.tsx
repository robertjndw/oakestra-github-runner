import { createFakeBackend, deferred, renderInHost } from '@oakestra/dashboard-sdk/testing';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { Job } from '../api/types';
import { host, pool } from '../test/fixtures';
import JobsPage from './JobsPage';

const job = (id: number, extra: Partial<Job> = {}): Job => ({
  pool_id: 'p1',
  request_id: id,
  repository: `acme/repo-${id}`,
  job_name: `build-${id}`,
  workflow_ref: 'acme/repo/.github/workflows/ci.yml@refs/heads/main',
  result: 'succeeded',
  ...extra,
});

describe('JobsPage', () => {
  it('pages with the next cursor and appends the rows', async () => {
    const events = userEvent.setup();
    const backend = createFakeBackend({
      'GET /pools': () => [pool],
      'GET /clusters': () => [],
      'GET /jobs': ({ query }) =>
        query.get('before') === 'cursor-1'
          ? { items: [job(3)], next: '' }
          : { items: [job(1), job(2, { result: undefined })], next: 'cursor-1' },
    });
    renderInHost(<JobsPage />, { ...host(), backend });

    expect(await screen.findByText('acme/repo-1')).toBeInTheDocument();
    // An empty result is a running job.
    expect(screen.getByText('Running')).toBeInTheDocument();
    expect(screen.queryByText('acme/repo-3')).not.toBeInTheDocument();

    await events.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('acme/repo-3')).toBeInTheDocument();
    expect(screen.getByText('acme/repo-1')).toBeInTheDocument();
    expect(backend.calls.some((call) => call.path.includes('before=cursor-1'))).toBe(true);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument());
  });

  it('sends the pool and result filters to the backend', async () => {
    const events = userEvent.setup();
    const backend = createFakeBackend({
      'GET /pools': () => [pool],
      'GET /clusters': () => [],
      'GET /jobs': ({ query }) =>
        query.get('result') === 'failed' ? { items: [job(9, { result: 'failed' })], next: '' } : { items: [job(1)], next: '' },
    });
    renderInHost(<JobsPage />, { ...host(), backend });

    expect(await screen.findByText('acme/repo-1')).toBeInTheDocument();
    expect(backend.calls.map((call) => call.path)).toContain('/jobs?limit=50');
    await events.click(screen.getByRole('button', { name: 'Failed', pressed: false }));

    expect(await screen.findByText('acme/repo-9')).toBeInTheDocument();
    expect(backend.calls.map((call) => call.path)).toContain('/jobs?limit=50&result=failed');
  });

  it('resolves pool and cluster names that arrive after the jobs', async () => {
    const pools = deferred<unknown>();
    const clusters = deferred<unknown>();
    const backend = createFakeBackend({
      'GET /pools': () => pools.promise,
      'GET /clusters': () => clusters.promise,
      'GET /jobs': () => ({ items: [job(1, { cluster_id: 'k1' })], next: '' }),
    });
    renderInHost(<JobsPage />, { ...host(), backend });

    expect(await screen.findByText('acme/repo-1')).toBeInTheDocument();
    expect(screen.getByText('p1')).toBeInTheDocument();
    expect(screen.getByText('k1')).toBeInTheDocument();

    pools.resolve([pool]);
    clusters.resolve([{ id: 'k1', name: 'edge', active_nodes: 1, vcpus: 1, memory_mb: 1 }]);

    expect(await screen.findByText('oakestra-4vcpu-ubuntu-2404')).toBeInTheDocument();
    expect(await screen.findByText('edge')).toBeInTheDocument();
  });

  it('shows an empty state without jobs', async () => {
    const backend = createFakeBackend({
      'GET /pools': () => [],
      'GET /clusters': () => [],
      'GET /jobs': () => ({ items: [], next: '' }),
    });
    renderInHost(<JobsPage />, { ...host(), backend });
    expect(await screen.findByText('No jobs yet')).toBeInTheDocument();
  });
});
