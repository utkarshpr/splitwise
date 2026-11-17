import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Logo } from './ui'
import { unlock } from '../lib/lock'

export default function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [failed, setFailed] = useState(false)
  const go = async () => { setFailed(false); (await unlock()) ? onUnlock() : setFailed(true) }
  useEffect(() => { go() /* eslint-disable-next-line */ }, [])
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-[var(--app-bg)] p-8 text-center">
      <Logo size={80} float />
      <div><h1 className="text-2xl font-extrabold">SplitIt is locked</h1><p className="text-slate-500">Use Face ID, fingerprint or your device PIN</p></div>
      <button className="btn !px-8" onClick={go}>🔒 Unlock</button>
      {failed && <p className="text-sm text-rose-500">Couldn't verify — try again.</p>}
    </motion.div>
  )
}
