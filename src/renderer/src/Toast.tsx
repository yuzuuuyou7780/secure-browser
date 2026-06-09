import { useEffect, useState } from 'react'

// アプリ内トースト通知。pushToast() でどこからでも出せる軽量なpub-sub。
export interface Toast {
  id: number
  title: string
  body?: string
  kind?: 'info' | 'success' | 'warn' | 'error'
}

type Listener = (t: Toast) => void
const listeners = new Set<Listener>()
let counter = 0

// 設定: ネイティブ通知も併用するか(SettingsPanelから更新)
export const notifyPrefs = { native: true }

export function pushToast(t: Omit<Toast, 'id'>): void {
  const toast: Toast = { id: ++counter, kind: 'info', ...t }
  listeners.forEach((l) => l(toast))
  // OS ネイティブ通知も併用(設定でオフにできる)
  if (notifyPrefs.native) {
    window.api.notify({ title: t.title, body: t.body }).catch(() => {})
  }
}

const ICON: Record<NonNullable<Toast['kind']>, string> = {
  info: 'ℹ️',
  success: '✅',
  warn: '⚠️',
  error: '⛔'
}

export default function ToastHost(): JSX.Element {
  const [items, setItems] = useState<Toast[]>([])

  useEffect(() => {
    const l: Listener = (t) => {
      setItems((prev) => [...prev, t])
      setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== t.id)), 4500)
    }
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])

  const dismiss = (id: number): void => setItems((prev) => prev.filter((x) => x.id !== id))

  return (
    <div className="toast-host">
      {items.map((t) => (
        <div key={t.id} className={'toast toast-' + (t.kind || 'info')} onClick={() => dismiss(t.id)}>
          <span className="toast-icon">{ICON[t.kind || 'info']}</span>
          <div className="toast-text">
            <div className="toast-title">{t.title}</div>
            {t.body && <div className="toast-body">{t.body}</div>}
          </div>
        </div>
      ))}
    </div>
  )
}
