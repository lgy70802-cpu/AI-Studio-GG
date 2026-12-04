import { useState } from 'react';

export function EditorColorInput({ value, onChange, className, 'aria-label': label = '颜色' }: {
  value: string; onChange: (color: string) => void; className?: string; 'aria-label'?: string;
}) {
  const [draft, setDraft] = useState<string>();
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : /^#[0-9a-f]{3}$/i.test(value)
    ? '#' + [...value.slice(1)].map(digit => digit.repeat(2)).join('') : '#000000';
  function commit() {
    const raw = draft?.trim().replace(/^#/, '');
    setDraft(undefined);
    if (raw && /^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) {
      const next = raw.length === 3 ? [...raw].map(digit => digit.repeat(2)).join('') : raw;
      if ('#' + next.toLowerCase() !== hex.toLowerCase()) onChange('#' + next);
    }
  }
  return <span className="inline-flex shrink-0 items-center gap-1.5">
    <input type="color" aria-label={label} value={hex} className={className}
      onChange={event => { setDraft(undefined); onChange(event.target.value); }} />
    <input type="text" aria-label={label + ' HEX'} spellCheck={false} maxLength={7}
      className="w-[4.5rem] rounded-md border border-[#E6E4F2] bg-white px-1.5 py-1 text-[11px] font-mono"
      value={draft ?? value} onChange={event => setDraft(event.target.value)} onBlur={commit}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
        else if (event.key === 'Escape') { event.preventDefault(); setDraft(undefined); } }} />
  </span>;
}
