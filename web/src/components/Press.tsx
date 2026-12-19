import type { ComponentProps } from 'react'

/** A button with a handle, like that of a stamp. It stays down once it is used. */
export function Press({ children, className = '', ...button }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={`group flex flex-col items-center text-[#dfe0c6] disabled:text-pane ${className}`}
      {...button}
    >
      <span
        aria-hidden="true"
        className="h-[11px] w-[34px] bg-[#5b6255] shadow-[inset_0_3px_0_#8b9482,inset_-6px_0_0_#363b31]"
      />
      <span aria-hidden="true" className="h-[5px] w-3.5 bg-[#363b31]" />
      <span className="w-full bg-[#3b4136] px-[18px] pt-[7px] pb-[11px] font-display text-2xl leading-none font-extrabold whitespace-nowrap shadow-[inset_0_4px_0_#6b7365,inset_0_-5px_0_#1f231b] group-hover:translate-y-[3px] group-active:translate-y-[5px] group-active:shadow-[inset_0_3px_0_#1f231b] group-disabled:translate-y-[5px] group-disabled:shadow-[inset_0_3px_0_#1f231b]">
        {children}
      </span>
    </button>
  )
}
