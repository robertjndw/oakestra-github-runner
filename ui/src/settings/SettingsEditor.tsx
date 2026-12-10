import { FormSection, InlineCode, type SecretChange } from '@oakestra/ui';
import { ChoiceField, SecretField, SettingsForm, TextField, useSchemaForm } from '@oakestra/ui/form';
import { useMemo } from 'react';
import { useWatch } from 'react-hook-form';
import { z } from 'zod';

import {
  useCreateTokenConnection,
  useSaveOakestraCredentials,
  useStartAppManifest,
} from '../api/hooks';
import type { AppManifest, OakestraStatus } from '../api/types';
import { useCanWrite } from '../components/permissions';
import { httpStatus, onField } from '../lib/errors';
import { currentPageUrl, submitManifestForm } from '../lib/manifest-form';
import { GITHUB_URL_HELP, GITHUB_URL_PATTERN } from '../lib/validation';

const KEEP: SecretChange = { action: 'keep' };

const NEW_CONNECTION = { kind: 'app', name: '', url: '', token: '' } as const;

const settingsSchema = z.object({
  oakestra: z.object({
    username: z.string(),
    password: z.discriminatedUnion('action', [
      z.object({ action: z.literal('keep') }),
      z.object({ action: z.literal('replace'), value: z.string() }),
      z.object({ action: z.literal('clear') }),
    ]),
    organization: z.string(),
  }),
  connection: z.object({
    kind: z.enum(['app', 'pat']),
    name: z.string(),
    url: z.string(),
    token: z.string(),
  }),
});
type SettingsValues = z.infer<typeof settingsSchema>;

/** Whether the service user part differs from what the backend holds. */
function credentialsChanged(saved: OakestraStatus, values: SettingsValues['oakestra']): boolean {
  return (
    values.username.trim() !== (saved.username ?? '') ||
    values.organization.trim() !== (saved.organization ?? '') ||
    values.password.action === 'replace'
  );
}

/** The connection part is a new record: left empty, nothing is created. */
function addingConnection(values: SettingsValues['connection']): boolean {
  return values.name.trim() !== '' || values.url.trim() !== '' || values.token !== '';
}

/**
 * The rules that depend on the saved state. The backend takes the service user only as a whole,
 * password included, so changing the user or organization needs the password again.
 */
function withRules(saved: OakestraStatus) {
  return settingsSchema.superRefine(({ oakestra, connection }, ctx) => {
    if (saved.source !== 'env' && credentialsChanged(saved, oakestra)) {
      if (oakestra.username.trim() === '') {
        ctx.addIssue({ code: 'custom', path: ['oakestra', 'username'], message: 'Enter the username.' });
      }
      if (oakestra.password.action !== 'replace' || oakestra.password.value === '') {
        ctx.addIssue({
          code: 'custom',
          path: ['oakestra', 'password'],
          message: saved.source === 'stored' ? 'Enter the password again to change the user.' : 'Enter the password.',
        });
      }
    }
    if (addingConnection(connection)) {
      if (connection.name.trim() === '') {
        ctx.addIssue({ code: 'custom', path: ['connection', 'name'], message: 'Enter a name.' });
      }
      if (!GITHUB_URL_PATTERN.test(connection.url.trim())) {
        ctx.addIssue({ code: 'custom', path: ['connection', 'url'], message: GITHUB_URL_HELP });
      }
      if (connection.kind === 'pat' && connection.token === '') {
        ctx.addIssue({ code: 'custom', path: ['connection', 'token'], message: 'Enter a token.' });
      }
    }
  });
}

// The backend's field names, should it ever report errors per field, mapped to this form's.
const SERVER_FIELDS: Record<string, string> = {
  username: 'oakestra.username',
  password: 'oakestra.password',
  organization: 'oakestra.organization',
  name: 'connection.name',
  config_url: 'connection.url',
  token: 'connection.token',
};

