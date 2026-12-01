import { notFound } from 'next/navigation';
import Link from '@/components/CmsLink';
import ListingHubForm from '@/components/ListingHubForm';
import DeployButton from '@/components/DeployButton';
import { isDeployConfigured } from '@/lib/deploy';
import { prisma } from '@/lib/prisma';
import { listingHubSchema } from '@/lib/listing-hubs';
import { requireUser } from '@/lib/auth';

export default async function ListingHubsPage({ searchParams }: {
  searchParams: Promise<{ path?: string; saved?: string }>;
}) {
  await requireUser();
  const params = await searchParams;
  if (params.path) {
    const hub = await prisma.listingHub.findUnique({ where: { path: params.path } });
    if (!hub) notFound();
    return <main className="mx-auto max-w-4xl p-6 sm:p-10">
      <Link href="/listing-hubs" className="cms-eyebrow">Listing headers</Link>
      <div className="my-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="cms-title">{hub.name}</h1><DeployButton configured={isDeployConfigured()} />
      </div>
      <a className="mb-6 block break-all text-sm text-wareongo-blue underline" href={`https://wareongo.com${hub.path}`} target="_blank" rel="noreferrer">{hub.path}</a>
      {params.saved && <p role="status" className="mb-6 text-sm text-wareongo-green">Header saved. Published headers appear after the next website build.</p>}
      <ListingHubForm key={`${hub.path}:${hub.updatedAt.toISOString()}`}
        hub={listingHubSchema.parse(hub)} updatedAt={hub.updatedAt.toISOString()} />
    </main>;
  }
  const hubs = await prisma.listingHub.findMany({ orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    select: { path: true, name: true, kind: true, status: true } });
  return <main className="mx-auto max-w-6xl p-6 sm:p-10">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="cms-title">Listing headers</h1><p className="mt-2 text-sm text-wareongo-slate">Titles, headings, alternate names and short copy for warehouse listing pages.</p></div>
      <DeployButton configured={isDeployConfigured()} />
    </div>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr className="border-b border-ui-line"><th className="p-3">Location</th><th className="p-3">Kind</th><th className="p-3">Publication</th></tr></thead>
      <tbody>{hubs.map(hub => <tr key={hub.path} className="border-b border-ui-line">
        <td className="p-3"><Link className="font-medium text-wareongo-blue underline" href={`/listing-hubs?path=${encodeURIComponent(hub.path)}`}>{hub.name}</Link><p className="mt-1 text-xs text-wareongo-slate">{hub.path}</p></td>
        <td className="p-3">{hub.kind.toLowerCase()}</td><td className="p-3">{hub.status === 'PUBLISHED' ? 'Included in builds' : 'Draft'}</td>
      </tr>)}</tbody>
    </table></div>
  </main>;
}
