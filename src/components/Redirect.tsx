import { useIsPresent } from 'motion/react'
import { Navigate, type NavigateProps } from 'react-router-dom'

/** A page that is sliding away stays mounted; if it redirects it loops, and iOS throws after 100 history changes. */
export default function Redirect(props: NavigateProps) {
  return useIsPresent() ? <Navigate {...props} /> : null
}
