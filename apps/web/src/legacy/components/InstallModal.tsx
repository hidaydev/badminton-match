import { Button } from '../../components/Button'
import Icon from '../../components/Icon'
import { Overlay } from '../../components/Overlay'
import { t } from '../../i18n'

interface InstallModalProps {
  isIos: boolean
  onInstall(): void
  onClose(): void
}

// The sheet body owns the horizontal padding and the safe area; `labelledBy`
// points at the identity heading so the logo stays above the title.
export default function InstallModal({ isIos, onInstall, onClose }: InstallModalProps) {
  return (
    <Overlay onClose={onClose} title={t('home.installApp')} labelledBy="install-sheet-title">
      {/* App identity */}
      <div className="flex flex-col items-center gap-2 pt-4 pb-5">
        <img src="/logo-192.png" alt="" className="w-16 h-16 rounded-lg object-contain" />
        <div className="text-center">
          <h2 id="install-sheet-title" className="text-fg font-bold tracking-tight text-lg leading-tight">
            {t('legacy.install.title')}
          </h2>
          <p className="text-fg-dim text-sm mt-0.5">
            {isIos ? 'Add to your home screen in a few steps' : 'Get quick access right from your home screen'}
          </p>
        </div>
      </div>

      {/* Divider */}
      <div className="h-px bg-border-subtle" />

      {/* iOS steps */}
      {isIos ? (
        <ol className="flex flex-col gap-0 py-4">
          <li className="flex items-start gap-4 py-3">
            <div className="shrink-0 w-8 h-8 rounded-lg bg-elevated border border-border-subtle flex items-center justify-center text-fg-dim">
              <Icon name="share" size={16} />
            </div>
            <div className="flex flex-col gap-0.5 pt-0.5">
              <span className="text-sm font-semibold text-fg">{t('legacy.install.iosShareTitle')}</span>
              <span className="text-xs text-fg-dim">{t('legacy.install.iosShareBody')}</span>
            </div>
          </li>
          <li className="flex flex-col gap-2 py-3">
            <div className="flex items-start gap-4">
              <div className="shrink-0 w-8 h-8 rounded-lg bg-elevated border border-border-subtle flex items-center justify-center text-fg-dim">
                <Icon name="plus" size={16} />
              </div>
              <div className="flex flex-col gap-0.5 pt-0.5">
                <span className="text-sm font-semibold text-fg">{t('legacy.install.iosAddTitle')}</span>
                <span className="text-xs text-fg-dim">{t('legacy.install.iosAddBody')}</span>
              </div>
            </div>
            <img
              src="/add-to-home-screen.jpeg"
              alt={t('install.addToHomeScreen')}
              className="w-1/2 rounded-lg object-contain border border-border mt-2 mb-1 ml-12"
            />
          </li>
          <li className="flex items-start gap-4 py-3">
            <div className="shrink-0 w-8 h-8 rounded-lg bg-elevated border border-border-subtle flex items-center justify-center text-success">
              <Icon name="check" size={16} />
            </div>
            <div className="flex flex-col gap-0.5 pt-0.5">
              <span className="text-sm font-semibold text-fg">{t('legacy.install.iosConfirmTitle')}</span>
              <span className="text-xs text-fg-dim">{t('legacy.install.iosConfirmBody')}</span>
            </div>
          </li>
        </ol>
      ) : (
        <div className="flex items-start gap-4 py-5">
          <div className="shrink-0 w-8 h-8 rounded-lg bg-elevated border border-border-subtle flex items-center justify-center text-fg-dim">
            <Icon name="download" size={16} />
          </div>
          <div className="flex flex-col gap-1 pt-0.5">
            <span className="text-sm font-semibold text-fg">{t('legacy.install.desktopTitle')}</span>
            <span className="text-xs text-fg-dim">{t('legacy.install.desktopBody')}</span>
          </div>
        </div>
      )}

      {/* Divider */}
      <div className="h-px bg-border-subtle" />

      {/* Actions */}
      <div className="flex flex-col gap-2 pt-4 pb-2">
        {!isIos && (
          <Button type="button" variant="primary" className="w-full" onClick={onInstall}>
            {t('legacy.installApp')}
          </Button>
        )}
        <Button type="button" variant="ghost" className="w-full" onClick={onClose}>
          {isIos ? 'Got it' : 'Not now'}
        </Button>
      </div>
    </Overlay>
  )
}