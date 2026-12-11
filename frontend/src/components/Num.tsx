export default function Num({ label, value, min, max, step = 0.01, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const shown = String(+value.toFixed(2));
  return <label className="block text-sm">{label}
    <input key={shown} className="field mt-1" type="number" defaultValue={shown} min={min} max={max} step={step}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={(e) => {
        const v = e.target.valueAsNumber;
        if (v >= min && v <= max) { if (e.target.value !== shown) onChange(v); } else e.target.value = shown;
      }} /></label>;
}
