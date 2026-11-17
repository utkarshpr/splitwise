import * as L from 'lucide-react'
import * as P from '@nsmr/pixelart-react'
import { useSkin } from '../lib/theme'

export type IconName =
  | 'share' | 'download' | 'back' | 'list' | 'scale' | 'chart' | 'users' | 'plus' | 'settings' | 'sun' | 'moon' | 'palette'
  | 'check' | 'trash' | 'edit' | 'bell' | 'lock' | 'camera' | 'receipt' | 'close'
  | 'food' | 'groceries' | 'rent' | 'travel' | 'fuel' | 'shopping' | 'entertainment' | 'bills' | 'health' | 'general'

type C = React.ComponentType<{ size?: number; className?: string; strokeWidth?: number }>

const LUC: Record<IconName, C> = {
  share: L.Share, download: L.Download, back: L.ChevronLeft, list: L.List, scale: L.Scale, chart: L.ChartColumn, users: L.Users,
  plus: L.Plus, settings: L.Settings, sun: L.Sun, moon: L.Moon, palette: L.Palette, check: L.Check, trash: L.Trash2, edit: L.Pencil,
  bell: L.Bell, lock: L.Lock, camera: L.Camera, receipt: L.Receipt, close: L.X,
  food: L.Utensils, groceries: L.ShoppingCart, rent: L.House, travel: L.Plane, fuel: L.Fuel, shopping: L.ShoppingBag,
  entertainment: L.Clapperboard, bills: L.Zap, health: L.HeartPulse, general: L.FileText,
}

const PIX: Record<IconName, C> = {
  share: P.Upload, download: P.Download, back: P.ChevronLeft, list: P.List, scale: P.Wallet, chart: P.ChartBar, users: P.Users,
  plus: P.Plus, settings: P.Sliders, sun: P.Sun, moon: P.Moon, palette: P.ColorsSwatch, check: P.Check, trash: P.Trash, edit: P.Edit,
  bell: P.Notification, lock: P.Lock, camera: P.Camera, receipt: P.Reciept, close: P.Close,
  food: P.Coffee, groceries: P.Cart, rent: P.Home, travel: P.Bus, fuel: P.Car, shopping: P.ShoppingBag,
  entertainment: P.Gamepad, bills: P.Zap, health: P.Heart, general: P.File,
}

/** Lucide line icons everywhere; chunky 8-bit pixel icons in the Pixel theme. */
export function Ico({ n, size = 22, className = '', strokeWidth = 2 }: { n: IconName; size?: number; className?: string; strokeWidth?: number }) {
  const skin = useSkin()
  const Cmp = (skin === 'pixel' ? PIX : LUC)[n]
  return <Cmp size={size} className={className} strokeWidth={strokeWidth} />
}
