import { describe, expect, it } from 'vitest';

import { poolFormSchema, suggestPoolName, type PoolFormInput } from './validation';

const valid: PoolFormInput = {
  connection_id: 'c1',
  name: 'oakestra-4vcpu-ubuntu-2404',
  size: '4',
  vcpus: 4,
  memory_mb: 8192,
  arch: '',
  max_runners: 10,
  cluster: '',
  node: '',
  runner_group: '',
  image: '',
  enabled: true,
};

/** Field to message, like the form shows them. */
function errorsOf(input: PoolFormInput): Record<string, string> {
  const result = poolFormSchema.safeParse(input);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((issue) => [issue.path.join('.'), issue.message]));
}

describe('suggestPoolName', () => {
  it('proposes the size and adds -arm for arm64', () => {
    expect(suggestPoolName(4, '')).toBe('oakestra-4vcpu-ubuntu-2404');
    expect(suggestPoolName(8, 'amd64')).toBe('oakestra-8vcpu-ubuntu-2404');
    expect(suggestPoolName(2, 'arm64')).toBe('oakestra-2vcpu-ubuntu-2404-arm');
  });
});

describe('poolFormSchema', () => {
  it('accepts a valid pool', () => {
    expect(errorsOf(valid)).toEqual({});
  });

  it.each(['', 'Upper', '-leading', 'has space', 'a'.repeat(64)])('rejects the name %j', (name) => {
    expect(errorsOf({ ...valid, name }).name).toBeDefined();
  });

  it.each(['a', '0', 'a.b_c-d', 'a'.repeat(63)])('accepts the name %j', (name) => {
    expect(errorsOf({ ...valid, name }).name).toBeUndefined();
  });

  it('checks the ranges', () => {
    expect(errorsOf({ ...valid, vcpus: 0 }).vcpus).toBeDefined();
    expect(errorsOf({ ...valid, vcpus: 257 }).vcpus).toBeDefined();
    expect(errorsOf({ ...valid, vcpus: 256 }).vcpus).toBeUndefined();
    expect(errorsOf({ ...valid, vcpus: NaN }).vcpus).toBeDefined();
    // An empty number input holds null.
    expect(errorsOf({ ...valid, vcpus: null as unknown as number }).vcpus).toBeDefined();
    expect(errorsOf({ ...valid, memory_mb: 255 }).memory_mb).toBeDefined();
    expect(errorsOf({ ...valid, memory_mb: 256 }).memory_mb).toBeUndefined();
    expect(errorsOf({ ...valid, max_runners: 0 }).max_runners).toBeDefined();
    expect(errorsOf({ ...valid, max_runners: 101 }).max_runners).toBeDefined();
    expect(errorsOf({ ...valid, max_runners: 100 }).max_runners).toBeUndefined();
  });

  it('requires a cluster for a node and for a specific architecture', () => {
    expect(errorsOf({ ...valid, node: 'w1' }).node).toBeDefined();
    expect(errorsOf({ ...valid, arch: 'arm64' }).arch).toBeDefined();
    expect(errorsOf({ ...valid, arch: 'arm64', cluster: 'edge' }).arch).toBeUndefined();
    expect(errorsOf({ ...valid, node: 'w1', cluster: 'edge' }).node).toBeUndefined();
  });

  it('requires a connection', () => {
    expect(errorsOf({ ...valid, connection_id: '' }).connection_id).toBeDefined();
  });
});
