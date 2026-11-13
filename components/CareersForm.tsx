'use client';

import { useActionState, useState, type FormEvent } from 'react';
import DeployButton from './DeployButton';
import WebsitePreview from './WebsitePreview';
import CareerRoleEditor from './careers/CareerRoleEditor';
import CareersField from './careers/CareersField';
import { careersContentSchema, publishedCareersSchema, careersFieldErrors, type CareersContent, type CareerRole, type CareersSaveResult } from '@/lib/careers-schema';

const pageFields = [
  ['title', 'Page heading', 300, 0], ['intro', 'Introduction', 2000, 3],
  ['cultureTitle', 'Culture heading', 300, 0], ['cultureDescription', 'Culture description', 2000, 3],
] as const;
const seoFields = [['seoTitle', 'Search title', 300, 0], ['description', 'Search description', 1000, 3]] as const;
const interestFields = [
  ['interestTitle', 'Widget heading', 300, 0], ['interestDescription', 'Widget description', 1000, 3],
  ['interestSubmitLabel', 'Button label', 100, 0], ['interestSuccessMessage', 'Success message', 1000, 3],
] as const;
type Intent = 'draft' | 'publish';

function focusField(path: string, content: CareersContent) {
  const [, index, key] = path.split('.');
  const id = path.startsWith('roles.') ? `${content.roles[Number(index)]?.id}-${key}` : `careers-${path}`;
  const field = document.getElementById(id);
  if (!field) return;
  let details = field.closest('details');
  while (details) { details.open = true; details = details.parentElement?.closest('details') ?? null; }
  field.focus();
  field.scrollIntoView({ block: 'center' });
}

