import { useEffect, useState } from 'react'

export default function OfflineBar() {
  const [off, setOff] = useState(!navigator.onLine)
  useEffect(() => {
    const up = () => setOff(!navigator.onLine)
    window.addEventListener('online', up)
    window.addEventListener('offline', up)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', up) }
  }, [])
  if (!off) return null
  return <p role="status" className="no-print pointer-events-none fixed inset-x-0 bottom-24 z-40 mx-auto w-fit rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white">Offline: showing saved data</p>
}
