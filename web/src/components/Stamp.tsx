import applied from '../assets/relay/stamp-applied.webp'
import drafted from '../assets/relay/stamp-drafted.png'
import evaluated from '../assets/relay/stamp-evaluated.png'
import ghosted from '../assets/relay/stamp-ghosted.png'
import goodWork from '../assets/relay/stamp-good-work.png'
import humans from '../assets/relay/stamp-humans.png'
import interview from '../assets/relay/stamp-interview.webp'
import offer from '../assets/relay/stamp-offer.webp'
import onRecord from '../assets/relay/stamp-on-record.webp'
import paid1 from '../assets/relay/stamp-paid-1.png'
import paid2 from '../assets/relay/stamp-paid-2.png'
import paid3 from '../assets/relay/stamp-paid-3.png'
import rejected from '../assets/relay/stamp-rejected.png'
import screening from '../assets/relay/stamp-screening.webp'
import seen from '../assets/relay/stamp-seen.png'
import toReview from '../assets/relay/stamp-to-review.webp'
import sentIntoTheVoid from '../assets/relay/stamp-void.png'

const STAMPS = {
  evaluated: { image: evaluated, ratio: '736 / 336', says: 'evaluated by system' },
  humans: { image: humans, ratio: '976 / 264', says: 'humans involved, none' },
  drafted: { image: drafted, ratio: '760 / 240', says: 'drafted by assistant' },
  rejected: { image: rejected, ratio: '896 / 408', says: 'rejected automatically' },
  void: { image: sentIntoTheVoid, ratio: '936 / 240', says: 'sent into the void' },
  seen: { image: seen, ratio: '656 / 496', says: 'seen, no reply' },
  ghosted: { image: ghosted, ratio: '776 / 276', says: 'ghosted' },
  goodWork: { image: goodWork, ratio: '896 / 356', says: 'good work, keep generating' },
  paid1: { image: paid1, ratio: '1', says: 'paid' },
  paid2: { image: paid2, ratio: '1', says: 'paid' },
  paid3: { image: paid3, ratio: '1', says: 'paid' },
  // How an application is going. Rejected and ghosted are above.
  applied: { image: applied, ratio: '334 / 144', says: 'applied' },
  screening: { image: screening, ratio: '414 / 144', says: 'screening' },
  interview: { image: interview, ratio: '420 / 144', says: 'interview' },
  offer: { image: offer, ratio: '278 / 144', says: 'offer' },
  // The applicant's own, set by hand.
  record: { image: onRecord, ratio: '1008 / 304', says: 'on record' },
  review: { image: toReview, ratio: '1008 / 304', says: 'to review' },
}

type Props = {
  name: keyof typeof STAMPS
  /** Its ink, as a background, and where it fell. */
  className: string
  style?: React.CSSProperties
}

/** A rubber stamp. The drawing is only its shape: the ink is the background. */
export function Stamp({ name, className, style }: Props) {
  const { image, ratio, says } = STAMPS[name]
  return (
    <span
      role="img"
      aria-label={`Stamp: ${says}`}
      className={`block mask-center mask-no-repeat mix-blend-multiply ${className}`}
      style={{
        aspectRatio: ratio,
        maskImage: `url("${image}")`,
        maskSize: '100% 100%',
        ...style,
      }}
    />
  )
}
