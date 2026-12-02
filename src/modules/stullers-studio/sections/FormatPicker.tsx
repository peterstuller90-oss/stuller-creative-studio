import { FORMATS } from '../lib/util'

export function FormatPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <div className="ss-formats">
      {FORMATS.map((f) => (
        <button key={f.id} className={value === f.id ? 'on' : ''} onClick={() => onChange(f.id)}>
          <span className="ss-ratio" style={{ aspectRatio: `${f.w} / ${f.h}` }} />
          <span>{f.name}<small>{f.w}×{f.h}</small></span>
        </button>
      ))}
    </div>
  )
}
