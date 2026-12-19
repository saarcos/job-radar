import { useEffect, useRef } from 'react'
import { Outlet, useNavigate } from 'react-router'

import { useFacts } from '../api/queries'
import { isEmpty } from '../facts'

/**
 * Around every page: whoever enters with no resume starts at the welcome.
 *
 * Only on entering. Whoever skips it, or deletes the last thing in their
 * resume, stays where they are until they enter again.
 */
export function Entrance() {
  const { data: facts } = useFacts()
  const navigate = useNavigate()
  const entered = useRef(false)

  useEffect(() => {
    if (!facts || entered.current) return
    entered.current = true
    if (isEmpty(facts)) navigate('/welcome', { replace: true })
  }, [facts, navigate])

  return <Outlet />
}
