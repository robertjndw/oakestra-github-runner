import { StatusBadge, createToneMap, humanizeState } from '@oakestra/ui';

import type { ConnectionStatus, Pool, RunnerState } from '../api/types';

// One tone map per domain, so the same state looks the same on every page.

const runnerTone = createToneMap<RunnerState>({
  pending: 'info',
  idle: 'neutral',
  busy: 'success',
  removed: 'neutral',
});

export function RunnerStateBadge({ state }: { state: RunnerState }) {
  return (
    <StatusBadge tone={runnerTone(state)} pulse={state === 'pending'}>
      {humanizeState(state)}
    </StatusBadge>
  );
}

const jobResultTone = createToneMap({
  succeeded: 'success',
  failed: 'destructive',
  abandoned: 'destructive',
  canceled: 'neutral',
  cancelled: 'neutral',
  skipped: 'neutral',
});

/** An empty result means the job has not finished. */
export function JobResultBadge({ result }: { result: string | undefined }) {
  if (!result) {
    return (
      <StatusBadge tone="info" pulse>
        Running
      </StatusBadge>
    );
  }
  return <StatusBadge tone={jobResultTone(result.toLowerCase())}>{humanizeState(result)}</StatusBadge>;
}

export function ConnectionStatusBadge({ status }: { status: ConnectionStatus }) {
  return status === 'ready' ? (
    <StatusBadge tone="success">Ready</StatusBadge>
  ) : (
    <StatusBadge tone="warning">Needs installation</StatusBadge>
  );
}

// States Oakestra reports for a runner's service. Unknown ones are still on their way up.
const oakestraTone = createToneMap(
  {
    RUNNING: 'success',
    COMPLETED: 'neutral',
    FAILED: 'destructive',
    DEAD: 'destructive',
    NO_WORKER_CAPACITY: 'warning',
    CLUSTER_NO_RESOURCES: 'warning',
  },
  'info',
);

export function OakestraStatusBadge({ status }: { status: string | undefined }) {
  if (!status) return null;
  return (
    <StatusBadge tone={oakestraTone(status)} dot={false}>
      {humanizeState(status)}
    </StatusBadge>
  );
}

type PoolState = 'error' | 'enabled' | 'disabled';

const poolTone = createToneMap<PoolState>({
  error: 'destructive',
  enabled: 'success',
  disabled: 'neutral',
});

export function PoolStatusBadge({ pool }: { pool: Pool }) {
  const state: PoolState = pool.last_error ? 'error' : pool.enabled ? 'enabled' : 'disabled';
  return <StatusBadge tone={poolTone(state)}>{humanizeState(state)}</StatusBadge>;
}
