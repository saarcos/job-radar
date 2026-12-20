import Markdown from 'react-markdown'

/** A posting's description, formatted, or that its source gives none. */
export function Description({ text, className = '' }: { text: string | null; className?: string }) {
  if (!text) return <p className={`text-muted ${className}`}>The source gives no description.</p>
  return (
    <div className={`prose max-w-[70ch] prose-headings:text-lg prose-headings:text-ink ${className}`}>
      {/* HTML in the text is shown as text, and no image is fetched from
          wherever the posting says. Nor is a link one to click: the way to a
          posting is the link of its source. */}
      <Markdown disallowedElements={['img', 'a']} unwrapDisallowed>
        {text}
      </Markdown>
    </div>
  )
}
