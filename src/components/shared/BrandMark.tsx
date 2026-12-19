interface BrandMarkProps {
  size?: number;
}

export function BrandMark({ size = 24 }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7"
        fill="#0F1118"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1"
      />
      <rect x="7" y="10" width="6" height="14" rx="1.5" fill="#6366F1" />
      <rect x="16" y="7" width="9" height="9" rx="1.5" fill="#38BDF8" />
      <rect x="16" y="19" width="9" height="5" rx="1.5" fill="#E4E4E7" />
    </svg>
  );
}
