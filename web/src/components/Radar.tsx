/** The logo. Its beam turns while a sync is running. */
export function Radar({ sweeping }: { sweeping: boolean }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className="size-7">
      <circle cx="16" cy="16" r="15" className="fill-scope-light" />
      <circle cx="16" cy="16" r="8" className="fill-none stroke-white/20" />
      <path
        d="M16 16 L16 1 A15 15 0 0 1 29 8.5 Z"
        className={`origin-center fill-sweep ${sweeping ? 'motion-safe:animate-[spin_2s_linear_infinite]' : ''}`}
      />
      <circle cx="22" cy="20" r="2.5" className="fill-blip" />
    </svg>
  )
}
