type Props = {
  id: string; label: string; value: string; onChange: (value: string) => void;
  maxLength: number; hint?: string; placeholder?: string; error?: string;
  optional?: boolean; rows?: number; type?: 'text' | 'url' | 'email';
};

export default function CareersField({ id, label, value, onChange, maxLength, hint, placeholder, error, optional, rows, type = 'text' }: Props) {
  const input = {
    id, value, maxLength, placeholder, className: 'cms-input min-w-0 flex-1 scroll-mt-24',
    'aria-invalid': error ? true as const : undefined,
    'aria-describedby': [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value),
  };
  return <div className="min-w-0">
    <label htmlFor={id} className="cms-label">{label}{optional && <span className="font-normal"> (optional)</span>}</label>
    <div className="flex items-start gap-2">
      {rows ? <textarea {...input} rows={rows} /> : <input {...input} type={type} />}
      {optional && value && type === 'text' && <button type="button" className="cms-btn shrink-0" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => { onChange(''); document.getElementById(id)?.focus(); }}>Clear</button>}
    </div>
    {hint && <p id={`${id}-hint`} className="cms-hint">{hint}</p>}
    {error && <p id={`${id}-error`} className="mt-2 text-sm text-wareongo-sienna">{error}</p>}
  </div>;
}