export function SettingsEditor({ oakestra }: { oakestra: OakestraStatus }) {
  const canWrite = useCanWrite();
  const saveCredentials = useSaveOakestraCredentials();
  const createConnection = useCreateTokenConnection();
  const startManifest = useStartAppManifest();

  const schema = useMemo(() => withRules(oakestra), [oakestra]);
  const values = useMemo<SettingsValues>(
    () => ({
      oakestra: { username: oakestra.username ?? '', password: KEEP, organization: oakestra.organization ?? '' },
      connection: NEW_CONNECTION,
    }),
    [oakestra],
  );

  const form = useSchemaForm({
    schema,
    values,
    mapServerField: (path) => SERVER_FIELDS[path],
    onSubmit: async ({ oakestra: credentials, connection }): Promise<AppManifest | undefined> => {
      if (oakestra.source !== 'env' && credentialsChanged(oakestra, credentials)) {
        const password = credentials.password.action === 'replace' ? credentials.password.value : '';
        const organization = credentials.organization.trim();
        await saveCredentials.mutateAsync({
          username: credentials.username.trim(),
          password,
          organization: organization || undefined,
        });
      }
      if (!addingConnection(connection)) return undefined;
      const target = { name: connection.name.trim(), config_url: connection.url.trim() };
      if (connection.kind === 'app') {
        return startManifest.mutateAsync({ ...target, redirect_url: currentPageUrl() });
      }
      try {
        await createConnection.mutateAsync({ ...target, token: connection.token });
      } catch (error) {
        // GitHub's verdict on the token is the one refusal that belongs to a single field.
        throw httpStatus(error) === 400 && /token/i.test((error as Error).message) ? onField(error, 'token') : error;
      }
      return undefined;
    },
    onSaved: (_, manifest) => {
      // A saved secret is not shown again, and a created connection leaves an empty draft for the
      // next one.
      form.reset(
        { oakestra: { ...form.getValues('oakestra'), password: KEEP }, connection: NEW_CONNECTION },
        { keepDirtyValues: false },
      );
      // After the reset, so the leave guard does not stop the browser on its way to GitHub.
      if (manifest) submitManifestForm(manifest.post_url, manifest.manifest);
    },
  });

  const [kind, name, url, token] = useWatch({
    control: form.control,
    name: ['connection.kind', 'connection.name', 'connection.url', 'connection.token'],
  });
  const toGitHub = kind === 'app' && addingConnection({ kind, name, url, token });

  const editCredentials = oakestra.source !== 'env';
  // Viewers see the stored values; adding a connection is nothing they could look at.
  if (!editCredentials && !canWrite) return null;

  return (
    <SettingsForm
      form={form}
      readOnly={!canWrite}
      // The page says once why nothing can be changed.
      readOnlyNotice={null}
      errorTitle="Could not save the settings"
      submitLabel={toGitHub ? 'Continue on GitHub' : 'Save changes'}
    >
      {editCredentials ? (
        <FormSection
          id="oakestra"
          title="Oakestra service user"
          description="Use a separate Oakestra user for this addon, not your own account. Oakestra only shows services to the user who created them, so runners started under a personal account would be invisible to everyone else. An admin can create the user on the Users page."
        >
          <TextField name="oakestra.username" label="Username" autoComplete="off" />
          <SecretField
            name="oakestra.password"
            label="Password"
            stored={oakestra.source === 'stored'}
            autoComplete="new-password"
          />
          <TextField
            name="oakestra.organization"
            label="Organization"
            autoComplete="off"
            optional
            description="Leave empty for the root organization."
          />
        </FormSection>
      ) : null}
      {canWrite ? (
        <FormSection
          id="connection"
          title="Add a GitHub connection"
          description="Leave it empty to keep the connections you have."
        >
          <ChoiceField
            name="connection.kind"
            label="Connect with"
            options={[
              {
                value: 'app',
                label: 'GitHub App (recommended)',
                description:
                  'GitHub creates an App for you after you confirm, and the backend keeps its key. Saving opens GitHub; afterwards install the App and choose the installation above. The App asks for one permission: Self-hosted runners for an organization, Administration for a single repository, because GitHub has no narrower one for repository runners.',
              },
              {
                value: 'pat',
                label: 'Personal access token',
                description: 'Works without creating a GitHub App. It is stored encrypted and never shown again.',
              },
            ]}
          />
          <TextField
            name="connection.name"
            label="Name"
            autoComplete="off"
            description={
              kind === 'app'
                ? 'Shown in the list of connections and as the name of the GitHub App.'
                : 'Shown in the list of connections.'
            }
          />
          <TextField
            name="connection.url"
            label="Organization or repository URL"
            mono
            autoComplete="off"
            spellCheck={false}
            placeholder="https://github.com/my-org"
            description="With an organization URL, every repository the runner group allows can use the pools. With a repository URL, only that repository can."
          />
          {kind === 'pat' ? (
            <SecretField
              name="connection.token"
              label="Token"
              autoComplete="new-password"
              description={
                <>
                  Classic token: <InlineCode>repo</InlineCode> for a repository, <InlineCode>admin:org</InlineCode>{' '}
                  for an organization. Fine-grained token: Administration read and write for a repository,
                  Self-hosted runners read and write for an organization.
                </>
              }
            />
          ) : null}
        </FormSection>
      ) : null}
    </SettingsForm>
  );
}
