import { ADDON_ID } from 'virtual:oakestra-addon';

import type { Connection, Pool, Status } from '../api/types';

export const ADMIN = { username: 'admin', roles: ['Admin'] };
export const VIEWER = { username: 'viewer', roles: ['Application_Provider'] };

export const BASE_PATH = `/addons/${ADDON_ID}`;

/**
 * `renderInHost` options for an admin, or a viewer with `admin: false`, with the addon's real id
 * so backend paths match. This file cannot call `renderInHost` itself: the lint preset allows the
 * SDK's testing entry in `*.test.tsx` files only.
 */
export function host({ admin = true }: { admin?: boolean } = {}) {
  return { user: admin ? ADMIN : VIEWER, addon: { addonId: ADDON_ID } };
}

/** The backend's error body: `{code, message}`. */
export function errorResponse(status: number, code: string, message: string) {
  return new Response(JSON.stringify({ code, message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const baseStatus: Status = {
  version: 'test',
  runner_image: 'ghcr.io/actions/actions-runner:latest',
  oakestra: { configured: false, ok: false },
  connections: { total: 0, ready: 0 },
  pools: { total: 0, enabled: 0 },
  runners: { pending: 0, idle: 0, busy: 0 },
};

export const readyConnection: Connection = {
  id: 'c1',
  name: 'acme',
  config_url: 'https://github.com/acme',
  auth_kind: 'pat',
  status: 'ready',
  created_at: '2026-01-01T00:00:00Z',
};

export const pool: Pool = {
  id: 'p1',
  connection_id: 'c1',
  name: 'oakestra-4vcpu-ubuntu-2404',
  vcpus: 4,
  memory_mb: 8192,
  max_runners: 10,
  enabled: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};
