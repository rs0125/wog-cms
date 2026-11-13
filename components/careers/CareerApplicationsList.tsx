import Link from '@/components/CmsLink';

type Application = { id: string; name: string; email: string; phoneNumber: string | null; note: string | null; createdAt: Date };
const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default function CareerApplicationsList({ applications, page, hasNext }: { applications: Application[]; page: number; hasNext: boolean }) {
  return <main className="mx-auto max-w-5xl p-6 sm:p-10">
    <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="cms-title">Career Applications</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed">General introductions from the careers page, newest first. Role-specific applications stay in their linked application forms.</p>
      </div>
      <Link href="/careers" className="cms-btn">Edit careers page</Link>
    </header>
    {applications.length ? <ul className="space-y-4" aria-label="Career applications">
      {applications.map(application => <li key={application.id} className="cms-card space-y-4 break-words p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="ui-card-title">{application.name}</h2>
          <time className="text-xs" dateTime={application.createdAt.toISOString()}>{date.format(application.createdAt)} IST</time>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="cms-label">Email</dt><dd><a className="inline-flex min-h-11 max-w-full items-center break-all underline underline-offset-4" href={`mailto:${encodeURIComponent(application.email).replace('%40', '@')}`}>{application.email}</a></dd></div>
          {application.phoneNumber && <div><dt className="cms-label">Phone</dt><dd><a className="inline-flex min-h-11 items-center underline underline-offset-4" href={`tel:${application.phoneNumber.replace(/[^\d+]/g, '')}`}>{application.phoneNumber}</a></dd></div>}
        </dl>
        {application.note && <div className="border-t border-ui-line pt-4"><h3 className="cms-label">Their introduction</h3><p className="whitespace-pre-wrap text-sm leading-relaxed">{application.note}</p></div>}
      </li>)}
    </ul> : <div className="cms-card py-10 text-center">
      <h2 className="ui-card-title">{page === 1 ? 'No Applications Yet' : 'No More Applications'}</h2>
      <p className="mt-3 text-sm">{page === 1 ? 'Introductions submitted through the careers widget will appear here.' : 'Go back to the previous page to review earlier submissions.'}</p>
    </div>}
    {(page > 1 || hasNext) && <nav className="mt-6 flex flex-wrap items-center justify-between gap-3" aria-label="Applications pages">
      {page > 1 && <Link className="cms-btn" href={`/careers/applications?page=${page - 1}`}>Previous</Link>}
      <p className="text-sm">Page {page}</p>
      {hasNext && <Link className="cms-btn" href={`/careers/applications?page=${page + 1}`}>Next</Link>}
    </nav>}
  </main>;
}
