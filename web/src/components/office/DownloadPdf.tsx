import { KEY } from './paper'

const SIZE = 'min-h-10 shrink-0 px-[18px] pb-0.5'

type Props = {
  /** Its address; null if it cannot be printed yet. */
  href: string | null
  /** The id of what says why. */
  about?: string
}

/** The way to print a resume. A link cannot be disabled: without an address, it is drawn off. */
export const DownloadPdf = ({ href, about }: Props) =>
  href ? (
    <a href={href} download className={`${KEY} ${SIZE} hover:bg-[#8d9685]`}>
      Download PDF
    </a>
  ) : (
    <span
      role="link"
      aria-disabled="true"
      aria-describedby={about}
      className={`inline-flex items-center border-2 border-dashed border-[#6d7060] font-bold text-[#3f4237] ${SIZE}`}
    >
      Download PDF
    </span>
  )
