'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setServicePublication } from '@/app/(authed)/services/publication-actions';
import { triggerSiteBuild } from '@/app/(authed)/deploy-actions';
import type { ServicePublicationResult } from '@/lib/service-publication';

export default function ServicePublicationToggle({ publishedCount, navigationReady, ready, total, expectedVersion, configured, hasDraftChanges, pendingDeployment }: {
  publishedCount: number; navigationReady: boolean; ready: number; total: number; expectedVersion: string;
  configured: boolean; hasDraftChanges: boolean; pendingDeployment: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ServicePublicationResult>();
  const [deploymentResult, setDeploymentResult] = useState<string>();
  const router = useRouter();
  const enabled = navigationReady;
  const partiallyApproved = publishedCount > 0 && !enabled;
  const canPublish = ready === total;
  const needsDeployment = pendingDeployment || (result?.ok && !result.buildStarted);
  const publish = (next: boolean) => startTransition(async () => {
    setDeploymentResult(undefined);
    try {
      const result = await setServicePublication({ enabled: next, expectedVersion });
      setResult(result);
    } catch {
      setResult({ ok: false, error: 'The request could not be confirmed. Reload this screen and check the deployment status before retrying.' });
    } finally {
      router.refresh();
    }
  });
  const deploy = () => startTransition(async () => {
    setResult(undefined);
    try {
      setDeploymentResult(await triggerSiteBuild());
    } catch {
      setDeploymentResult('Deployment could not be confirmed. Check the deployment dashboard before retrying.');
    } finally {
      router.refresh();
    }
  });
  return <section aria-label="Service page publication" className="cms-card mb-8" aria-busy={pending}>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 id="service-publication-label" className="ui-card-title">Publish Service Pages</h2>
        <p className="mt-2 text-sm">{ready} of {total} saved pages ready. Optional fields can be left blank.</p>
      </div>
      <button type="button" role="switch" aria-checked={enabled} aria-labelledby="service-publication-label"
        aria-describedby="service-publication-help" disabled={pending || !configured || (!enabled && !canPublish)}
        onClick={() => publish(!enabled)} className="inline-flex min-h-11 min-w-16 items-center justify-center rounded-lg border border-ui-outline px-3 disabled:cursor-not-allowed disabled:opacity-50">
        <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-1 ${enabled ? 'justify-end bg-ui-ink' : 'justify-start bg-ui-outline'}`}>
          <span className="h-5 w-5 rounded-full bg-ui-surface" />
        </span>
      </button>
    </div>
    <p id="service-publication-help" className="mt-3 text-sm">
      {pending ? 'Updating publication and starting deployment…' : enabled
        ? 'Publication is on. Turning it off removes all service pages and the navigation after the next deployment, while keeping your drafts.'
        : partiallyApproved ? `${publishedCount} of ${total} pages are approved, but the collection is incomplete. The Services navigation stays hidden in the next build. Complete every draft to publish together, or remove the approved pages below.`
        : canPublish ? 'Turn on to publish all service pages and start deployment. The pages and navigation go live together when the build finishes.'
          : 'Save the required content in every page below to enable publication. The Services navigation stays hidden until all pages are published.'}
    </p>
    <p className="cms-hint mt-2">Deployment also includes other website changes already approved in the CMS.</p>
    {!configured && <p role="status" className="mt-3 text-sm text-red-700">Configure the website deploy hook to enable this control.</p>}
    {enabled && hasDraftChanges && <button type="button" disabled={pending || !configured || !canPublish}
      onClick={() => publish(true)} className="cms-btn-primary mt-4">Publish saved changes</button>}
    {partiallyApproved && <button type="button" disabled={pending || !configured}
      onClick={() => publish(false)} className="cms-btn-danger mt-4">Remove all service pages</button>}
    {result && <div className="mt-4" role={result.ok ? 'status' : 'alert'}>
      <p className="text-sm">{result.ok ? result.message : result.error}</p>
      {!result.ok && result.issues && <ul className="mt-2 list-disc pl-5 text-sm">
        {result.issues.map(issue => <li key={issue.slug}>{issue.label}: {issue.message}</li>)}
      </ul>}
    </div>}
    <details className="mt-4" open={Boolean(needsDeployment)}>
      <summary className="cursor-pointer text-sm">Deployment help and retries</summary>
      <p className="cms-hint my-3">A requested build can still fail. Check the deployment dashboard before retrying. This deploys approved content and removals while keeping private drafts unpublished.</p>
      <button type="button" onClick={deploy} disabled={pending || !configured} className="cms-btn-primary">Deploy approved changes</button>
    </details>
    {deploymentResult && <p className="mt-4 text-sm" role={deploymentResult.startsWith('ok:') ? 'status' : 'alert'}>{deploymentResult.replace(/^ok:/, '')}</p>}
  </section>;
}
