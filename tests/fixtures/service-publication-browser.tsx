import { createRoot } from 'react-dom/client';
import type { ComponentProps } from 'react';
import ServicePublicationToggle from '../../components/ServicePublicationToggle';
import ServiceForm from '../../components/ServiceForm';
import { serviceDraftSchema } from '../../lib/service-schema';
import type { ServicePublicationResult } from '../../lib/service-publication';
import type { SaveResult } from '../../lib/action-results';

type Props = ComponentProps<typeof ServicePublicationToggle>;
declare global {
  interface Window {
    serviceTest: {
      calls: { enabled: boolean; expectedVersion: string }[];
      deploys: number; refreshes: number; delay: number; props: Props;
      saves: { intent: string; content: unknown }[];
      refresh: () => void;
      publish: (input: { enabled: boolean; expectedVersion: string }) => Promise<ServicePublicationResult>;
      deploy: () => Promise<string>;
    };
  }
}

const params = new URLSearchParams(location.search);
const scenario = params.get('scenario');
const props: Props = {
  publishedCount: scenario === 'published' ? 23 : scenario?.startsWith('partial') ? 2 : 0,
  navigationReady: scenario === 'published',
  ready: scenario === 'incomplete' ? 22 : ['partial', 'removal'].includes(scenario ?? '') ? 0 : 23,
  total: 23, expectedVersion: 'a'.repeat(64), configured: scenario !== 'unconfigured',
  hasDraftChanges: scenario === 'published', pendingDeployment: scenario === 'removal',
  ...JSON.parse(sessionStorage.getItem('service-publication') ?? '{}'),
};
const pause = () => new Promise(resolve => setTimeout(resolve, window.serviceTest.delay));
const persist = () => sessionStorage.setItem('service-publication', JSON.stringify(window.serviceTest.props));
window.serviceTest = {
  calls: [], deploys: 0, refreshes: 0, delay: 300, props, saves: [],
  refresh() { this.refreshes++; render(); },
  async publish(input) {
    this.calls.push(input);
    await pause();
    if (params.has('stale')) return { ok: false, error: 'Service pages changed after you opened this screen. Reload to review the latest content.' };
    this.props = { ...this.props, publishedCount: input.enabled ? 23 : 0, navigationReady: input.enabled,
      hasDraftChanges: !input.enabled, pendingDeployment: params.has('build-fails') || params.has('response-lost') };
    persist();
    if (params.has('response-lost')) throw new Error('Simulated lost response after commit');
    return { ok: true, published: input.enabled, buildStarted: !params.has('build-fails'),
      message: params.has('build-fails') ? 'Deployment could not be confirmed. The live website changes only after a successful build.'
        : 'Deployment started. The pages and Services navigation update together when the build finishes.' };
  },
  async deploy() {
    this.deploys++; await pause();
    if (params.has('retry-fails')) throw new Error('Simulated deploy response loss');
    this.props = { ...this.props, pendingDeployment: false }; persist();
    return 'ok:Build started. The site updates when the build finishes.';
  },
};

const content = serviceDraftSchema.parse({ slug: 'warehouse-search', title: 'Warehouse & Industrial Leasing',
  seoTitle: 'Warehouse Leasing | WareOnGo', description: 'Find a warehouse for your operations.',
  summary: 'Get help finding and leasing industrial space.', blocks: [{ kind: 'p', text: 'Our team helps you compare warehouse locations.' }] });
const save = async (_previous: SaveResult | undefined, form: FormData): Promise<SaveResult> => {
  window.serviceTest.saves.push({ intent: String(form.get('intent')), content: JSON.parse(String(form.get('content'))) });
  await pause();
  return { ok: false, error: 'Simulated save failure. Your edits are still here.' };
};
const root = createRoot(document.getElementById('root')!);
function render() {
  root.render(<main className="mx-auto max-w-4xl p-6 sm:p-10">
    <h1 className="cms-title mb-6">Services</h1>
    {params.has('editor') ? <ServiceForm content={content} expectedUpdatedAt="new"
      state={{ published: false, staged: false, hasDraft: true }} action={save} deployable={false}
      relatedOptions={[{ slug: 'warehouse-guide', title: 'Warehouse guide' }]} />
      : <ServicePublicationToggle {...window.serviceTest.props} />}
  </main>);
}
render();
