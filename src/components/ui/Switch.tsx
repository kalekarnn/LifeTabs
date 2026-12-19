interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel: string;
  accent?: 'indigo' | 'amber';
}

export function Switch({
  checked,
  onCheckedChange,
  ariaLabel,
  accent = 'indigo',
}: SwitchProps) {
  const activeBg = accent === 'amber' ? 'bg-amber-500' : 'bg-indigo-600';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onCheckedChange(!checked)}
      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
        checked ? activeBg : 'bg-zinc-700'
      }`}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}
