import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from '../router'
import { ScoreboardSide, ScoreboardDivider, ScoreboardFooter, SCORE_CEILING } from '../components/scoreboard'
import type { ScoreboardSideProps } from '../components/scoreboard'
import { validateScore } from '../utils/scoreValidation'
import { scoreboardLabels } from '../scoreboardLabels'
import { PALETTE } from '../../theme/palette'
import { t } from '../../i18n'

const LS_RED = 'score-red'
const LS_BLUE = 'score-blue'

// Storage can be blocked or full. The scoreboard then keeps the values for this
// visit only, instead of throwing out of the route.
function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Blocked or full: the value stays in memory.
  }
}

function readLS(key: string) {
  const v = readStored(key)
  if (v === null) return 0
  const parsed = parseInt(v, 10)
  return Number.isFinite(parsed) ? parsed : 0
}

async function enterFullscreenLandscape(): Promise<string | null> {
  if (!document.fullscreenEnabled) return t('scoreboard.fullscreenUnsupported')
  try {
    await document.documentElement.requestFullscreen()
  } catch (e) {
    return `Fullscreen failed: ${e instanceof Error ? e.message : String(e)}`
  }
  try {
    await screen.orientation.lock('landscape')
  } catch (_error) {
    void _error
  }
  return null
}

async function exitFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
  } catch (_error) {
    void _error
  }
}

export interface OverlayConfig {
  matchId: string
  pairAName: string
  pairBName: string
  initialScoreA: number
  initialScoreB: number
  onSave: (scoreA: number, scoreB: number) => Promise<void>
  onClose: () => void
}

