import { safeApplicationUrl, type CareerRole } from '@/lib/careers-schema';
import CareersField from './CareersField';

const chips = [
  { key: 'location', label: 'Location / work arrangement', placeholder: 'Bangalore / Hybrid', maxLength: 200, optional: false },
  { key: 'employmentType', label: 'Employment type', placeholder: 'Full-time internship', maxLength: 100, optional: false },
  { key: 'duration', label: 'Duration', placeholder: '3 months', maxLength: 100, optional: true },
  { key: 'compensation', label: 'Stipend / compensation', placeholder: '₹25,000 / month', maxLength: 100, optional: true },
] as const;

export default function CareerRoleEditor({ role, index, count, applicationEmail, errors, onChange, onMove, onRemove }: {
  role: CareerRole; index: number; count: number; applicationEmail: string; errors: Record<string, string>;
  onChange: (patch: Partial<CareerRole>) => void; onMove: (direction: number) => void; onRemove: () => void;
}) {
  const title = role.title.trim() || 'New role';
  const error = (key: string) => errors[`roles.${index}.${key}`];
  const visibleChips = chips.filter(chip => role[chip.key].trim());
  const applicationUrl = safeApplicationUrl(role.applyUrl);

  return <fieldset className="cms-card space-y-6" aria-labelledby={`${role.id}-heading`}>
    <legend className="sr-only">{title}</legend>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 id={`${role.id}-heading`} className="ui-card-title break-words">{index + 1}. {title}</h3>
      <div className="flex flex-wrap gap-2">
        {count > 1 && <>
          <button type="button" className="cms-btn" disabled={index === 0} aria-label={`Move ${title} up`} onClick={() => onMove(-1)}>↑ Up</button>
          <button type="button" className="cms-btn" disabled={index === count - 1} aria-label={`Move ${title} down`} onClick={() => onMove(1)}>↓ Down</button>
        </>}
        <button type="button" className="cms-btn" aria-label={`Remove ${title}`} onClick={onRemove}>Remove role</button>
      </div>
    </div>
    <div>
      <label className="inline-flex min-h-11 items-center gap-3 text-sm font-medium">
        <input type="checkbox" className="h-5 w-5 accent-ui-ink" checked={role.isOpen} onChange={event => onChange({ isOpen: event.target.checked })} />Open for applications
      </label>
      <p className="cms-hint">{role.isOpen ? 'This role will appear on the website after you approve and deploy it.' : 'Closed. Kept in the CMS and hidden from the website.'}</p>
    </div>
    <div className="grid gap-5 sm:grid-cols-2">
      <CareersField id={`${role.id}-title`} label="Role title" value={role.title} maxLength={200} placeholder="Marketing Intern" error={error('title')} onChange={title => onChange({ title })} />
      <CareersField id={`${role.id}-department`} label="Department" value={role.department} maxLength={100} placeholder="Marketing" hint="Used in the website’s department filters." error={error('department')} onChange={department => onChange({ department })} />
      <div className="sm:col-span-2">
        <CareersField id={`${role.id}-summary`} label="Role description" value={role.summary} maxLength={1000} rows={4} hint="A short description below the title. Include any conditions, such as performance-based conversion." error={error('summary')} onChange={summary => onChange({ summary })} />
      </div>
    </div>

    <section aria-labelledby={`${role.id}-chips-heading`} className="space-y-4 border-t border-ui-line pt-6">
      <div>
        <h4 id={`${role.id}-chips-heading`} className="text-base font-semibold">Role Chips</h4>
        <p className="cms-hint">Each field creates one chip, in the order below. Leave duration or compensation blank to hide that chip.</p>
      </div>
      <div className="rounded-lg bg-ui-paper p-3">
        <p className="cms-label">Chip preview</p>
        {visibleChips.length ? <ul aria-label={`Chips for ${title}`} className="flex flex-wrap gap-2">
          {visibleChips.map(({ key }) => <li key={key} className="max-w-full break-words rounded-[var(--ui-tag-radius)] border border-ui-outline px-2 py-1 text-xs font-medium leading-relaxed">{role[key].trim()}</li>)}
        </ul> : <p className="cms-hint">Fill in the fields below to add chips.</p>}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        {chips.map(({ key, ...chip }) => <CareersField key={key} {...chip} id={`${role.id}-${key}`} value={role[key]} error={error(key)} onChange={value => onChange({ [key]: value })} />)}
      </div>
    </section>

    <section aria-labelledby={`${role.id}-application-heading`} className="border-t border-ui-line pt-6">
      <h4 id={`${role.id}-application-heading`} className="mb-4 text-base font-semibold">Application</h4>
      <CareersField id={`${role.id}-applyUrl`} label="Application link" value={role.applyUrl} type="url" maxLength={2000} placeholder="https://docs.google.com/forms/…" hint="Paste your Google Form or another HTTPS application link. It takes priority over the fallback email." error={error('applyUrl')} onChange={applyUrl => onChange({ applyUrl })} />
      {applicationUrl ? <a href={applicationUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4">Test application link <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span></a>
        : !role.applyUrl.trim() && <p className="cms-hint">{applicationEmail.trim() ? `Applications will use the fallback email: ${applicationEmail.trim()}.` : 'Add a link here or a fallback email below before opening this role.'}</p>}
    </section>
  </fieldset>;
}
