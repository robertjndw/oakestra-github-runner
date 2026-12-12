import { Alert, AlertDescription, Button, FormGrid, FormSection, InlineCode } from '@oakestra/ui';
import {
  FormDialog,
  NumberField,
  SegmentedField,
  SelectField,
  SwitchField,
  TextField,
  useSchemaForm,
} from '@oakestra/ui/form';
import { TriangleAlertIcon } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useWatch } from 'react-hook-form';

import { useClusters, useConnections, useSavePool } from '../api/hooks';
import type { Cluster, Pool } from '../api/types';
import { httpStatus, onField } from '../lib/errors';
import {
  CUSTOM_SIZE,
  MB_PER_VCPU,
  SIZE_PRESETS,
  poolFormSchema,
  suggestPoolName,
  toPoolInput,
  type PoolFormInput,
} from '../lib/validation';

const SIZE_OPTIONS = [
  ...SIZE_PRESETS.map((vcpus) => ({ value: String(vcpus), label: `${vcpus} vCPU` })),
  { value: CUSTOM_SIZE, label: 'Custom' },
];

const ARCH_OPTIONS = [
  { value: 'amd64', label: 'amd64' },
  { value: 'arm64', label: 'arm64' },
];

function initialValues(pool: Pool | undefined, defaultConnection: string): PoolFormInput {
  if (!pool) {
    return {
      connection_id: defaultConnection,
      name: suggestPoolName(4, ''),
      size: '4',
      vcpus: 4,
      memory_mb: 4 * MB_PER_VCPU,
      arch: '',
      max_runners: 10,
      cluster: '',
      node: '',
      runner_group: '',
      image: '',
      enabled: true,
    };
  }
  const preset = SIZE_PRESETS.find((vcpus) => vcpus === pool.vcpus && pool.memory_mb === vcpus * MB_PER_VCPU);
  return {
    connection_id: pool.connection_id,
    name: pool.name,
    size: preset ? String(preset) : CUSTOM_SIZE,
    vcpus: pool.vcpus,
    memory_mb: pool.memory_mb,
    arch: pool.arch ?? '',
    max_runners: pool.max_runners,
    cluster: pool.cluster ?? '',
    node: pool.node ?? '',
    runner_group: pool.runner_group ?? '',
    image: pool.image ?? '',
    enabled: pool.enabled,
  };
}

function describeCluster(cluster: Cluster): string {
  const arch = cluster.architectures?.length ? cluster.architectures.join(', ') : 'unknown arch';
  return `${cluster.name} (${arch}, ${cluster.active_nodes} ${cluster.active_nodes === 1 ? 'node' : 'nodes'})`;
}

