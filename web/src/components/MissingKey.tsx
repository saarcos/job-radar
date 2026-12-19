import type { Model } from '../api/client'

/** How to let the app use the model. Only whoever runs it can: the key is in a file. */
export const MissingKey = ({ model }: { model: Model }) => (
  <>
    Put the key of {model.name} in <code>.env</code>, as <code>{model.key}</code>, and run{' '}
    <code className="whitespace-nowrap">docker compose up -d</code> again.
  </>
)
