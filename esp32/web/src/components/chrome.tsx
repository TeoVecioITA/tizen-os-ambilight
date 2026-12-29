// Page header and the bottom tab bar.

import type { ComponentChildren } from 'preact'
import { ChipIcon, HomeIcon, LayoutIcon, Logo, PictureIcon, StatusPill, type Tone } from '@ambilight/ui'
import { t } from '@ambilight/ui/lang'

export type TabId = 'home' | 'picture' | 'layout' | 'device'

export const TABS: { id: TabId; label: string; icon: () => ComponentChildren }[] = [
  { id: 'home', label: 'Home', icon: () => <HomeIcon /> },
  { id: 'picture', label: t('Picture', 'Immagine'), icon: () => <PictureIcon /> },
  { id: 'layout', label: t('Layout', 'Disposizione'), icon: () => <LayoutIcon /> },
  { id: 'device', label: t('Device', 'Dispositivo'), icon: () => <ChipIcon /> },
]

export function Header({ title, tag, subtitle, pill }: { title: string; tag?: string; subtitle?: string; pill?: { tone: Tone; text: string } }) {
  return (
    <header class="top">
      <Logo size={36} />
      <div class="top-titles">
        <h1>{title}</h1>
        {tag && <p class="top-tag">{tag}</p>}
        {subtitle && <p class="ui-muted top-sub">{subtitle}</p>}
      </div>
      {pill && <StatusPill tone={pill.tone}>{pill.text}</StatusPill>}
    </header>
  )
}

export function TabBar({ current, problems, onChange }: { current: TabId; problems: number; onChange: (t: TabId) => void }) {
  return (
    <nav class="tabbar" aria-label={t('Sections', 'Sezioni')}>
      {TABS.map((tab) => (
        <a key={tab.id} href={`#${tab.id}`} class={`tab${tab.id === current ? ' current' : ''}`} aria-current={tab.id === current ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onChange(tab.id) }}>
          <span class="tab-icon">{tab.icon()}{tab.id === 'home' && problems > 0 && <span class="badge" aria-label={t(`${problems} problems`, `${problems} avvisi`)}>{problems}</span>}</span>
          {tab.label}
        </a>
      ))}
    </nav>
  )
}
