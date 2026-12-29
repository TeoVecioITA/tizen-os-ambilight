// Opening animation: a TV whose ambient light sweeps around it, then the product name. Drawn
// over the app, which loads underneath; hidden from screen readers and never focused. Once per
// browser session, skipped with a tap or a key, and not shown with reduced motion.

import { useEffect, useState } from 'preact/hooks'
import './intro.css'

/** As long as the CSS animation in intro.css. */
const INTRO_MS = 2200
const SEEN_KEY = 'ambilight-intro'

function wanted(): boolean {
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || sessionStorage.getItem(SEEN_KEY)) return false
    sessionStorage.setItem(SEEN_KEY, '1')
    return true
  } catch {
    return false
  }
}

export function Intro() {
  const [show, setShow] = useState(wanted)
  useEffect(() => {
    if (!show) return
    const end = () => setShow(false)
    const timer = setTimeout(end, INTRO_MS)
    window.addEventListener('keydown', end)
    return () => { clearTimeout(timer); window.removeEventListener('keydown', end) }
  }, [show])
  if (!show) return null
  return (
    <div class="intro" aria-hidden="true" onClick={() => setShow(false)}>
      <svg class="intro-tv" viewBox="0 0 200 130">
        <linearGradient id="intro-light" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ff6b6b" /><stop offset=".35" stop-color="#f2b544" />
          <stop offset=".65" stop-color="#3dd68c" /><stop offset="1" stop-color="#4da3ff" />
        </linearGradient>
        <rect class="intro-edge intro-glow" x="24" y="18" width="152" height="86" rx="8" pathLength="100" />
        <rect class="intro-screen" x="24" y="18" width="152" height="86" rx="8" />
        <rect class="intro-edge" x="24" y="18" width="152" height="86" rx="8" pathLength="100" />
        <path class="intro-stand" d="M86 116h28M100 105v11" />
      </svg>
      <p class="intro-name"><small>Tizen OS</small><b>Ambilight</b><em>Reimagined</em></p>
    </div>
  )
}
