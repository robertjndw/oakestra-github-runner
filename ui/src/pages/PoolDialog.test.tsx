import { createFakeBackend, renderInHost } from '@oakestra/dashboard-sdk/testing';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { Pool } from '../api/types';
import { errorResponse, host, pool, readyConnection } from '../test/fixtures';
import { PoolDialog } from './PoolDialog';

const clusters = [{ id: 'k1', name: 'edge', active_nodes: 3, vcpus: 12, memory_mb: 24576, architectures: ['amd64'] }];

function setup(existing?: Pool) {
  const backend = createFakeBackend({
    'GET /connections': () => [readyConnection],
    'GET /clusters': () => clusters,
    'POST /pools': ({ body }) => ({ ...pool, ...(body as object), id: 'new' }),
    'PUT /pools/:id': ({ body }) => ({ ...pool, ...(body as object) }),
    'GET /pools': () => [pool],
    'GET /status': () => ({}),
  });
  const onOpenChange = vi.fn();
  const events = userEvent.setup();
  const view = renderInHost(<PoolDialog open onOpenChange={onOpenChange} pool={existing} />, { ...host(), backend });
  return { ...view, backend, onOpenChange, events };
}

// The select shows the first ready connection once the list has loaded.
const connectionLoaded = () => waitFor(() => expect(screen.getByLabelText('Connection')).toHaveTextContent('acme'));

const nameInput = () => screen.getByLabelText('Name');

describe('PoolDialog', () => {
  it('proposes a name that follows the size until it is edited', async () => {
    const { events } = setup();
    await connectionLoaded();
    expect(nameInput()).toHaveValue('oakestra-4vcpu-ubuntu-2404');

    await events.click(screen.getByRole('radio', { name: '8 vCPU' }));
    expect(nameInput()).toHaveValue('oakestra-8vcpu-ubuntu-2404');

    await events.clear(nameInput());
    await events.type(nameInput(), 'my-runners');
    await events.click(screen.getByRole('radio', { name: '16 vCPU' }));
    expect(nameInput()).toHaveValue('my-runners');
    expect(screen.getByText('oakestra-16vcpu-ubuntu-2404')).toBeInTheDocument();

    await events.click(screen.getByRole('button', { name: 'Use it' }));
    expect(nameInput()).toHaveValue('oakestra-16vcpu-ubuntu-2404');
  });

  it('shows validation errors and does not call the backend', async () => {
    const { events, backend } = setup();
    await connectionLoaded();

    await events.clear(nameInput());
    await events.type(nameInput(), 'Bad Name');
    await events.clear(screen.getByLabelText('Max runners'));
    await events.type(screen.getByLabelText('Max runners'), '101');
    await events.click(screen.getByRole('button', { name: 'Create pool' }));

    expect(await screen.findByText(/Use lowercase letters/)).toBeInTheDocument();
    expect(screen.getByText('Enter a whole number from 1 to 100.')).toBeInTheDocument();
    expect(backend.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('asks for custom CPU and memory and validates them', async () => {
    const { events, backend } = setup();
    await connectionLoaded();

    await events.click(screen.getByRole('radio', { name: 'Custom' }));
    await events.clear(screen.getByLabelText('vCPUs'));
    await events.type(screen.getByLabelText('vCPUs'), '300');
    await events.clear(screen.getByLabelText('Memory'));
    await events.type(screen.getByLabelText('Memory'), '128');
    await events.click(screen.getByRole('button', { name: 'Create pool' }));

    expect(await screen.findByText('Enter a whole number from 1 to 256.')).toBeInTheDocument();
    expect(screen.getByText('Enter at least 256 MB.')).toBeInTheDocument();
    expect(backend.calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('creates the pool with the preset size and 2 GB per vCPU', async () => {
    const { events, backend, onOpenChange, notify } = setup();
    await connectionLoaded();

    await events.click(screen.getByRole('radio', { name: '8 vCPU' }));
    await events.click(screen.getByRole('button', { name: 'Create pool' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    const post = backend.calls.find((call) => call.method === 'POST' && call.path === '/pools');
    // The whole body: the form's own `size` must not reach the backend, which refuses unknown fields.
    expect(post?.body).toEqual({
      connection_id: 'c1',
      name: 'oakestra-8vcpu-ubuntu-2404',
      vcpus: 8,
      memory_mb: 16384,
      arch: '',
      max_runners: 10,
      cluster: '',
      node: '',
      runner_group: '',
      image: '',
      enabled: true,
    });
    expect(notify.calls).toEqual([{ level: 'success', message: 'Pool created' }]);
  });

  it('refuses a specific architecture without a pinned cluster and explains why', async () => {
    const { events, backend } = setup({ ...pool, arch: 'arm64' });
    await connectionLoaded();
    expect(screen.getByText(/does not schedule containers by architecture/)).toBeInTheDocument();

    await events.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Pin a cluster to use a specific architecture.')).toBeInTheDocument();
    expect(backend.calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('warns when the pinned cluster does not list the chosen architecture', async () => {
    setup({ ...pool, arch: 'arm64', cluster: 'edge' });
    expect(await screen.findByText(/lists amd64, not arm64/)).toBeInTheDocument();
  });

  it('summarizes Advanced while closed and unpins the node with the cluster', async () => {
    const { events, backend, onOpenChange } = setup({ ...pool, cluster: 'edge', node: 'w1' });
    await connectionLoaded();
    expect(screen.getByRole('button', { name: /Advanced/ })).toHaveTextContent('Pinned to edge / w1');

    // Unpinning the cluster drops the node pin with it, so this save is valid.
    await events.click(screen.getByRole('button', { name: /Advanced/ }));
    await events.click(screen.getByLabelText('Cluster'));
    await events.click(await screen.findByRole('option', { name: 'Any cluster' }));
    await events.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(backend.calls.find((call) => call.method === 'PUT')).toMatchObject({
      path: '/pools/p1',
      body: { cluster: '', node: '' },
    });
  });

  it('puts a taken name on the name field, without a toast', async () => {
    const { events, backend, notify, onOpenChange } = setup();
    backend.use({
      'POST /pools': () => errorResponse(409, 'conflict', 'pool name already in use for this connection'),
    });
    await connectionLoaded();
    await events.click(screen.getByRole('button', { name: 'Create pool' }));

    expect(await screen.findByText('pool name already in use for this connection')).toBeInTheDocument();
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(notify.calls).toEqual([]);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
