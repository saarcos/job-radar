/** What the welcome puts on a desk of the office: pale paper, dark ink. */
export const SHEET =
  'paper relative bg-sheet px-6 pt-[22px] pb-6 shadow-[0_3px_0_#9c9d87] [&_code]:[font-family:inherit] [&_code]:font-bold'

/** A key of the office's machines. Its size goes with it, where it is used. */
export const KEY =
  'inline-flex items-center justify-center text-center font-bold bg-[#7f8878] text-[#0f110c] shadow-[inset_0_3px_0_#98a190,inset_0_-4px_0_#454c40] enabled:hover:bg-[#8d9685] enabled:active:shadow-[inset_0_4px_0_#454c40,inset_0_-3px_0_#98a190] disabled:border-2 disabled:border-dashed disabled:border-[#6d7060] disabled:bg-transparent disabled:text-[#3f4237] disabled:shadow-none'

/** The other button, drawn in ink on the sheet: Back. */
export const OUTLINED =
  'inline-flex items-center justify-center text-center font-bold border-2 border-sheet-ink text-sheet-ink enabled:hover:bg-[#b4b59c] disabled:border-dashed disabled:border-[#6d7060] disabled:text-[#3f4237]'

/** A box that asks to be read before going on: what is sent, what is missing. */
export const NOTICE =
  'mt-[18px] border-2 border-sheet-ink bg-[#e6e6d5] px-3.5 pt-[11px] pb-3 text-[15px] leading-normal'

/** Something that could not be done, on the sheet: plain, in a dark red. */
export const PROBLEM = "mt-3.5 text-[15px] font-bold text-[#6f2a3d] before:content-['!_']"
