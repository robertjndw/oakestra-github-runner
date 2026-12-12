import { createFakeBackend, deferred, renderInHost } from '@oakestra/dashboard-sdk/testing';
import { TooltipProvider } from '@oakestra/ui';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { errorResponse, host, pool, readyConnection } from '../test/fixtures';
import PoolsPage from './PoolsPage';

const routes = {
  'GET /pools': () => [{ ...pool, last_error: 'scale set rejected the name' }],
  'GET /connections': () => [readyConnection],
  'GET /clusters': () => [],
};

describe('PoolsPage', () => {
  it('shows a pool last_error in the list', async () => {
    renderInHost(
      <TooltipProvider>
        <PoolsPage />
      </TooltipProvider>,
      { ...host(), backend: createFakeBackend(routes) },
    );

    expect(await screen.findByText('scale set rejected the name')).toBeInTheDocument();
    expect(screen.getByText('Error')).toBeInTheDocument();
  });

  it('resolves connection names that arrive after the pools', async () => {
    const connections = deferred<unknown>();
    renderInHost(
      <TooltipProvider>
        <PoolsPage />
      </TooltipProvider>,
      {
        ...host(),
        backend: createFakeBackend({ ...routes, 'GET /connections': () => connections.promise }),
      },
    );

    expect(await screen.findByText('c1')).toBeInTheDocument();
    connections.resolve([readyConnection]);
    expect(await screen.findByText('acme')).toBeInTheDocument();
  });

  it('disables creating and changing pools for non-admins', async () => {
    renderInHost(
      <TooltipProvider>
        <PoolsPage />
      </TooltipProvider>,
      { ...host({ admin: false }), backend: createFakeBackend(routes) },
    );

    const create = screen.getByRole('button', { name: /Create pool/ });
    expect(create).toBeDisabled();
    expect(screen.getByText('Only administrators can change this.')).toBeInTheDocument();
    expect(await screen.findByText(/only administrators can change it/)).toBeInTheDocument();
  });

  it('opens the create dialog for admins', async () => {
    const user = userEvent.setup();
    renderInHost(
      <TooltipProvider>
        <PoolsPage />
      </TooltipProvider>,
      { ...host(), backend: createFakeBackend(routes) },
    );

    const create = screen.getByRole('button', { name: /Create pool/ });
    expect(create).toBeEnabled();
    await user.click(create);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('reports a 403 from the backend in the dialog, which stays open', async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend({
      ...routes,
      'POST /pools': () => errorResponse(403, 'forbidden', 'the Admin role is required'),
    });
    const { notify } = renderInHost(
      <TooltipProvider>
        <PoolsPage />
      </TooltipProvider>,
      { ...host(), backend },
    );

    await user.click(screen.getByRole('button', { name: /Create pool/ }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByLabelText('Connection')).toHaveTextContent('acme'));
    await user.click(within(dialog).getByRole('button', { name: 'Create pool' }));

    expect(await within(dialog).findByText('Could not create the pool')).toBeInTheDocument();
    expect(within(dialog).getByText('the Admin role is required')).toBeInTheDocument();
    // The dialog shows the failure, so nothing is toasted on top; nothing typed is lost.
    expect(notify.calls).toEqual([]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('toasts a failed delete exactly once', async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend({
      ...routes,
      'DELETE /pools/:id': () => errorResponse(500, 'internal', 'internal error'),
    });
    const { notify } = renderInHost(
      <TooltipProvider>
        <PoolsPage />
      </TooltipProvider>,
      { ...host(), backend },
    );

    await user.click(await screen.findByRole('button', { name: /Actions for/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete pool' }));

    // The dialog closes once the mutation settled, after every error handler ran.
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(notify.calls).toEqual([
      { level: 'error', message: 'Could not delete the pool', options: { description: 'internal error' } },
    ]);
    expect(backend.calls).toContainEqual({ method: 'DELETE', path: '/pools/p1' });
  });
});
