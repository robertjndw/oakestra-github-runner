import { z } from 'zod';

import type { PoolInput } from '../api/types';

const NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,62}$/;

export const MB_PER_VCPU = 2048;

export const SIZE_PRESETS = [2, 4, 8, 16] as const;

export const CUSTOM_SIZE = 'custom';

/** Name proposed for a size, e.g. oakestra-4vcpu-ubuntu-2404 or oakestra-4vcpu-ubuntu-2404-arm. */
export function suggestPoolName(vcpus: number, arch: string): string {
  const base = `oakestra-${vcpus}vcpu-ubuntu-2404`;
  return arch === 'arm64' ? `${base}-arm` : base;
}

const VCPUS = 'Enter a whole number from 1 to 256.';
const MEMORY = 'Enter at least 256 MB.';
const MAX_RUNNERS = 'Enter a whole number from 1 to 100.';

/**
 * The pool dialog's values. Same rules as the backend, so the form fails before a round trip.
 * `size` only drives the form (a preset fills in CPU and memory) and is not sent.
 */
export const poolFormSchema = z
  .object({
    connection_id: z.string().min(1, 'Choose a connection.'),
    name: z
      .string()
      .trim()
      .regex(
        NAME_PATTERN,
        'Use lowercase letters, digits, dots, dashes and underscores. Start with a letter or digit, 63 characters at most.',
      ),
    size: z.string(),
    vcpus: z.number({ error: VCPUS }).int(VCPUS).min(1, VCPUS).max(256, VCPUS),
    memory_mb: z.number({ error: MEMORY }).int(MEMORY).min(256, MEMORY),
    arch: z.string(),
    max_runners: z.number({ error: MAX_RUNNERS }).int(MAX_RUNNERS).min(1, MAX_RUNNERS).max(100, MAX_RUNNERS),
    cluster: z.string(),
    node: z.string().trim(),
    runner_group: z.string().trim(),
    image: z.string().trim(),
    enabled: z.boolean(),
  })
  .superRefine((pool, ctx) => {
    if (pool.node && !pool.cluster) {
      ctx.addIssue({ code: 'custom', path: ['node'], message: 'Pick a cluster to pin a node.' });
    }
    if (pool.arch && !pool.cluster) {
      ctx.addIssue({
        code: 'custom',
        path: ['arch'],
        message: 'Pin a cluster to use a specific architecture.',
      });
    }
  });

export type PoolFormInput = z.input<typeof poolFormSchema>;
export type PoolFormValues = z.output<typeof poolFormSchema>;

export function toPoolInput({ size: _size, ...values }: PoolFormValues): PoolInput {
  return values;
}

/** https://github.com/<org> or https://github.com/<org>/<repo>. */
export const GITHUB_URL_PATTERN = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)?\/?$/;
export const GITHUB_URL_HELP =
  'Use https://github.com/<organization> or https://github.com/<organization>/<repository>.';
