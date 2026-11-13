import { createRoot } from 'react-dom/client';
import CareersForm from '../../components/CareersForm';
import { WebsitePreviewProvider } from '../../components/WebsitePreview';
import { careersContentSchema, type CareersSaveResult } from '../../lib/careers-schema';
import initial from '../../content/careers.json';
import CareerApplicationsList from '../../components/careers/CareerApplicationsList';

declare global {
  interface Window {
    careersTest: { websiteOrigin: string; saves: { intent: string; content: typeof initial }[]; delay: number };
  }
}
const state = { hasDraft: new URLSearchParams(location.search).has('draft'), staged: false };
const params = new URLSearchParams(location.search);
const applications = [{ id: 'fixture', name: 'Asha Sample', email: 'a'.repeat(64) + '@example.test', phoneNumber: '+91 98765 43210',
  note: 'Interested in marketing.\n<script>window.injected=true</script>\n' + 'LongText'.repeat(50), createdAt: new Date('2026-11-13T04:30:00Z') }];
const action = async (_previous: CareersSaveResult | undefined, form: FormData): Promise<CareersSaveResult> => {
  window.careersTest.saves.push({ intent: String(form.get('intent')), content: JSON.parse(String(form.get('content'))) });
  await new Promise(resolve => setTimeout(resolve, window.careersTest.delay));
  return { ok: false, error: 'Simulated save failure. Your edits are still here.' };
};

createRoot(document.getElementById('root')!).render(
  <WebsitePreviewProvider value={window.careersTest.websiteOrigin}>
    <div className="lg:ml-64">
      {params.has('applications') ? <CareerApplicationsList applications={params.has('empty') ? [] : applications} page={Number(params.get('page')) || 1} hasNext={!params.has('empty')} /> : <main className="mx-auto max-w-5xl p-6 sm:p-10">
        <h1 className="cms-title">Careers</h1>
        <CareersForm content={careersContentSchema.parse(initial)} expectedUpdatedAt="new" state={state} action={action} deployable />
      </main>}
    </div>
  </WebsitePreviewProvider>,
);
