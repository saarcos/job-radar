type Props = {
  children: React.ReactNode
  /** Something went wrong, instead of something done. */
  alert?: boolean
  action?: { label: string; onClick: () => void }
  onClose: () => void
}

/** A message about the last action. It stays until it is closed or replaced. */
export function Toast({ children, alert = false, action, onClose }: Props) {
  return (
    <div
      role={alert ? 'alert' : 'status'}
      className={`flex shrink-0 items-center gap-3 border-t-2 border-line px-5 py-2 text-white ${alert ? 'bg-rejected' : 'bg-scope'}`}
    >
      <p className="min-w-0 flex-1">{children}</p>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="metal min-h-8.5 px-4 pb-px"
        >
          {action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="px-2 py-1 hover:bg-white/10"
      >
        ×
      </button>
    </div>
  )
}