export default function CareersForm({ content, expectedUpdatedAt, state, action, deployable }: {
  content: CareersContent; expectedUpdatedAt: string; state: { hasDraft: boolean; staged: boolean }; deployable: boolean;
  action: (previous: CareersSaveResult | undefined, form: FormData) => Promise<CareersSaveResult>;
}) {
  const [result, formAction, pending] = useActionState(action, undefined);
  const [fields, setFields] = useState(content);
  const [preview, setPreview] = useState(false);
  const [validationIntent, setValidationIntent] = useState<Intent | null>(null);
  const [removed, setRemoved] = useState<{ role: CareerRole; index: number } | null>(null);
  const serialized = JSON.stringify(fields);
  const edited = serialized !== JSON.stringify(content);
  const validation = validationIntent ? (validationIntent === 'publish' ? publishedCareersSchema : careersContentSchema).safeParse(fields) : null;
  const errors = validation && !validation.success ? careersFieldErrors(validation.error.issues) : {};
  const openCount = fields.roles.filter(role => role.isOpen).length;
  const deployBlocked = pending || edited || state.hasDraft;

  const updateRole = (id: string, patch: Partial<CareerRole>) => setFields(current => ({ ...current, roles: current.roles.map(role => role.id === id ? { ...role, ...patch } : role) }));
  const moveRole = (index: number, direction: number) => setFields(current => {
    const roles = [...current.roles];
    if (!roles[index + direction]) return current;
    [roles[index], roles[index + direction]] = [roles[index + direction], roles[index]];
    return { ...current, roles };
  });
  const addRole = () => {
    const role: CareerRole = { id: `role-${crypto.randomUUID()}`, title: '', department: '', summary: '', location: '', employmentType: 'Full-time', duration: '', compensation: '', applyUrl: '', isOpen: false };
    setFields(current => ({ ...current, roles: [...current.roles, role] }));
    requestAnimationFrame(() => document.getElementById(`${role.id}-title`)?.focus());
  };
  const undoRemoval = () => {
    if (!removed || fields.roles.length >= 100) return;
    setFields(current => {
      const roles = [...current.roles];
      roles.splice(Math.min(removed.index, roles.length), 0, removed.role);
      return { ...current, roles };
    });
    requestAnimationFrame(() => document.getElementById(`${removed.role.id}-title`)?.focus());
    setRemoved(null);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    const intent: Intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish' ? 'publish' : 'draft';
    setValidationIntent(intent);
    const checked = (intent === 'publish' ? publishedCareersSchema : careersContentSchema).safeParse(fields);
    if (!checked.success) {
      event.preventDefault();
      setPreview(false);
      const first = checked.error.issues[0].path.join('.');
      requestAnimationFrame(() => focusField(first, fields));
    }
  };

  return <form action={formAction} onSubmit={submit} noValidate className="mt-6 space-y-6 pb-32">
    <input type="hidden" name="content" value={serialized} />
    <input type="hidden" name="expectedUpdatedAt" value={expectedUpdatedAt} />
    <p className="text-sm leading-relaxed">Save a private draft while you work. Use “Save for next build” when the roles are ready, then deploy the website.</p>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Careers editor view">
      <button type="button" disabled={pending} aria-pressed={!preview} className={!preview ? 'cms-btn-primary' : 'cms-btn'} onClick={() => setPreview(false)}>Edit</button>
      <button type="button" disabled={pending} aria-pressed={preview} className={preview ? 'cms-btn-primary' : 'cms-btn'} onClick={() => setPreview(true)}>Preview</button>
    </div>
    {Object.keys(errors).length > 0 && <p role="alert" className="rounded-lg border border-wareongo-sienna/40 p-3 text-sm text-wareongo-sienna">Check the highlighted fields before {validationIntent === 'publish' ? 'saving for the next build' : 'saving your draft'}.</p>}
    {result && !result.ok && !pending && <p role="alert" className="rounded-lg border border-wareongo-sienna/40 p-3 text-sm text-wareongo-sienna">{result.error}</p>}

    <fieldset disabled={pending} hidden={preview} className="space-y-6">
      <legend className="sr-only">Careers page content</legend>
      <section className="space-y-4" aria-labelledby="careers-role-editor">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="careers-role-editor" className="ui-panel-title">Roles</h2>
            <p className="cms-hint">{openCount} open · {fields.roles.length - openCount} closed. The order here is the order on the website.</p>
          </div>
          <button type="button" className="cms-btn" disabled={fields.roles.length >= 100} onClick={addRole}>+ Add role</button>
        </div>
        {removed && <div className="cms-card flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-sm">{removed.role.title || 'New role'} removed from this draft.</p>
          <button type="button" className="cms-btn" disabled={fields.roles.length >= 100} onClick={undoRemoval}>Undo removal</button>
        </div>}
        {fields.roles.map((role, index) => <CareerRoleEditor key={role.id} role={role} index={index} count={fields.roles.length}
          applicationEmail={fields.applicationEmail} errors={errors} onChange={patch => updateRole(role.id, patch)}
          onMove={direction => moveRole(index, direction)} onRemove={() => {
            setRemoved({ role, index });
            setFields(current => ({ ...current, roles: current.roles.filter(item => item.id !== role.id) }));
          }} />)}
        {fields.roles.length === 0 && <div className="cms-card py-8 text-center">
          <h3 className="ui-card-title">No Roles Yet</h3>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed">Add a role to start hiring. Approving an empty list removes all openings from the next website build.</p>
        </div>}
      </section>

      <details className="cms-card">
        <summary className="cursor-pointer py-2 text-base font-semibold">Fallback Application Email</summary>
        <div className="mt-4">
          <CareersField id="careers-applicationEmail" label="Fallback email" optional type="email" value={fields.applicationEmail} maxLength={254}
            hint="Only used by roles without an application link. Leave this blank if every role uses a Google Form or another application link."
            error={errors.applicationEmail} onChange={applicationEmail => setFields(current => ({ ...current, applicationEmail }))} />
        </div>
      </details>
      <details className="cms-card">
        <summary className="cursor-pointer py-2 text-base font-semibold">Page Copy</summary>
        <div className="mt-5 space-y-5">
          {pageFields.map(([key, label, maxLength, rows]) => <CareersField key={key} id={`careers-${key}`} label={label} maxLength={maxLength} rows={rows || undefined}
            value={fields[key]} error={errors[key]} onChange={value => setFields(current => ({ ...current, [key]: value }))} />)}
        </div>
      </details>
      <details className="cms-card">
        <summary className="cursor-pointer py-2 text-base font-semibold">General Applications Widget</summary>
        <p className="cms-hint">A compact dark section with a button that opens the application form in a popup. The button label is used for both opening and sending the form. Submissions are saved in the Careers applications list.</p>
        <div className="mt-5 space-y-5">
          {interestFields.map(([key, label, maxLength, rows]) => <CareersField key={key} id={`careers-${key}`} label={label} maxLength={maxLength} rows={rows || undefined}
            value={fields[key]} error={errors[key]} onChange={value => setFields(current => ({ ...current, [key]: value }))} />)}
        </div>
      </details>
      <details className="cms-card">
        <summary className="cursor-pointer py-2 text-base font-semibold">Search Listing</summary>
        <p className="cms-hint">The page title and description used in search results.</p>
        <div className="mt-5 space-y-5">
          {seoFields.map(([key, label, maxLength, rows]) => <CareersField key={key} id={`careers-${key}`} label={label} maxLength={maxLength} rows={rows || undefined}
            value={fields[key]} error={errors[key]} onChange={value => setFields(current => ({ ...current, [key]: value }))} />)}
        </div>
      </details>
    </fieldset>
    {preview && <WebsitePreview title="Careers page preview" content={{ type: 'careers', content: fields }} />}

    <div className="sticky bottom-0 z-10 rounded-xl border border-ui-outline bg-ui-surface p-4">
      <p role="status" className="mb-3 text-sm">{pending ? 'Saving…' : edited ? 'Unsaved changes' : state.hasDraft ? 'Private draft changes' : state.staged ? 'Approved for the next build' : 'Approved copy matches the last requested build'}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" name="intent" value="draft" disabled={pending} className="cms-btn">Save draft</button>
        <button type="submit" name="intent" value="publish" disabled={pending} className="cms-btn-primary">Save for next build</button>
        {deployable && <fieldset disabled={deployBlocked} aria-describedby={deployBlocked ? 'careers-deploy-hint' : undefined}>
          <legend className="sr-only">Deployment</legend>
          <DeployButton configured variant="subtle" label="Deploy website" />
        </fieldset>}
      </div>
      {deployable && deployBlocked && <p id="careers-deploy-hint" className="cms-hint">Save for next build before deploying these changes.</p>}
    </div>
  </form>;
}
