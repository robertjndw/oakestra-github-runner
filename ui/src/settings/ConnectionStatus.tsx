import { describeError, useNotify } from '@oakestra/dashboard-sdk';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  ConfirmDialog,
  DisabledReason,
  EmptyState,
  Fact,
  FactList,
  Inline,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  QueryErrorAlert,
  QueryState,
  SectionCard,
  Stack,
  StatusBadge,
  Subsection,
  captionClassName,
} from '@oakestra/ui';
import { ExternalLinkIcon, LinkIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import {
  useCompleteAppManifest,
  useConnections,
  useDeleteConnection,
  useInstallations,
  useSelectInstallation,
} from '../api/hooks';
import type { Connection, OakestraStatus } from '../api/types';
import { READ_ONLY_REASON, useCanWrite } from '../components/permissions';
import { ConnectionStatusBadge } from '../components/status';
import { httpStatus } from '../lib/errors';

const target = (connection: Connection) => connection.config_url.replace(/^https:\/\/github\.com\//, '');

function OakestraLogin({ oakestra }: { oakestra: OakestraStatus }) {
  return (
    <Subsection title="Oakestra service user" description="The account the backend uses to create runner services.">
      <div>
        {!oakestra.configured ? (
          <StatusBadge tone="warning">Not configured</StatusBadge>
        ) : oakestra.ok ? (
          <StatusBadge tone="success">Login works</StatusBadge>
        ) : (
          <StatusBadge tone="destructive">Login failed</StatusBadge>
        )}
      </div>
      {oakestra.configured ? (
        <FactList>
          <Fact label="Source">
            {oakestra.source === 'env'
              ? 'Environment variables'
              : oakestra.source === 'stored'
                ? 'Entered here'
                : undefined}
          </Fact>
          <Fact label="Username">{oakestra.username}</Fact>
          <Fact label="Organization">{oakestra.organization || undefined}</Fact>
        </FactList>
      ) : null}
      {oakestra.configured && !oakestra.ok && oakestra.error ? (
        <Alert variant="destructive">
          <AlertDescription>{oakestra.error}</AlertDescription>
        </Alert>
      ) : null}
      {oakestra.source === 'env' ? (
        <p className={captionClassName}>
          These credentials come from the backend&apos;s environment variables and cannot be changed here.
        </p>
      ) : null}
    </Subsection>
  );
}

function InstallationStep({ connection }: { connection: Connection }) {
  const installations = useInstallations(connection.id);
  const select = useSelectInstallation();
  const canWrite = useCanWrite();

  return (
    <Alert variant="warning" data-testid={`install-${connection.id}`}>
      <AlertTitle>Finish connecting {connection.name}</AlertTitle>
      <AlertDescription>
        <p>
          The GitHub App exists but is not installed yet. Install it on{' '}
          <span className="ghr:font-medium">{target(connection)}</span>, then choose the installation.
        </p>
        <Inline gap="sm">
          {connection.app_html_url ? (
            <Button asChild size="sm">
              <a href={`${connection.app_html_url}/installations/new`} target="_blank" rel="noreferrer">
                Install the GitHub App <ExternalLinkIcon aria-hidden />
              </a>
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            loading={installations.isFetching}
            onClick={() => void installations.refetch()}
          >
            <RefreshCwIcon aria-hidden /> Refresh installations
          </Button>
        </Inline>
        {installations.isError ? (
          <QueryErrorAlert
            title="Could not load the installations"
            error={installations.error}
            onRetry={() => void installations.refetch()}
          />
        ) : installations.data?.length === 0 ? (
          <p>No installations found yet. Install the App, then refresh.</p>
        ) : installations.data ? (
          <ItemGroup className="ghr:w-full">
            {installations.data.map((installation) => (
              <Item key={installation.id} variant="outline" size="sm">
                <ItemContent>
                  <ItemTitle>{installation.account}</ItemTitle>
                  <ItemDescription>{installation.target_type}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <DisabledReason reason={canWrite ? undefined : READ_ONLY_REASON}>
                    <Button
                      size="sm"
                      disabled={!canWrite}
                      loading={select.isPending}
                      onClick={() => select.mutate({ connectionId: connection.id, installationId: installation.id })}
                    >
                      Use this installation
                    </Button>
                  </DisabledReason>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

/**
 * GitHub sends the browser back here with `code` and `state` after the App was created. The code
 * is single use, so the exchange runs once, and the parameters go first: a reload must not replay
 * it.
 */
function useAppManifestCallback() {
  const notify = useNotify();
  const complete = useCompleteAppManifest();
  const [params, setParams] = useSearchParams();
  // React's double effect run in development must not exchange the code twice.
  const handled = useRef(false);
  useEffect(() => {
    const code = params.get('code');
    const state = params.get('state');
    if (!code || !state || handled.current) return;
    handled.current = true;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('code');
        next.delete('state');
        return next;
      },
      { replace: true },
    );
    complete.mutate(
      { code, state },
      { onSuccess: () => notify.info('Now install the GitHub App to finish the connection.') },
    );
  }, [params, setParams, complete, notify]);
  return complete.isPending;
}

function GitHubConnections() {
  const connections = useConnections();
  const remove = useDeleteConnection();
  const canWrite = useCanWrite();
  const finishing = useAppManifestCallback();
  const [deleting, setDeleting] = useState<Connection | null>(null);

  const closeDelete = () => {
    setDeleting(null);
    remove.reset();
  };

  return (
    <Subsection title="GitHub connections" description="Organizations and repositories your pools can serve.">
      {finishing ? <p className={captionClassName}>Finishing the GitHub App setup...</p> : null}
      <QueryState query={connections} scope="section" errorTitle="Could not load the connections">
        {(list) => (
          <>
            {list
              .filter((connection) => connection.status === 'pending_installation')
              .map((connection) => (
                <InstallationStep key={connection.id} connection={connection} />
              ))}
            {list.length === 0 ? (
              <EmptyState
                size="sm"
                icon={<LinkIcon aria-hidden />}
                title="No connections yet"
                description="Add one with a GitHub App or a token below."
              />
            ) : (
              <ItemGroup>
                {list.map((connection) => (
                  <Item key={connection.id} variant="outline" size="sm">
                    <ItemContent>
                      <ItemTitle>
                        {connection.name}
                        <Badge variant="outline">{connection.auth_kind === 'app' ? 'GitHub App' : 'Token'}</Badge>
                      </ItemTitle>
                      <ItemDescription>
                        <a href={connection.config_url} target="_blank" rel="noreferrer">
                          {target(connection)} <ExternalLinkIcon aria-hidden className="ghr:inline ghr:size-3" />
                        </a>
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                      <ConnectionStatusBadge status={connection.status} />
                      <DisabledReason reason={canWrite ? undefined : READ_ONLY_REASON}>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${connection.name}`}
                          disabled={!canWrite}
                          onClick={() => setDeleting(connection)}
                        >
                          <Trash2Icon aria-hidden />
                        </Button>
                      </DisabledReason>
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
            )}
          </>
        )}
      </QueryState>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) closeDelete();
        }}
        title={deleting ? `Delete connection ${deleting.name}?` : 'Delete the connection?'}
        description="The stored credential is removed. A GitHub App stays in your GitHub account and has to be removed there."
        // The dialog stays open with the reason, which for a 409 is what to do first.
        error={
          remove.isError
            ? httpStatus(remove.error) === 409
              ? 'Pools still use this connection. Delete or move those pools first.'
              : describeError(remove.error)
            : undefined
        }
        confirmLabel="Delete connection"
        pendingLabel="Deleting..."
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id, { onSuccess: closeDelete });
        }}
      />
    </Subsection>
  );
}

export function ConnectionStatus({ oakestra }: { oakestra: OakestraStatus }) {
  return (
    <SectionCard title="Connection status">
      <Stack gap="lg">
        <OakestraLogin oakestra={oakestra} />
        <GitHubConnections />
      </Stack>
    </SectionCard>
  );
}
