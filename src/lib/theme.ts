export type Theme = 'system' | 'light' | 'dark'
export const getTheme = (): Theme => (localStorage.getItem('theme') as Theme) ?? 'system'

export function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0d0f14' : '#10b981')
}
export function setTheme(t: Theme) { localStorage.setItem('theme', t); applyTheme(t) }
export function initTheme() {
  applyTheme(getTheme())
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => getTheme() === 'system' && applyTheme('system'))
}
