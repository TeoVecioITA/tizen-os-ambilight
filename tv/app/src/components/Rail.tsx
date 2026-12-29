import type { JSX } from 'preact';
import { t } from '@ambilight/ui/lang';
import { LanguageNames, languageAction } from './Language';
import { ChipIcon, HomeIcon, type IconProps, LayoutIcon, Logo, PictureIcon, PulseIcon } from '@ambilight/ui';

export type ScreenId = 'home' | 'picture' | 'layout' | 'outputs' | 'diagnostics';

export const RAIL: { id: ScreenId; label: string; icon: (p: IconProps) => JSX.Element }[] = [
  { id: 'home', label: 'Home', icon: HomeIcon },
  { id: 'picture', label: t('Picture', 'Immagine'), icon: PictureIcon },
  { id: 'layout', label: t('Strip layout', 'Disposizione'), icon: LayoutIcon },
  { id: 'outputs', label: t('Outputs', 'Uscite'), icon: ChipIcon },
  { id: 'diagnostics', label: t('Diagnostics', 'Diagnostica'), icon: PulseIcon },
];

interface Props {
  current: ScreenId;
  /** Index of the focused entry (RAIL.length: the language switch), -1 when the focus is on the screen. */
  focused: number;
  problems: number;
  version: string | null;
}

export function Rail({ current, focused, problems, version }: Props) {
  return (
    <nav class="rail" aria-label={t('Sections', 'Sezioni')}>
      <div class="brand">
        <Logo />
        <div class="brand-text">
          <span class="brand-name">Ambilight</span>
          {version && <span class="brand-version">v{version}</span>}
        </div>
      </div>
      <div class="rail-items">
        {RAIL.map((it, i) => (
          <div key={it.id} class={`rail-item${it.id === current ? ' current' : ''}${i === focused ? ' focused' : ''}`} aria-current={it.id === current ? 'page' : undefined}>
            <it.icon size={28} />
            {it.label}
            {it.id === 'home' && problems > 0 && <span class="badge" aria-label={t(`${problems} problems`, `${problems} ${problems === 1 ? 'problema' : 'problemi'}`)}>{problems}</span>}
          </div>
        ))}
        <div class={`rail-item rail-lang${focused === RAIL.length ? ' focused' : ''}`} role="button" aria-label={languageAction}>
          <LanguageNames />
        </div>
      </div>
      <p class="rail-note">{t('Starts with the TV. Settings live on the controller, so the phone app shows the same values.', 'Si avvia con la TV. Le impostazioni restano sul controller: dal telefono vedi gli stessi valori.')}</p>
    </nav>
  );
}
