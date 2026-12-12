import { createFakeBackend, type FakeRoutes, json, renderInHost } from '@oakestra/dashboard-sdk/testing';
import { TooltipProvider } from '@oakestra/ui';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Connection } from '../api/types';
import { BASE_PATH, baseStatus, errorResponse, host, readyConnection } from '../test/fixtures';
import SettingsPage from './SettingsPage';

function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}

const pendingApp: Connection = {
  id: 'c2',
  name: 'acme-app',
  config_url: 'https://github.com/acme',
  auth_kind: 'app',
  status: 'pending_installation',
  app_html_url: 'https://github.com/apps/acme-app',
  created_at: '2026-01-01T00:00:00Z',
};

const storedStatus = {
  ...baseStatus,
  oakestra: { configured: true, ok: true, source: 'stored', username: 'ghr', organization: '' },
};

function setup(routes: FakeRoutes, options: { admin?: boolean; route?: string } = {}) {
  const events = userEvent.setup();
  const backend = createFakeBackend({
    'GET /status': () => baseStatus,
    'GET /connections': () => [],
    ...routes,
  });
  const view = renderInHost(
    <TooltipProvider>
      <SettingsPage />
      <Location />
    </TooltipProvider>,
    { ...host({ admin: options.admin }), backend, route: options.route },
  );
  return { ...view, backend, events };
}

const saveButton = () => screen.getByRole('button', { name: 'Save changes' });

afterEach(() => vi.restoreAllMocks());

