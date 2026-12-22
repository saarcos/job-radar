import { Header } from '../Header'
import styles from './NightOffice.module.css'
import room from './Room.module.css'

type Props = {
  /** Where in the app it is. */
  page: 'Postings' | 'Applications' | 'Resume'
  /** The columns, as a grid. */
  columns: string
  /** What it changes of the room, such as --down. */
  className?: string
  /** What is on the desk: each column scrolls by itself. */
  children: React.ReactNode
}

/** The office after hours, where the applicant works on their resume alone. */
export const NightOffice = ({ page, columns, className = '', children }: Props) => (
  <div data-theme="relay" data-office className={`flex h-dvh flex-col ${className}`}>
    <Header page={page} />
    <div className={room.room}>
      <div aria-hidden="true" className={room.scene}>
        <div className={`${room.counter} ${styles.dark}`} />
        <div className={`${room.frame} ${room.stage}`}>
          <div className={styles.night} />
        </div>
      </div>
      <div className={`${room.frame} grid h-full grid-rows-[100%] gap-x-6 ${columns}`}>
        {children}
      </div>
    </div>
  </div>
)

/** A column of it that scrolls by itself. */
export const COLUMN =
  'h-full min-w-0 overflow-y-auto overscroll-contain [scrollbar-color:#6b7365_transparent] [scrollbar-width:thin]'
