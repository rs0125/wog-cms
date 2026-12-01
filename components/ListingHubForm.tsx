'use client';

import { useActionState } from 'react';
import { updateListingHub } from '@/app/(authed)/listing-hubs/actions';
import type { ListingHubCopy } from '@/lib/listing-hubs';

export default function ListingHubForm({ hub, updatedAt }: { hub: ListingHubCopy; updatedAt: string }) {
  const [error, action, pending] = useActionState(updateListingHub, undefined);
  const fields = [
    ['name', 'Location name'], ['seoTitle', 'SEO title'], ['h1', 'Page heading'],
    ['metaDescription', 'Meta description'], ['contentLine', 'Content line'],
    ['faqQuestion', 'Alias FAQ question'], ['faqAnswer', 'Alias FAQ answer'],
  ] as const;
  return <form action={action} className="space-y-5">
    <input type="hidden" name="path" value={hub.path} />
    <input type="hidden" name="kind" value={hub.kind} />
    <input type="hidden" name="expectedUpdatedAt" value={updatedAt} />
    {fields.map(([field, label]) => <label key={field} className="block text-sm font-medium text-wareongo-blue">
      {label}
      <textarea name={field} defaultValue={hub[field]} rows={field === 'metaDescription' || field === 'faqAnswer' ? 3 : 2}
        required={['name', 'seoTitle', 'h1', 'metaDescription'].includes(field)} maxLength={field === 'seoTitle' ? 60 : undefined}
        className="mt-2 block w-full rounded-lg border border-ui-line bg-white p-3 text-base font-normal" />
      {field === 'metaDescription' && <span className="mt-1 block font-normal text-wareongo-slate">Use {'{listings}'} for the page’s current listing count.</span>}
    </label>)}
    <label className="block text-sm font-medium text-wareongo-blue">Alternate names, one per line
      <textarea name="alternateNames" defaultValue={hub.alternateNames.join('\n')} rows={5}
        className="mt-2 block w-full rounded-lg border border-ui-line bg-white p-3 text-base font-normal" />
    </label>
    <label className="block text-sm font-medium text-wareongo-blue">Publication
      <select name="status" defaultValue={hub.status} className="ml-3 rounded-lg border border-ui-line bg-white p-3 text-base">
        <option value="DRAFT">Draft</option><option value="PUBLISHED">Include in next website build</option>
      </select>
    </label>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <button disabled={pending} className="cms-btn-primary">{pending ? 'Saving…' : 'Save header'}</button>
  </form>;
}
