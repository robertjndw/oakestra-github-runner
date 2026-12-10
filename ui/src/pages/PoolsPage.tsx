import { useAddonPath } from '@oakestra/dashboard-sdk';
import {
  Alert,
  AlertDescription,
  Button,
  ConfirmDialog,
  DropdownMenuItem,
  EmptyState,
  Fact,
  FactList,
  InlineCode,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
  Page,
  QueryState,
  RowMenu,
  formatMegabytes,
} from '@oakestra/ui';
import { DataList } from '@oakestra/ui/data-table';
import { LayersIcon, PlusIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { useConnections, useDeletePool, usePools } from '../api/hooks';
import type { Pool } from '../api/types';
import { READ_ONLY_REASON, ReadOnlyNotice, useCanWrite } from '../components/permissions';
import { PoolStatusBadge } from '../components/status';
import { useConnectionNames } from '../components/use-names';
import { PoolDialog } from './PoolDialog';

type PoolRow = Pool & { connection_name: string };

// Module scope: DataList rebuilds its rows when these change.
const searchValue = (pool: PoolRow) => `${pool.name} ${pool.connection_name} ${pool.cluster ?? ''}`;
const sortOptions = [
  { id: 'name', label: 'Name', value: (pool: PoolRow) => pool.name },
  { id: 'connection', label: 'Connection', value: (pool: PoolRow) => pool.connection_name },
] as const;

function placement(pool: Pool): string {
  if (!pool.cluster) return 'Any cluster';
  return pool.node ? `${pool.cluster} / ${pool.node}` : pool.cluster;
}

export default function PoolsPage() {
  const pools = usePools();
  const connections = useConnections();
  const deletePool = useDeletePool();
  const canWrite = useCanWrite();
  const addonPath = useAddonPath();

  const [editing, setEditing] = useState<Pool | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Pool | null>(null);

  const connectionName = useConnectionNames();

  // Names go into the rows, see useNames.
  const rows = useMemo(
    () =>
      pools.data?.map((pool) => ({
        ...pool,
        connection_name: connectionName(pool.connection_id),
      })),
    [pools.data, connectionName],
  );

  const hasReadyConnection = connections.data?.some((connection) => connection.status === 'ready');

  const createButton = (
    <Button disabled={!canWrite} title={canWrite ? undefined : READ_ONLY_REASON} onClick={() => setEditing('new')}>
      <PlusIcon aria-hidden /> Create pool
    </Button>
  );

  return (
    <Page
      title="Pools"
      description="Each pool is one runner size. Workflows pick a pool with its name in runs-on."
      actions={createButton}
    >
      {canWrite ? null : <ReadOnlyNotice what="the pools" />}
      <Alert variant="info">
        <AlertDescription>
          {/* AlertDescription is a grid, so bare text and inline elements would each get a row. */}
          <p>
            CPU and memory guide scheduling on Oakestra. They are not enforced as limits. Jobs
            cannot use <InlineCode>container:</InlineCode>, service containers, Docker actions or{' '}
            <InlineCode>docker build</InlineCode>.
          </p>
        </AlertDescription>
      </Alert>
      <QueryState query={pools} skeleton="list" errorTitle="Could not load the pools">
        {() => (
          <DataList
            label="Pools"
            noun="pool"
            data={rows}
            getRowId={(pool) => pool.id}
            searchValue={searchValue}
            searchPlaceholder="Search pools"
            sortOptions={sortOptions}
            emptyState={
              <EmptyState
                icon={<LayersIcon aria-hidden />}
                title="No pools yet"
                description={
                  hasReadyConnection
                    ? 'Create a pool to get a runs-on value for your workflows.'
                    : 'Connect GitHub first, then create a pool.'
                }
                actions={
                  hasReadyConnection ? (
                    createButton
                  ) : (
                    <Button asChild variant="outline">
                      <Link to={addonPath('settings')}>Open settings</Link>
                    </Button>
                  )
                }
              />
            }
            renderItem={(pool) => (
              <Item>
                <ItemContent>
                  <ItemTitle className="ghr:font-mono">{pool.name}</ItemTitle>
                  {pool.last_error ? (
                    <ItemDescription className="ghr:text-destructive">{pool.last_error}</ItemDescription>
                  ) : null}
                  <FactList layout="inline">
                    <Fact label="Connection">{pool.connection_name}</Fact>
                    <Fact label="Size">
                      {pool.vcpus} vCPU, {formatMegabytes(pool.memory_mb)}
                    </Fact>
                    <Fact label="Architecture">{pool.arch || 'Any'}</Fact>
                    <Fact label="Max runners">{pool.max_runners}</Fact>
                    <Fact label="Placement">{placement(pool)}</Fact>
                  </FactList>
                </ItemContent>
                <ItemActions>
                  <PoolStatusBadge pool={pool} />
                  <RowMenu label={`Actions for ${pool.name}`} size="icon-sm">
                    <DropdownMenuItem disabled={!canWrite} onSelect={() => setEditing(pool)}>
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" disabled={!canWrite} onSelect={() => setDeleting(pool)}>
                      Delete
                    </DropdownMenuItem>
                  </RowMenu>
                </ItemActions>
              </Item>
            )}
          />
        )}
      </QueryState>
      {editing ? (
        <PoolDialog
          // A fresh form per pool, and per opening of the dialog.
          key={editing === 'new' ? 'new' : editing.id}
          open
          pool={editing === 'new' ? undefined : editing}
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={`Delete ${deleting?.name ?? 'the pool'}?`}
        description="Its runners are removed right away, so jobs running on them fail. Workflows that still use the name in runs-on stay queued. To let running jobs finish, disable the pool instead and delete it later."
        confirmLabel="Delete"
        pendingLabel="Deleting..."
        destructive
        pending={deletePool.isPending}
        onConfirm={() => {
          if (!deleting) return;
          // Closes either way: a failure is toasted by the mutation.
          deletePool.mutate(deleting.id, { onSettled: () => setDeleting(null) });
        }}
      />
    </Page>
  );
}
