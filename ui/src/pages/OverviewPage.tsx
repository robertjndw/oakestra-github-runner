import { useAddonPath } from '@oakestra/dashboard-sdk';
import {
  Button,
  CopyButton,
  EmptyState,
  InlineCode,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
  Page,
  QueryState,
  SectionCard,
  StatCard,
  StatGroup,
  StatusBadge,
  StatusDot,
  type StatusTone,
} from '@oakestra/ui';
import { Link } from 'react-router';

import { usePools, useStatus } from '../api/hooks';
import type { Status } from '../api/types';

type StepState = 'done' | 'todo' | 'error';

interface Step {
  id: string;
  state: StepState;
  title: string;
  detail: string;
  /** Page below the addon that fixes the step. */
  page: 'settings' | 'pools';
  action: string;
}

export function buildSteps(status: Status): Step[] {
  const { oakestra } = status;
  const oakestraState: StepState = !oakestra.configured ? 'todo' : oakestra.ok ? 'done' : 'error';
  return [
    {
      id: 'oakestra',
      state: oakestraState,
      title: 'Oakestra service user',
      detail:
        oakestraState === 'done'
          ? `Logged in as ${oakestra.username ?? 'the service user'}.`
          : oakestraState === 'error'
            ? `Login failed: ${oakestra.error ?? 'unknown error'}`
            : 'Runners are created as this user. Add its credentials in the settings.',
      page: 'settings',
      action: oakestraState === 'todo' ? 'Set up' : 'Open settings',
    },
    {
      id: 'connection',
      state: status.connections.ready > 0 ? 'done' : 'todo',
      title: 'GitHub connection',
      detail:
        status.connections.ready > 0
          ? `${status.connections.ready} of ${status.connections.total} connections ready.`
          : status.connections.total > 0
            ? 'A connection exists but is not ready yet. Finish installing the GitHub App.'
            : 'Connect an organization or repository with a GitHub App or a token.',
      page: 'settings',
      action: status.connections.total > 0 ? 'Open settings' : 'Connect GitHub',
    },
    {
      id: 'pool',
      state: status.pools.enabled > 0 ? 'done' : 'todo',
      title: 'Runner pool',
      detail:
        status.pools.enabled > 0
          ? `${status.pools.enabled} of ${status.pools.total} pools enabled.`
          : status.pools.total > 0
            ? 'All pools are disabled. Enable one to receive jobs.'
            : 'A pool is one runner size. Its name is what workflows put in runs-on.',
      page: 'pools',
      action: status.pools.total > 0 ? 'Open pools' : 'Create a pool',
    },
  ];
}

const STEP_TONES: Record<StepState, StatusTone> = { done: 'success', todo: 'neutral', error: 'destructive' };
const STEP_WORDS: Record<StepState, string> = { done: 'done', todo: 'to do', error: 'failed' };

