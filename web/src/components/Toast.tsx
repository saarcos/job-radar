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
      className={`flex items-center gap-3 px-5 py-3 text-white ${alert ? 'bg-danger' : 'bg-scope'}`}
    >
      <p className="min-w-0 flex-1">{children}</p>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="rounded px-2 py-1 font-medium text-blip hover:bg-white/10"
        >
          {action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="rounded px-2 py-1 text-white/75 hover:bg-white/10 hover:text-white"
      >
        ×
      </button>
    </div>
  )
}