export default function ScoreboardPage({ overlay }: { overlay?: OverlayConfig } = {}) {
  const navigate = useNavigate()
  const labels = useMemo(() => scoreboardLabels(), [])

  const [red, setRed] = useState(() => overlay ? overlay.initialScoreA : readLS(LS_RED))
  const [blue, setBlue] = useState(() => overlay ? overlay.initialScoreB : readLS(LS_BLUE))
  const [redName, setRedName] = useState(() => {
    if (overlay) return overlay.pairAName
    const v = readStored('name-red')
    return (v === 'Red' || v === null) ? '' : v
  })
  const [blueName, setBlueName] = useState(() => {
    if (overlay) return overlay.pairBName
    const v = readStored('name-blue')
    return (v === 'Blue' || v === null) ? '' : v
  })
  const [editingRed, setEditingRed] = useState(false)
  const [editingBlue, setEditingBlue] = useState(false)
  const [popRed, setPopRed] = useState(false)
  const [popBlue, setPopBlue] = useState(false)
  const [servingSide, setServingSide] = useState<'red' | 'blue' | null>(null)
  const [isSwapped, setIsSwapped] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(() => !!document.fullscreenElement)
  const [fsError, setFsError] = useState<string | null>(null)
  const [isPortrait, setIsPortrait] = useState(() => window.innerWidth < window.innerHeight)
  const [pendingClose, setPendingClose] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const redTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const blueTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fsErrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => { if (!overlay) writeStored(LS_RED, String(red)) }, [red, overlay])
  useEffect(() => { if (!overlay) writeStored(LS_BLUE, String(blue)) }, [blue, overlay])
  useEffect(() => { if (!overlay) writeStored('name-red', redName) }, [redName, overlay])
  useEffect(() => { if (!overlay) writeStored('name-blue', blueName) }, [blueName, overlay])

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    const onResize = () => setIsPortrait(window.innerWidth < window.innerHeight)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('resize', onResize)
      if (redTimer.current) clearTimeout(redTimer.current)
      if (blueTimer.current) clearTimeout(blueTimer.current)
      if (fsErrorTimer.current) clearTimeout(fsErrorTimer.current)
    }
  }, [])

  const triggerPop = useCallback((side: 'red' | 'blue') => {
    if (side === 'red') {
      setPopRed(true)
      if (redTimer.current) clearTimeout(redTimer.current)
      redTimer.current = setTimeout(() => setPopRed(false), 180)
    } else {
      setPopBlue(true)
      if (blueTimer.current) clearTimeout(blueTimer.current)
      blueTimer.current = setTimeout(() => setPopBlue(false), 180)
    }
  }, [])

  // triggerPop is stable (useCallback with [] deps), safe to use without dep
  const addRed = useCallback(() => { if (isSaving) return; setRed(r => Math.min(SCORE_CEILING, r + 1)); setServingSide('red'); triggerPop('red') }, [isSaving]) // eslint-disable-line react-hooks/exhaustive-deps
  const addBlue = useCallback(() => { if (isSaving) return; setBlue(b => Math.min(SCORE_CEILING, b + 1)); setServingSide('blue'); triggerPop('blue') }, [isSaving]) // eslint-disable-line react-hooks/exhaustive-deps

  const minusRed = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (isSaving) return
    setRed(r => Math.max(0, r - 1))
    triggerPop('red')
  }, [isSaving]) // eslint-disable-line react-hooks/exhaustive-deps

  const minusBlue = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (isSaving) return
    setBlue(b => Math.max(0, b - 1))
    triggerPop('blue')
  }, [isSaving]) // eslint-disable-line react-hooks/exhaustive-deps

  const reset = useCallback(() => {
    if (isSaving) return
    setRed(0)
    setBlue(0)
    setServingSide(null)
  }, [isSaving])

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) { void exitFullscreen(); return }
    const err = await enterFullscreenLandscape()
    if (err) {
      setFsError(err)
      if (fsErrorTimer.current) clearTimeout(fsErrorTimer.current)
      fsErrorTimer.current = setTimeout(() => setFsError(null), 4000)
    }
  }, [isFullscreen])

  const doSwap = useCallback(() => {
    setIsSwapped(s => !s)
  }, [])

  const handleOverlayClose = useCallback(() => {
    if (!overlay) return
    if (red !== overlay.initialScoreA || blue !== overlay.initialScoreB) {
      setPendingClose(true)
      return
    }
    overlay.onClose()
  }, [overlay, red, blue])

  const handleSave = useCallback(async () => {
    if (!overlay) return
    const validationErr = validateScore(red, blue)
    if (validationErr) {
      setSaveError(validationErr)
      return
    }
    setIsSaving(true)
    setSaveError(null)
    try {
      await overlay.onSave(red, blue)
      overlay.onClose()
    } catch (err) {
      console.error('Save failed', err)
      setSaveError(t('scoreboard.saveFailed', { message: err instanceof Error ? err.message : String(err) }))
    } finally {
      setIsSaving(false)
    }
  }, [overlay, red, blue])

  const handleBack = useCallback(async () => {
    await exitFullscreen()
    void navigate('/')
  }, [navigate])

  // Overlay mode: name shown as read-only pill
  const nameA = overlay ? redName : (redName || labels.red.placeholder)
  const nameB = overlay ? blueName : (blueName || labels.blue.placeholder)

  // FigCraft 07.5 / 07.6: Native vertical portrait split (no sideways CSS rotation!)
  // and full-bleed landscape split.
  const containerStyle: React.CSSProperties = overlay ? {
    position: 'fixed',
    inset: 0,
    zIndex: 60,
  } : {
    width: '100vw',
    height: '100dvh',
  }

  const orientation = isPortrait ? 'portrait' : 'landscape'
  const redGamePoint = (red >= 20 && red > blue) || red >= 29
  const blueGamePoint = (blue >= 20 && blue > red) || blue >= 29

  const redSide: ScoreboardSideProps = useMemo(
    () => ({
      side: 'red',
      labels: labels.red,
      score: red,
      displayName: nameA,
      editValue: redName,
      isEditing: editingRed,
      isPop: popRed,
      isOverlay: !!overlay,
      orientation,
      isServing: servingSide === 'red',
      isGamePoint: redGamePoint,
      safeTop: isPortrait && !isSwapped,
      safeBottom: isPortrait && isSwapped,
      onScore: addRed,
      onMinus: minusRed,
      onNameChange: setRedName,
      onStartEditing: () => setEditingRed(true),
      onStopEditing: () => setEditingRed(false),
    }),
    [labels, red, nameA, redName, editingRed, popRed, overlay, orientation, servingSide, redGamePoint, isPortrait, isSwapped, addRed, minusRed],
  )

  const blueSide: ScoreboardSideProps = useMemo(
    () => ({
      side: 'blue',
      labels: labels.blue,
      score: blue,
      displayName: nameB,
      editValue: blueName,
      isEditing: editingBlue,
      isPop: popBlue,
      isOverlay: !!overlay,
      orientation,
      isServing: servingSide === 'blue',
      isGamePoint: blueGamePoint,
      safeTop: isPortrait && isSwapped,
      safeBottom: isPortrait && !isSwapped,
      onScore: addBlue,
      onMinus: minusBlue,
      onNameChange: setBlueName,
      onStartEditing: () => setEditingBlue(true),
      onStopEditing: () => setEditingBlue(false),
    }),
    [labels, blue, nameB, blueName, editingBlue, popBlue, overlay, orientation, servingSide, blueGamePoint, isPortrait, isSwapped, addBlue, minusBlue],
  )

  // Keyed by side, not by position: swapping must not give the red half the
  // React identity of the blue one.
  const redEl = <ScoreboardSide key="red" {...redSide} />
  const blueEl = <ScoreboardSide key="blue" {...blueSide} />
  const sides = isSwapped ? [blueEl, redEl] : [redEl, blueEl]

  const footer = (
    <ScoreboardFooter
      labels={labels}
      accentColor={PALETTE.accent}
      isFullscreen={isFullscreen}
      onReset={reset}
      onSwap={doSwap}
      onToggleFullscreen={toggleFullscreen}
      inline={isPortrait}
      overlay={overlay ? {
        pendingClose,
        isSaving,
        onClose: handleOverlayClose,
        onSave: () => { void handleSave() },
        onDiscard: overlay.onClose,
        onKeepScoring: () => setPendingClose(false),
      } : undefined}
      onBack={overlay ? undefined : handleBack}
    />
  )

  const content = (
    <>
      {/* The standalone route is a counter, not a match screen: say so. */}
      {!overlay && (
        <div className="sr-only">
          <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl">{t('scoreboard.title')}</h1>
          <p>{t('scoreboard.notLinked')}</p>
        </div>
      )}
      {sides[0]}
      {isPortrait ? footer : <ScoreboardDivider />}
      {sides[1]}
      {fsError && (
        <div
          role="alert"
          className="fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-toast px-4 py-2 rounded-xl bg-surface/95 border border-border text-xs text-fg text-center"
          style={{ maxWidth: '80vw' }}
        >
          {fsError}
        </div>
      )}
      {saveError && (
        <div
          role="alert"
          className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-toast px-4 py-2 rounded-xl bg-surface border border-error/40 text-xs text-error text-center"
          style={{ maxWidth: '80vw' }}
        >
          {saveError}
        </div>
      )}
      {!isPortrait && footer}
    </>
  )

  const layoutClass = `flex ${isPortrait ? 'flex-col' : 'flex-row'} overflow-hidden select-none`

  if (overlay) {
    return (
      <div className={layoutClass} style={containerStyle}>
        {content}
      </div>
    )
  }

  return (
    <main className={layoutClass} style={containerStyle}>
      {content}
    </main>
  )
}