export function PoolDialog({
  open,
  onOpenChange,
  pool,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pool?: Pool;
}) {
  const connections = useConnections();
  const clusters = useClusters();
  const save = useSavePool();

  const readyConnections = (connections.data ?? []).filter((connection) => connection.status === 'ready');
  const firstReady = readyConnections[0]?.id ?? '';
  // Followed while untouched, so a create form picks the first ready connection once they load.
  const values = useMemo(() => initialValues(pool, firstReady), [pool, firstReady]);

  const form = useSchemaForm({
    schema: poolFormSchema,
    values,
    onSubmit: async (output) => {
      try {
        return await save.mutateAsync({ id: pool?.id, input: toPoolInput(output) });
      } catch (error) {
        // The only conflict a pool write has besides a vanished connection is a taken name.
        throw httpStatus(error) === 409 && /name/.test((error as Error).message) ? onField(error, 'name') : error;
      }
    },
    onSaved: () => onOpenChange(false),
  });
  const { setValue, getValues } = form;

  const [size, vcpus, arch, cluster, node, name, image, runnerGroup] = useWatch({
    control: form.control,
    name: ['size', 'vcpus', 'arch', 'cluster', 'node', 'name', 'image', 'runner_group'],
  });

  // The name follows the size and architecture until someone types one. An existing pool's name
  // is never replaced: it is the runs-on value workflows already use.
  const followed = useRef<string | null>(pool ? null : getValues('name'));
  const suggestion = suggestPoolName(vcpus ?? 0, arch);
  useEffect(() => {
    if (followed.current === null || getValues('name') !== followed.current) {
      followed.current = null;
      return;
    }
    followed.current = suggestion;
    if (getValues('name') !== suggestion) setValue('name', suggestion, { shouldDirty: true });
  }, [suggestion, getValues, setValue]);

  // A preset fills in CPU and memory; Custom keeps what is there and shows the two fields.
  useEffect(() => {
    if (size === CUSTOM_SIZE) return;
    const preset = Number(size);
    if (getValues('vcpus') !== preset) setValue('vcpus', preset, { shouldDirty: true });
    const memory = preset * MB_PER_VCPU;
    if (getValues('memory_mb') !== memory) setValue('memory_mb', memory, { shouldDirty: true });
  }, [size, getValues, setValue]);

  // Unpinning the cluster also drops a node pin, which is meaningless without it.
  useEffect(() => {
    if (!cluster && getValues('node')) setValue('node', '', { shouldDirty: true });
  }, [cluster, getValues, setValue]);

  const selectedCluster = (clusters.data ?? []).find((candidate) => candidate.name === cluster);
  const archMissing =
    arch !== '' &&
    selectedCluster !== undefined &&
    (selectedCluster.architectures?.length ?? 0) > 0 &&
    !selectedCluster.architectures?.includes(arch);

  const clusterOptions = (clusters.data ?? []).map((candidate) => ({
    value: candidate.name,
    label: describeCluster(candidate),
  }));
  // A pin to a cluster that is gone (or a list that failed to load) stays selectable.
  if (cluster && !selectedCluster) clusterOptions.push({ value: cluster, label: cluster });

  // What the closed section says, so nobody has to open it to see whether it holds anything.
  const advancedSummary =
    [
      cluster ? `Pinned to ${node ? `${cluster} / ${node}` : cluster}` : null,
      runnerGroup ? `group ${runnerGroup}` : null,
      image ? 'own image' : null,
    ]
      .filter(Boolean)
      .join(', ') || 'Defaults';

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      size="lg"
      title={pool ? 'Edit pool' : 'Create pool'}
      description={
        <>
          A pool is one runner size. Workflows pick it with its name in <InlineCode>runs-on</InlineCode>.
        </>
      }
      submitLabel={pool ? 'Save changes' : 'Create pool'}
      pendingLabel={pool ? 'Saving...' : 'Creating...'}
      errorTitle={pool ? 'Could not save the pool' : 'Could not create the pool'}
    >
      <FormSection id="pool" title="Pool" variant="plain" layout="stack" headingLevel={3}>
        <SelectField
          name="connection_id"
          label="Connection"
          disabled={pool !== undefined}
          placeholder="Choose a connection"
          description={
            readyConnections.length === 0
              ? 'No ready connection. Connect GitHub in the settings first.'
              : pool
                ? 'The connection cannot change after the pool is created.'
                : 'The GitHub organization or repository that can use this pool.'
          }
          options={(connections.data ?? []).map((connection) => ({
            value: connection.id,
            label: connection.status === 'ready' ? connection.name : `${connection.name} (not ready)`,
            disabled: connection.status !== 'ready',
          }))}
        />
        <TextField
          name="name"
          label="Name"
          mono
          autoComplete="off"
          spellCheck={false}
          description={
            <>
              This is the <InlineCode>runs-on</InlineCode> value.{' '}
              {name === suggestion ? (
                'It matches the proposal for this size.'
              ) : (
                <>
                  Proposal: <InlineCode>{suggestion}</InlineCode>{' '}
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="ghr:h-auto ghr:p-0"
                    onClick={() => {
                      followed.current = suggestion;
                      setValue('name', suggestion, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
                    }}
                  >
                    Use it
                  </Button>
                </>
              )}
            </>
          }
        />
      </FormSection>

      <FormSection id="resources" title="Resources" variant="plain" layout="stack" headingLevel={3}>
        <SegmentedField
          name="size"
          label="Size"
          description="Presets use 2 GB of memory per vCPU. CPU and memory are used for scheduling on Oakestra. They are not enforced as limits inside the runner."
          options={SIZE_OPTIONS}
        />
        {size === CUSTOM_SIZE ? (
          <FormGrid>
            <NumberField name="vcpus" label="vCPUs" min={1} max={256} />
            <NumberField name="memory_mb" label="Memory" unit="MB" min={256} />
          </FormGrid>
        ) : null}
        <SelectField
          name="arch"
          label="Architecture"
          emptyOption={{ label: 'Any' }}
          options={ARCH_OPTIONS}
          description="Oakestra does not schedule containers by architecture, so a specific architecture only works when you pin a cluster (under Advanced) whose workers all have it."
        />
        {archMissing ? (
          <Alert variant="warning">
            <TriangleAlertIcon aria-hidden />
            <AlertDescription>
              Cluster {cluster} lists {selectedCluster?.architectures?.join(', ')}, not {arch}. Runners of this pool
              may never start.
            </AlertDescription>
          </Alert>
        ) : null}
      </FormSection>

      <FormSection id="runners" title="Runners" variant="plain" layout="stack" headingLevel={3}>
        <NumberField
          name="max_runners"
          label="Max runners"
          min={1}
          max={100}
          description="How many jobs of this pool run at the same time. Further jobs wait in the GitHub queue."
        />
        <SwitchField
          name="enabled"
          label="Enabled"
          description="A disabled pool takes no new jobs. Jobs that are already running finish."
        />
      </FormSection>

      <FormSection
        id="advanced"
        title="Advanced"
        variant="plain"
        layout="stack"
        headingLevel={3}
        collapsible
        summary={advancedSummary}
      >
        <SelectField
          name="cluster"
          label="Cluster"
          emptyOption={{ label: 'Any cluster' }}
          options={clusterOptions}
          description={clusters.isError ? 'Could not load the clusters. Existing pins are kept.' : undefined}
        />
        <TextField
          name="node"
          label="Node"
          optional
          autoComplete="off"
          disabled={!cluster}
          placeholder={cluster ? undefined : 'Pick a cluster first'}
          description="Hostname of one worker node in the cluster. Leave empty to let Oakestra pick."
        />
        <TextField
          name="runner_group"
          label="Runner group"
          optional
          autoComplete="off"
          placeholder="default"
          description="Has to exist on GitHub already. Use one to limit which repositories may use this pool."
        />
        <TextField
          name="image"
          label="Image override"
          optional
          mono
          autoComplete="off"
          spellCheck={false}
          placeholder="Default runner image"
          description={
            <>
              A custom image needs the GitHub runner at <InlineCode>/home/runner/run.sh</InlineCode>. The easiest way
              is to build on the official image and add your tools.
            </>
          }
        />
      </FormSection>
    </FormDialog>
  );
}
