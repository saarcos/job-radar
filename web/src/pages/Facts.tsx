import { useEffect, useRef } from 'react'
import { Link, Outlet, useMatch, useOutletContext } from 'react-router'

import { type Facts as Bundle, messageOf } from '../api/client'
import { useFacts } from '../api/queries'
import { BigTerminal } from '../components/office/BigTerminal'
import { COLUMN, NightOffice } from '../components/office/NightOffice'
import { PROBLEM, SHEET } from '../components/office/paper'
import { TO_TITLE } from '../components/office/SheetForm'
import { Cursor, typedAt, typing, Words } from '../components/office/Typed'
import { isEmpty } from '../facts'
import { inventory } from './facts/lines'
import { Parts } from './facts/Parts'

/** The parts of the resume on the left, and the one being edited next to them. */
export function Facts() {
  const { data: facts, error } = useFacts()
  const nothingOpen = useMatch('/resume') !== null
  const index = useRef<HTMLElement>(null)
  const before = useRef(nothingOpen)

  // What had the focus may have gone with the form, as when it is deleted.
  useEffect(() => {
    const closed = nothingOpen && !before.current
    before.current = nothingOpen
    if (closed && document.activeElement === document.body) {
      index.current?.focus({ preventScroll: true })
    }
  }, [nothingOpen])

  return (
    <NightOffice page="Resume" columns="grid-cols-[392px_minmax(0,1fr)]">
      {facts ? (
        <>
          <div className={`${COLUMN} pt-5 pb-6`}>
            <Parts ref={index} facts={facts} />
          </div>
          <main className="relative min-w-0">
            <Outlet context={facts} />
          </main>
        </>
      ) : (
        <div className={`${SHEET} mt-5 self-start`}>
          {error ? (
            <p role="alert" className={`${PROBLEM} mt-0`}>
              {messageOf(error)}
            </p>
          ) : (
            <p>Loading</p>
          )}
        </div>
      )}
    </NightOffice>
  )
}

/** The terminal has the room to itself: what there is, what is missing, and where to go on. */
export function NothingOpen() {
  const facts = useOutletContext<Bundle>()
  const { says, next } = inventory(facts)
  const blank = isEmpty(facts)
  const linkAt = typing(says)
  const restAt = linkAt + typing(next.link)
  return (
    <BigTerminal
      picture={`Your terminal, large and alone in a dark office, with ${blank ? 'a blank sheet' : 'a finished resume'} sticking out of it. Behind it, one lamp is on over an empty chair turned towards you.`}
      blank={blank}
      says={says}
      className="absolute top-[calc(5px+var(--b))] left-[26px]"
    >
      <p>
        <Words text={says} />
      </p>
      <p className="mt-2 max-w-[328px]">
        <Link to={next.to} state={TO_TITLE} {...typedAt(linkAt)}>
          {next.link}
        </Link>
        <Words text={next.rest} after={restAt} />
        <Cursor after={restAt + typing(next.rest)} />
      </p>
    </BigTerminal>
  )
}
