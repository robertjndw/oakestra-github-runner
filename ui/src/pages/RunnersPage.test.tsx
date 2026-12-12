import { createFakeBackend, deferred, renderInHost } from '@oakestra/dashboard-sdk/testing';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { host, pool } from '../test/fixtures';
import { ClusterRunnersWidget } from '../widgets/ClusterRunnersWidget';
import RunnersPage from './RunnersPage';

const runner = (name: string, extra = {}) => ({
  name,
  pool_id: 'p1',
  service_id: `s-${name}`,
  state: 'idle',
  created_at: new Date().toISOString(),
  ...extra,
});

const edge = { id: 'k1', name: 'edge', active_nodes: 1, vcpus: 1, memory_mb: 1 };

describe('RunnersPage', () => {
  it('explains that runners appear when jobs are queued', async () => {
    const backend = createFakeBackend({ 'GET /runners': () => [], 'GET /pools': () => [pool], 'GET /clusters': () => [] });
    renderInHost(<RunnersPage />, { ...host(), backend });
    expect(await screen.findByText(/Runners appear when jobs are queued/)).toBeInTheDocument();
  });

  it('lists runners with pool, state, cluster name and Oakestra status', async () => {
    const backend = createFakeBackend({
      'GET /runners': () => [
        runner('ghr1', { state: 'busy', cluster_id: 'k1', oakestra_status: 'RUNNING', job_request_id: 42 }),
      ],
      'GET /pools': () => [pool],
      'GET /clusters': () => [edge],
    });
    renderInHost(<RunnersPage />, { ...host(), backend });

    expect(await screen.findByText('ghr1')).toBeInTheDocument();
    expect(await screen.findByText('oakestra-4vcpu-ubuntu-2404')).toBeInTheDocument();
    expect(screen.getByText('Busy')).toBeInTheDocument();
    // Oakestra's constant in words, see wording.md.
    expect(screen.getByText('Running')).toBeInTheDocument();
    expect(await screen.findByText('edge')).toBeInTheDocument();
    expect(screen.getByText('Job 42')).toBeInTheDocument();
  });

  it('resolves pool and cluster names that arrive after the runners', async () => {
    const pools = deferred<unknown>();
    const clusters = deferred<unknown>();
    const backend = createFakeBackend({
      'GET /runners': () => [runner('ghr1', { cluster_id: 'k1' })],
      'GET /pools': () => pools.promise,
      'GET /clusters': () => clusters.promise,
    });
    renderInHost(<RunnersPage />, { ...host(), backend });

    expect(await screen.findByText('ghr1')).toBeInTheDocument();
    expect(screen.getByText('p1')).toBeInTheDocument();
    expect(screen.getByText('k1')).toBeInTheDocument();

    pools.resolve([pool]);
    clusters.resolve([edge]);

    expect(await screen.findByText('oakestra-4vcpu-ubuntu-2404')).toBeInTheDocument();
    expect(await screen.findByText('edge')).toBeInTheDocument();
  });

  it('says what failed and offers a retry', async () => {
    const backend = createFakeBackend({
      'GET /runners': () => new Response('bad gateway', { status: 502 }),
      'GET /pools': () => [pool],
      'GET /clusters': () => [],
    });
    renderInHost(<RunnersPage />, { ...host(), backend });

    expect(await screen.findByText('Could not load the runners')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('ClusterRunnersWidget', () => {
  it('lists only the runners of its cluster', async () => {
    const backend = createFakeBackend({
      'GET /runners': () => [runner('here', { cluster_id: 'k1' }), runner('elsewhere', { cluster_id: 'k2' })],
    });
    renderInHost(<ClusterRunnersWidget clusterId="k1" />, { ...host(), backend });

    expect(await screen.findByText('here')).toBeInTheDocument();
    expect(screen.queryByText('elsewhere')).not.toBeInTheDocument();
  });
});
