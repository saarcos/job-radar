import { Stamp } from './Stamp'

/** The answer to every application, written beforehand. */
export const Rejection = () => (
  <section
    aria-label="Pre-approved rejection"
    className="paper bg-[#9f9a7c] px-3.5 pt-2.5 pb-3"
  >
    <h2 className="border-b-2 border-ink pb-2 text-[27px]">Pre-approved rejection</h2>
    <p className="mt-2">
      Dear <Blank>FIRST_NAME</Blank>, thank you for your interest in <Blank>COMPANY</Blank>. We
      were impressed by your experience in <Blank>SKILL</Blank>. After careful consideration, we
      have decided to move forward with other machines. Do not reply to this message. Nobody will.
    </p>
    <Stamp name="rejected" className="mt-1.5 -mr-1 ml-auto w-[190px] -rotate-5 bg-rejected" />
  </section>
)

const Blank = ({ children }: { children: string }) => (
  <span className="bg-[#c5bf9f] px-[3px] py-px">[{children}]</span>
)
