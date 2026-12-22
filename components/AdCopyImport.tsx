'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MAX_MICROMARKET_AD_BYTES } from '@/lib/micromarket-ad-content.mjs';
import type { MicromarketAdContent } from '@/lib/micromarket-ad-schema';
import { adCopyChangeKey, adCopyChanges, applyAdCopyChanges, parseAdCopyImport, undoAdCopyChanges, type AdCopyChange } from '@/lib/micromarket-ad-import';

const readable = (value: unknown) => typeof value === 'string' ? value || '(empty)' : JSON.stringify(value, null, 2) ?? '(empty)';

export default function AdCopyImport({ content, disabled, onChange }: {
  content: MicromarketAdContent; disabled: boolean; onChange: (content: MicromarketAdContent) => void;
}) {
  const id = useId();
  const file = useRef<HTMLInputElement>(null);
  const readVersion = useRef(0);
  useEffect(() => () => { readVersion.current++; }, []);
  const [raw, setRaw] = useState('');
  const [paste, setPaste] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [undo, setUndo] = useState<AdCopyChange[]>([]);
  const parsed = useMemo(() => {
    if (!raw.trim()) return {};
    try { return { page: parseAdCopyImport(raw, content) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Check the page JSON.' }; }
  }, [raw, content]);
  const changes = parsed.page ? adCopyChanges(content, parsed.page) : [];
  const chosen = changes.filter(change => selected.includes(adCopyChangeKey(change)));
  const reset = () => { readVersion.current++; setRaw(''); setSelected([]); setError(''); setNotice(''); setReading(false); };
  async function readFile(input: File | undefined) {
    if (!input) return;
    reset();
    if (input.size > MAX_MICROMARKET_AD_BYTES) { setError('Choose one page under 64 KB.'); return; }
    const version = readVersion.current;
    setReading(true);
    try {
      const text = await input.text();
      if (version === readVersion.current) {
        if (!text.trim()) setError('This file is empty. Choose a completed page JSON file.');
        else setRaw(text);
      }
    }
    catch { if (version === readVersion.current) setError('Could not read that file. Select it again or paste its JSON.'); }
    finally { if (version === readVersion.current) setReading(false); }
  }
  function apply() {
    if (disabled || reading || !parsed.page || !chosen.length) return;
    try {
      const result = applyAdCopyChanges(content, parsed.page, selected);
      onChange(result.content);
      // One undo restores the latest import and preserves subsequent manual edits.
      setUndo(result.changes); reset(); setPaste(false);
      setNotice(`${result.changes.length} fields applied to the editor. Review and save when ready.`);
    } catch (error) { setError(error instanceof Error ? error.message : 'Check the page JSON.'); }
  }
  return <section className="cms-card mb-5 min-w-0 space-y-4" aria-label="Import ad page JSON">
    <h2 className="cms-title text-lg">Upload page JSON</h2>
    <p className="cms-hint">Upload a completed template or current-copy download from this page. Review and select the fields to replace. Applying changes does not save or publish them.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="cms-btn" disabled={disabled || reading} onClick={() => file.current?.click()}>Upload JSON</button>
      <button type="button" className="cms-btn" disabled={disabled || reading} aria-expanded={paste} aria-controls={id + '-paste'} onClick={() => setPaste(value => !value)}>Paste JSON</button>
      <input ref={file} type="file" className="hidden" accept=".json,application/json" aria-label="Choose ad page JSON" disabled={disabled || reading} onChange={event => { void readFile(event.target.files?.[0]); event.target.value = ''; }} />
    </div>
    {paste && <div id={id + '-paste'}><label htmlFor={id + '-json'} className="cms-label">Page JSON</label>
      <textarea id={id + '-json'} className="cms-input font-mono" rows={8} spellCheck={false} value={raw} disabled={disabled || reading} onChange={event => { setRaw(event.target.value); setSelected([]); setError(''); setNotice(''); }} />
    </div>}
    {reading && <p role="status">Reading JSON…</p>}
    {(error || parsed.error) && <p role="alert" className="break-words text-sm text-red-700">{error || parsed.error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {parsed.page && <>
      <p role="status" className="text-sm">{changes.length ? `${changes.length} fields differ. Unchecked fields keep their current copy.` : 'No changes in this file.'}</p>
      {!!changes.length && <details className="min-w-0 rounded-lg border border-ui-outline p-3" open>
        <summary className="cursor-pointer py-3 text-sm font-semibold">Review changes ({changes.length})</summary>
        <div className="space-y-5">{changes.map(change => {
          const key = adCopyChangeKey(change);
          return <section key={change.path}>
            <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" disabled={disabled || reading} checked={selected.includes(key)} onChange={event => setSelected(current => event.target.checked ? [...current, key] : current.filter(value => value !== key))} />Replace {change.label}</label>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              {([['Before · current editor', change.before], ['After · imported copy', change.after]] as const).map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border border-ui-line p-3"><p className="mb-2 text-xs font-semibold">{label}</p><pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words font-sans text-sm">{readable(value)}</pre></div>)}
            </div>
          </section>;
        })}</div>
      </details>}
      <button type="button" className="cms-btn-primary" disabled={disabled || reading || !chosen.length} onClick={apply}>Apply selected changes</button>
    </>}
    {(raw || reading || error) && <button type="button" className="cms-btn" disabled={disabled} onClick={reset}>Cancel import</button>}
    {!!undo.length && <button type="button" className="cms-btn" disabled={disabled || reading} onClick={() => { onChange(undoAdCopyChanges(content, undo)); setUndo([]); reset(); setNotice('Last import undone. Later manual edits were kept.'); }}>Undo last import</button>}
  </section>;
}