function SetupChecklist({ status }: { status: Status }) {
  const addonPath = useAddonPath();
  const steps = buildSteps(status);
  const complete = steps.every((step) => step.state === 'done');
  return (
    <SectionCard
      title="Setup"
      description={complete ? 'Everything is in place.' : 'Finish these steps to run jobs on Oakestra.'}
    >
      <ol aria-label="Setup steps">
        {steps.map((step) => (
          <li key={step.id} data-state={step.state}>
            <Item size="sm">
              <ItemMedia>
                <StatusDot tone={STEP_TONES[step.state]} />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>
                  {step.title}
                  <span className="ghr:sr-only"> ({STEP_WORDS[step.state]})</span>
                </ItemTitle>
                <ItemDescription>{step.detail}</ItemDescription>
              </ItemContent>
              {step.state === 'done' ? null : (
                <ItemActions>
                  <Button asChild size="sm" variant={step.state === 'error' ? 'outline' : 'default'}>
                    <Link to={addonPath(step.page)}>{step.action}</Link>
                  </Button>
                </ItemActions>
              )}
            </Item>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}

function RunsOnSnippets() {
  const pools = usePools();
  const addonPath = useAddonPath();
  return (
    <SectionCard
      title="Use a pool in a workflow"
      description="Set runs-on to the name of a pool. This works in workflows of the organization or repository the pool is connected to."
      actions={
        <Button asChild size="sm" variant="outline">
          <Link to={addonPath('pools')}>Manage pools</Link>
        </Button>
      }
    >
      <QueryState query={pools} scope="section" errorTitle="Could not load the pools">
        {(list) =>
          list.length === 0 ? (
            <EmptyState size="sm" title="No pools yet" description="Create a pool to get a runs-on value." />
          ) : (
            <ItemGroup>
              {list.map((pool) => (
                <Item key={pool.id} size="sm" variant="outline">
                  <ItemContent>
                    <ItemTitle>
                      <InlineCode>runs-on: {pool.name}</InlineCode>
                    </ItemTitle>
                  </ItemContent>
                  <ItemActions>
                    {pool.enabled ? null : <StatusBadge tone="neutral">Disabled</StatusBadge>}
                    <CopyButton
                      size="icon-xs"
                      value={`runs-on: ${pool.name}`}
                      label={`Copy runs-on for ${pool.name}`}
                    />
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          )
        }
      </QueryState>
    </SectionCard>
  );
}

function QueuedJobHelp() {
  return (
    <SectionCard title="If a job stays queued" description="The usual reasons, most likely first.">
      <ul className="ghr:list-inside ghr:list-disc ghr:space-y-1 ghr:text-sm ghr:text-muted-foreground">
        <li>A runner takes 15 to 30 seconds to start, and longer the first time a node pulls the image.</li>
        <li>
          The pool shows an error on the Pools page. GitHub rejected the credentials, or Oakestra could not start the
          runner.
        </li>
        <li>
          <InlineCode>runs-on</InlineCode> does not match the pool name exactly, or lists other labels next to it.
        </li>
        <li>
          The repository is public. GitHub keeps public repositories away from an organization&apos;s runners until you
          allow them in the runner group settings.
        </li>
        <li>The pool already runs as many jobs as its max runners allows.</li>
      </ul>
    </SectionCard>
  );
}

function Limitations() {
  return (
    <SectionCard title="Limitations" description="What this version does not do yet.">
      <ul className="ghr:list-inside ghr:list-disc ghr:space-y-1 ghr:text-sm ghr:text-muted-foreground">
        <li>
          Jobs cannot use <InlineCode>container:</InlineCode>, service containers, Docker actions or{' '}
          <InlineCode>docker build</InlineCode>.
        </li>
        <li>
          Runners use the minimal official runner image, not the full ubuntu-latest toolset. Install what a job needs
          in a step.
        </li>
        <li>CPU and memory of a pool guide scheduling. They are not enforced as limits.</li>
      </ul>
    </SectionCard>
  );
}

export default function OverviewPage() {
  const status = useStatus();
  const addonPath = useAddonPath();

  return (
    <Page
      title="GitHub runners"
      description="Run GitHub Actions jobs on your Oakestra cluster. Each job gets a fresh runner container."
      actions={
        <Button asChild variant="outline">
          <Link to={addonPath('runners')}>View runners</Link>
        </Button>
      }
    >
      <QueryState query={status} skeleton="cards" errorTitle="Could not load the status">
        {(data) => (
          <>
            <StatGroup>
              <StatCard label="Pending runners" value={data.runners.pending} hint="Starting on Oakestra" />
              <StatCard label="Idle runners" value={data.runners.idle} hint="Waiting for a job" />
              <StatCard label="Busy runners" value={data.runners.busy} hint="Running a job" />
            </StatGroup>
            <SetupChecklist status={data} />
          </>
        )}
      </QueryState>
      <RunsOnSnippets />
      <QueuedJobHelp />
      <Limitations />
    </Page>
  );
}
