import { useSyncExternalStore } from 'react'

export type Theme = 'system' | 'light' | 'dark'
export type Skin = 'apple' | 'pixel' | 'sunset' | 'ocean' | 'neon' | 'premium'

export const SKINS: { id: Skin; name: string; tagline: string; font: string; swatch: [string, string, string]; bg: string }[] = [
  { id: 'apple', name: 'Apple', tagline: 'Clean & minimal', font: 'Inter, system-ui, sans-serif', swatch: ['#0071e3', '#34c759', '#ff9f0a'], bg: '#f5f5f7' },
  { id: 'premium', name: 'Premium', tagline: 'Black & gold', font: '"Plus Jakarta Sans", sans-serif', swatch: ['#17150f', '#b8933f', '#e8d8ac'], bg: '#f7f5f0' },
  { id: 'pixel', name: 'Pixel', tagline: '8-bit retro arcade', font: '"Pixelify Sans", monospace', swatch: ['#ee4266', '#ffd23f', '#3bceac'], bg: '#fff1d6' },
  { id: 'sunset', name: 'Sunset', tagline: 'Warm & vibrant', font: 'Outfit, sans-serif', swatch: ['#ff8a4c', '#ff4d8d', '#8b5cf6'], bg: '#fff4ec' },
  { id: 'ocean', name: 'Ocean', tagline: 'Cool & calm', font: '"Plus Jakarta Sans", sans-serif', swatch: ['#06b6d4', '#3b82f6', '#6366f1'], bg: '#eefafa' },
  { id: 'neon', name: 'Neon', tagline: 'Cyber glow', font: '"Space Grotesk", sans-serif', swatch: ['#ff2bd6', '#7c3aed', '#22d3ee'], bg: '#0a0a14' },
]

export const getTheme = (): Theme => (localStorage.getItem('theme') as Theme) ?? 'light'
export const getSkin = (): Skin => (localStorage.getItem('skin') as Skin) ?? 'apple'

export function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--app-bg').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || (dark ? '#000000' : '#f5f5f7'))
  window.dispatchEvent(new Event('themechange'))
}
export function setTheme(t: Theme) { localStorage.setItem('theme', t); applyTheme(t) }

export function applySkin(s: Skin) {
  document.documentElement.dataset.skin = s
  window.dispatchEvent(new Event('skinchange'))
  requestAnimationFrame(() => applyTheme(getTheme()))
}
export function setSkin(s: Skin) { localStorage.setItem('skin', s); applySkin(s) }

export function initTheme() {
  document.documentElement.dataset.skin = getSkin()
  applyTheme(getTheme())
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => getTheme() === 'system' && applyTheme('system'))
}

const sub = (ev: string) => (cb: () => void) => { window.addEventListener(ev, cb); return () => window.removeEventListener(ev, cb) }
export const useSkin = () => useSyncExternalStore(sub('skinchange'), getSkin)
export const useIsDark = () => useSyncExternalStore(sub('themechange'), () => document.documentElement.classList.contains('dark'))
