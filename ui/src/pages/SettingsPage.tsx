import { Page, QueryState } from '@oakestra/ui';

import { useStatus } from '../api/hooks';
import { ReadOnlyNotice, useCanWrite } from '../components/permissions';
import { ConnectionStatus } from '../settings/ConnectionStatus';
import { SettingsEditor } from '../settings/SettingsEditor';

export default function SettingsPage() {
  const canWrite = useCanWrite();
  const status = useStatus();
  return (
    <Page width="readable" title="Settings" description="Connect GitHub and the Oakestra service user.">
      {canWrite ? null : <ReadOnlyNotice what="the settings" />}
      <QueryState query={status} skeleton="form" errorTitle="Could not load the settings">
        {({ oakestra }) => (
          <>
            <ConnectionStatus oakestra={oakestra} />
            <SettingsEditor oakestra={oakestra} />
          </>
        )}
      </QueryState>
    </Page>
  );
}