describe('GitHub App manifest flow', () => {
  it('completes the callback from the URL, strips the parameters and offers the installation', async () => {
    const { backend } = setup(
      {
        'GET /connections': () => [pendingApp],
        'POST /github/app-manifest/complete': () => pendingApp,
        'GET /connections/c2/installations': () => [
          { id: 77, account: 'acme', target_type: 'Organization', html_url: 'https://github.com/organizations/acme' },
        ],
      },
      { route: `${BASE_PATH}/settings?code=abc123&state=st4te&keep=1` },
    );

    await waitFor(() =>
      expect(backend.calls.find((call) => call.path === '/github/app-manifest/complete')?.body).toEqual({
        code: 'abc123',
        state: 'st4te',
      }),
    );
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(`${BASE_PATH}/settings?keep=1`));

    expect(await screen.findByText('Finish connecting acme-app')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Install the GitHub App/ })).toHaveAttribute(
      'href',
      'https://github.com/apps/acme-app/installations/new',
    );
    expect(await screen.findByRole('button', { name: 'Use this installation' })).toBeInTheDocument();
    // Exactly one exchange: the code is single use.
    expect(backend.calls.filter((call) => call.path === '/github/app-manifest/complete')).toHaveLength(1);
  });

  it('binds the chosen installation', async () => {
    const { backend, events } = setup({
      'GET /connections': () => [pendingApp],
      'GET /connections/c2/installations': () => [
        { id: 77, account: 'acme', target_type: 'Organization', html_url: 'x' },
      ],
      'PUT /connections/c2/installation': () => ({ ...pendingApp, status: 'ready' }),
    });

    await events.click(await screen.findByRole('button', { name: 'Use this installation' }));
    await waitFor(() =>
      expect(backend.calls.find((call) => call.method === 'PUT')?.body).toEqual({ installation_id: 77 }),
    );
  });

  it('asks the backend for a manifest and posts it to GitHub as a form', async () => {
    const manifest = { name: 'acme-runners', url: 'https://example.test' };
    const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(function (this: HTMLFormElement) {
      const field = this.querySelector<HTMLInputElement>('input[name="manifest"]');
      expect(this.method.toLowerCase()).toBe('post');
      expect(this.action).toBe('https://github.com/organizations/acme/settings/apps/new?state=s1');
      expect(field && JSON.parse(field.value)).toEqual(manifest);
    });
    // The redirect URL comes from the browser location, which the memory router does not move.
    window.history.pushState({}, '', `${BASE_PATH}/settings?stale=1#top`);
    const { backend, events } = setup(
      {
        'POST /github/app-manifest': () => ({
          post_url: 'https://github.com/organizations/acme/settings/apps/new?state=s1',
          manifest,
          state: 's1',
        }),
      },
      { route: `${BASE_PATH}/settings` },
    );

    await events.type(await screen.findByLabelText('Name'), 'acme-runners');
    await events.type(screen.getByLabelText('Organization or repository URL'), 'https://github.com/acme');
    await events.click(screen.getByRole('button', { name: 'Continue on GitHub' }));

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(backend.calls.find((call) => call.path === '/github/app-manifest')?.body).toEqual({
      name: 'acme-runners',
      config_url: 'https://github.com/acme',
      // Absolute, and without any query the page had.
      redirect_url: expect.stringMatching(new RegExp(`^https?://[^/]+${BASE_PATH}/settings$`)),
    });
    // Nothing else was saved on the way: the service user was left alone.
    expect(backend.calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('rejects a URL that is not an organization or repository before calling the backend', async () => {
    const { backend, events } = setup({});

    await events.type(await screen.findByLabelText('Name'), 'x');
    await events.type(screen.getByLabelText('Organization or repository URL'), 'https://example.com/x');
    await events.click(screen.getByRole('button', { name: 'Continue on GitHub' }));

    expect(await screen.findByText(/Use https:\/\/github.com\//)).toBeInTheDocument();
    expect(backend.calls.some((call) => call.method === 'POST')).toBe(false);
  });
});

describe('token connections', () => {
  it('creates a token connection and starts the next draft empty', async () => {
    const { backend, events, notify } = setup({ 'POST /connections': () => readyConnection });

    await events.click(await screen.findByRole('radio', { name: 'Personal access token' }));
    await events.type(screen.getByLabelText('Name'), 'acme');
    await events.type(screen.getByLabelText('Organization or repository URL'), 'https://github.com/acme/repo');
    await events.type(screen.getByLabelText('Token'), 'ghp_secret');
    await events.click(saveButton());

    await waitFor(() => expect(notify.calls).toEqual([{ level: 'success', message: 'Connection created' }]));
    expect(backend.calls.find((call) => call.method === 'POST')?.body).toEqual({
      name: 'acme',
      config_url: 'https://github.com/acme/repo',
      token: 'ghp_secret',
    });
    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(screen.getByText('No unsaved changes')).toBeInTheDocument();
  });

  it('asks for the token before anything is sent', async () => {
    const { backend, events } = setup({});

    await events.click(await screen.findByRole('radio', { name: 'Personal access token' }));
    await events.type(screen.getByLabelText('Name'), 'acme');
    await events.type(screen.getByLabelText('Organization or repository URL'), 'https://github.com/acme');
    await events.click(saveButton());

    expect(await screen.findByText('Enter a token.')).toBeInTheDocument();
    expect(backend.calls.map((call) => call.method)).not.toContain('POST');
  });

  it("puts GitHub's verdict on the token next to the token field, without a toast", async () => {
    const { events, notify } = setup({
      'POST /connections': () => errorResponse(400, 'validation', 'GitHub rejected the token: Bad credentials'),
    });

    await events.click(await screen.findByRole('radio', { name: 'Personal access token' }));
    await events.type(screen.getByLabelText('Name'), 'acme');
    await events.type(screen.getByLabelText('Organization or repository URL'), 'https://github.com/acme');
    await events.type(screen.getByLabelText('Token'), 'wrong');
    await events.click(saveButton());

    expect(await screen.findByText('GitHub rejected the token: Bad credentials')).toBeInTheDocument();
    expect(screen.getByLabelText('Token')).toHaveAttribute('aria-invalid', 'true');
    expect(notify.calls).toEqual([]);
  });

  it('puts field errors the backend names on their fields', async () => {
    const { events } = setup({
      'POST /connections': () =>
        json({ message: 'Invalid connection', fieldErrors: { config_url: 'Not a GitHub URL.' } }, { status: 422 }),
    });

    await events.click(await screen.findByRole('radio', { name: 'Personal access token' }));
    await events.type(screen.getByLabelText('Name'), 'acme');
    await events.type(screen.getByLabelText('Organization or repository URL'), 'https://github.com/acme');
    await events.type(screen.getByLabelText('Token'), 'ghp_x');
    await events.click(saveButton());

    expect(await screen.findByText('Not a GitHub URL.')).toBeInTheDocument();
    expect(screen.getByLabelText('Organization or repository URL')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('connections and credentials', () => {
  it('explains a 409 when pools still use the connection', async () => {
    const { events } = setup({
      'GET /connections': () => [readyConnection],
      'DELETE /connections/c1': () => errorResponse(409, 'conflict', 'pools still use this connection'),
    });

    await events.click(await screen.findByRole('button', { name: 'Delete acme' }));
    const dialog = await screen.findByRole('alertdialog');
    await events.click(within(dialog).getByRole('button', { name: 'Delete connection' }));

    expect(await within(dialog).findByText(/Pools still use this connection/)).toBeInTheDocument();
  });

  it('shows environment credentials read-only', async () => {
    setup({
      'GET /status': () => ({
        ...baseStatus,
        oakestra: { configured: true, ok: true, source: 'env', username: 'ghr' },
      }),
    });

    expect(await screen.findByText(/cannot be changed here/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
  });

  it('saves new credentials', async () => {
    const { backend, events, notify } = setup({
      'PUT /oakestra-credentials': () => ({ configured: true, ok: true, source: 'stored', username: 'ghr' }),
    });

    await events.type(await screen.findByLabelText('Username'), 'ghr');
    await events.type(screen.getByLabelText('Password'), 'secret');
    await events.click(saveButton());

    await waitFor(() =>
      expect(backend.calls.find((call) => call.method === 'PUT')?.body).toEqual({
        username: 'ghr',
        password: 'secret',
      }),
    );
    await waitFor(() => expect(notify.calls).toEqual([{ level: 'success', message: 'Oakestra credentials saved' }]));
  });

  it('keeps a stored password write-only and asks for it again to change the user', async () => {
    const { backend, events } = setup({ 'GET /status': () => storedStatus });

    expect(await screen.findByRole('button', { name: 'Replace' })).toBeInTheDocument();
    const username = screen.getByLabelText('Username');
    await events.clear(username);
    await events.type(username, 'runner-bot');
    await events.click(saveButton());

    expect(await screen.findByText('Enter the password again to change the user.')).toBeInTheDocument();
    expect(backend.calls.map((call) => call.method)).not.toContain('PUT');
  });
});

describe('without the Admin role', () => {
  it('disables every write action and says why', async () => {
    setup(
      {
        'GET /status': () => storedStatus,
        'GET /connections': () => [readyConnection, pendingApp],
        'GET /connections/c2/installations': () => [
          { id: 77, account: 'acme', target_type: 'Organization', html_url: 'x' },
        ],
      },
      { admin: false },
    );

    expect(await screen.findByText(/only administrators can change it/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Delete acme' })).toBeDisabled();
    expect(await screen.findByRole('button', { name: 'Use this installation' })).toBeDisabled();
    // The form shows the stored values as text: no inputs, no save bar, no new connection.
    expect(screen.queryByRole('button', { name: /Save changes|Continue on GitHub/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Personal access token' })).not.toBeInTheDocument();
  });
});
