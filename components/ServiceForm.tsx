'use client';

import { useActionState, useState } from 'react';
import BlockEditor from './BlockEditor';
import FormattedTextarea from './FormattedTextarea';
import ServicePreview from './ServicePreview';
import SingleImagePicker from './SingleImagePicker';
import RelatedPicker, { type BlogOption } from './RelatedPicker';
import DeployButton from './DeployButton';
import WordCountSummary, { WordCount } from './WordCount';
import { articleWordSections } from '@/lib/page-word-counts';
import { countFaqWords, totalWords } from '@/lib/word-count';
import type { ServiceContent } from '@/lib/service-schema';
import type { BlogBlock, BlogFaq } from '@/lib/blog-schema';
import { keyAll, keyed, removeAt, replaceAt, unkey, type Keyed } from '@/lib/keyed';
import type { SaveResult } from '@/lib/action-results';
import AiWriting from './AiWriting';

export default function ServiceForm({ content, expectedUpdatedAt, state, action, deployable, relatedOptions = [] }: {
  content: ServiceContent; expectedUpdatedAt: string; deployable: boolean;
  relatedOptions?: BlogOption[];
  state: { hasDraft: boolean; staged: boolean; published: boolean; deployed?: boolean };
  action: (prev: SaveResult | undefined, form: FormData) => Promise<SaveResult>;
}) {
  const [result, formAction, pending] = useActionState(action, undefined);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [edited, setEdited] = useState(false);
  const [blocksUploading, setBlocksUploading] = useState(false);
  const [thumbnailUploading, setThumbnailUploading] = useState(false);
  const uploading = blocksUploading || thumbnailUploading;
  const [fields, setFields] = useState(content);
  const [keywords, setKeywords] = useState(content.keywords.join(', '));
  const [blocks, setBlocks] = useState<Keyed<BlogBlock>[]>(() => keyAll(content.blocks));
  const [faqs, setFaqs] = useState<Keyed<BlogFaq>[]>(() => keyAll(content.faqs));
  const preview = { ...fields, blocks: unkey(blocks), faqs: unkey(faqs), keywords: keywords.split(',').map(s => s.trim()).filter(Boolean) };
  const wordCounts = articleWordSections(preview, 'Introduction');
  const bind = (key: 'title' | 'seoTitle' | 'description' | 'summary') => ({
    id: key, name: key, value: fields[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFields(f => ({ ...f, [key]: e.target.value })),
  });
  return <form action={formAction} onInput={() => setEdited(true)} onSubmit={event => { if (pending || uploading) event.preventDefault(); }} className="mt-6 pb-48">
    <input type="hidden" name="slug" value={content.slug} />
    <input type="hidden" name="expectedUpdatedAt" value={expectedUpdatedAt} />
    <input type="hidden" name="content" value={JSON.stringify(preview)} />
    <fieldset disabled={pending} aria-busy={pending} className="min-w-0">
    <p className="mb-5 text-sm text-wareongo-slate">Use the same article blocks, images and SEO fields as blogs. Save your draft here, then use Publish Service Pages on the Services screen to publish all 23 pages and the navigation together. Optional fields can stay blank.</p>
    <div className="mb-6 flex gap-2" role="tablist" aria-label="Service page editor">
      {(['edit', 'preview'] as const).map(t => <button key={t} type="button" role="tab" aria-selected={tab === t}
        className={tab === t ? 'cms-btn-primary' : 'cms-btn'} onClick={() => setTab(t)}>{t === 'edit' ? 'Edit' : 'Preview'}</button>)}
    </div>
    <AiWriting target={{ type: 'service', slug: content.slug }} initial={content} values={preview}
      expectedUpdatedAt={expectedUpdatedAt} disabled={pending || uploading}
      lockedReason={state.published || state.deployed ? 'This page has approved or previously deployed content. Use the editor to change its copy.' : undefined}
      onReveal={() => setTab('edit')} onChange={next => {
        setFields(next as ServiceContent); setKeywords((next.keywords as string[]).join(', '));
        if (JSON.stringify(next.blocks) !== JSON.stringify(preview.blocks)) setBlocks(keyAll(next.blocks as BlogBlock[]));
        if (JSON.stringify(next.faqs) !== JSON.stringify(preview.faqs)) setFaqs(keyAll(next.faqs as BlogFaq[]));
        setEdited(true);
      }} />
    <WordCountSummary sections={wordCounts} />
    <div className={tab === 'edit' ? 'space-y-6' : 'hidden'}>
      <div><label htmlFor="title" className="cms-label">Page heading</label><input {...bind('title')} maxLength={300} className="cms-input" /></div>
      <div><label htmlFor="summary" className="cms-label">Introduction</label><FormattedTextarea {...bind('summary')} rows={4} maxLength={20000} className="cms-input" /></div>
      <div><label htmlFor="seoTitle" className="cms-label">SEO title</label><input {...bind('seoTitle')} maxLength={300} className="cms-input" /></div>
      <div><label htmlFor="description" className="cms-label">Meta description</label><textarea {...bind('description')} maxLength={1000} rows={3} className="cms-input" /></div>
      <div><label htmlFor="keywords" className="cms-label">Keywords (optional, comma separated)</label><input id="keywords" value={keywords} onChange={e => setKeywords(e.target.value)} className="cms-input" /><p className="cms-hint">Describes this page in its WebPage structured data. These phrases are not visible in the page body.</p></div>
      <section aria-label="Article settings" className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div><label htmlFor="author" className="cms-label">Author (optional)</label><input id="author" value={fields.author ?? ''} onChange={e => setFields(f => ({ ...f, author: e.target.value || null }))} className="cms-input" /></div>
        <div><label htmlFor="sortOrder" className="cms-label">Sort order</label><input id="sortOrder" type="number" min={0} value={fields.sortOrder} onChange={e => setFields(f => ({ ...f, sortOrder: Number(e.target.value) }))} className="cms-input" /><p className="cms-hint">Orders cards within each group on the services index. Navigation keeps its fixed order.</p></div>
        <div><label htmlFor="datePublished" className="cms-label">First published</label><input id="datePublished" type="date" value={fields.datePublished ?? ''} onChange={e => setFields(f => ({ ...f, datePublished: e.target.value || null }))} className="cms-input" /></div>
        <div><label htmlFor="dateModified" className="cms-label">Last updated</label><input id="dateModified" type="date" value={fields.dateModified ?? ''} onChange={e => setFields(f => ({ ...f, dateModified: e.target.value || null }))} className="cms-input" /></div>
      </section>
      <section aria-labelledby="service-thumbnail-heading">
        <h2 id="service-thumbnail-heading" className="cms-label mb-3">Thumbnail (optional)</h2>
        <SingleImagePicker value={fields.thumbnail} ratio="4:3" onChange={thumbnail => { setFields(f => ({ ...f, thumbnail })); setEdited(true); }} onUploadStateChange={setThumbnailUploading} />
      </section>
      <section aria-labelledby="service-content-heading" data-writing-path="blocks">
        <h2 id="service-content-heading" className="ui-panel-title text-ui-ink mb-4">Page content</h2>
        <BlockEditor blocks={blocks} onUploadStateChange={setBlocksUploading} onChange={next => { setBlocks(next); setEdited(true); }} />
      </section>
      <section aria-labelledby="service-related-heading">
        <h2 id="service-related-heading" className="cms-label mb-3">Related blogs (optional)</h2>
        <RelatedPicker value={fields.related} options={relatedOptions} onChange={related => { setFields(f => ({ ...f, related })); setEdited(true); }} />
      </section>
      <section aria-labelledby="service-faq-heading" data-writing-path="faqs">
        <h2 id="service-faq-heading" className="ui-panel-title text-ui-ink mb-4">Frequently asked questions (optional)</h2>
        <div className="space-y-3">
          {faqs.map(({ key, value: faq }, i) => <div key={key} className="cms-card space-y-3" data-writing-path={`faqs.${i}`}>
            <WordCount count={countFaqWords([faq])} />
            <label className="cms-label">Question {i + 1}<input data-writing-path={`faqs.${i}.q`} value={faq.q} onChange={e => setFaqs(replaceAt(faqs, i, { ...faq, q: e.target.value }))} className="cms-input mt-2" /></label>
            <div><label htmlFor={`service-answer-${key}`} className="cms-label">Answer {i + 1}</label><FormattedTextarea data-writing-path={`faqs.${i}.a`} id={`service-answer-${key}`} value={faq.a} onChange={e => setFaqs(replaceAt(faqs, i, { ...faq, a: e.target.value }))} rows={3} className="cms-input" /></div>
            <button type="button" className="cms-btn-danger" onClick={() => { setFaqs(removeAt(faqs, i)); setEdited(true); }}>Remove question</button>
          </div>)}
        </div>
        <button type="button" className="cms-btn mt-3" onClick={() => { setFaqs([...faqs, keyed({ q: '', a: '' })]); setEdited(true); }}>+ Question</button>
      </section>
    </div>
    {tab === 'preview' && <ServicePreview content={preview} />}
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-ui-line bg-wareongo-ivory p-4 lg:left-64">
      <div className="mx-auto max-w-4xl space-y-2">
        {result?.ok === false && <p role="alert" className="text-sm text-red-700">{result.error}</p>}
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs text-wareongo-slate">{edited ? 'Unsaved changes' : state.hasDraft ? 'Draft saved privately' : 'No unsaved changes'}{state.staged ? ' · Changes ready for next build' : ''}</p>
          <WordCount count={totalWords(wordCounts)} label="Total" variant="total" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" name="intent" value="draft" disabled={pending || uploading} className="cms-btn">{uploading ? 'Uploading image…' : pending ? 'Saving…' : 'Save draft'}</button>
          <button type="submit" name="intent" value="publish" disabled={pending || uploading} className="cms-btn-primary">Save for next build</button>
          {state.published && <button type="submit" name="intent" value="unpublish" disabled={pending || uploading} className="cms-btn-danger">Remove from website</button>}
          {!edited && state.staged && <DeployButton configured={deployable} label="Deploy website" />}
        </div>
      </div>
    </div>
    </fieldset>
  </form>;
}
