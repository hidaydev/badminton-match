import { useState, useCallback, useEffect, useMemo, useRef, Fragment } from 'react'
import { ScoreboardSide, ScoreboardDivider, ScoreboardFooter, SCORE_CEILING } from '../components/scoreboard'
import type { ScoreboardSideProps } from '../components/scoreboard'
import { useStorageUnavailable } from '../hooks/useStorageUnavailable'
import { usePersistentStorage } from '../hooks/usePersistentStorage'
import { useOnline } from '../hooks/useConnectivity'
import { useWriterLock } from '../hooks/useWriterLock'
import { readStoredValue, writeStoredValue, adoptStoredValue } from '../utils/storage'
import { SCOREBOARD_LABELS } from '../scoreboardLabels'
import {
  readMatchSnapshot,
  serializeMatchSnapshot,
  shareMatchExport,
} from '../utils/matchExport'

const LS_RED = 'score-red'
const LS_BLUE = 'score-blue'

function readScore(key: string) {
  return scoreFromValue(readStoredValue(key))
}

function scoreFromValue(value: string | null) {
  if (value === null) return 0
  const parsed = parseInt(value, 10)
  return Number.isFinite(parsed) ? parsed : 0
}

function readName(key: string) {
  return nameFromValue(readStoredValue(key))
}

function nameFromValue(value: string | null) {
  return (value === 'Red' || value === 'Blue' || value === null) ? '' : value
}

async function enterFullscreenLandscape(): Promise<string | null> {
  if (!document.fullscreenEnabled) return SCOREBOARD_LABELS.fullscreenUnsupported
  try {
    await document.documentElement.requestFullscreen()
  } catch (e) {
    return `${SCOREBOARD_LABELS.fullscreenFailed}: ${e instanceof Error ? e.message : String(e)}`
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

export default function ScoreboardPage() {
  const storageUnavailable = useStorageUnavailable()
  const isOnline = useOnline()
  const isWriter = useWriterLock()
  const { status: persistenceStatus, requestPersistence } = usePersistentStorage()
  const [red, setRed] = useState(() => readScore(LS_RED))
  const [blue, setBlue] = useState(() => readScore(LS_BLUE))
  const [redName, setRedName] = useState(() => readName('name-red'))
  const [blueName, setBlueName] = useState(() => readName('name-blue'))
  const [editingRed, setEditingRed] = useState(false)
  const [editingBlue, setEditingBlue] = useState(false)
  const [popRed, setPopRed] = useState(false)
  const [popBlue, setPopBlue] = useState(false)
  const [servingSide, setServingSide] = useState<'red' | 'blue' | null>(null)
  const [isSwapped, setIsSwapped] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(() => !!document.fullscreenElement)
  const [fsError, setFsError] = useState<string | null>(null)
  const [exportNotice, setExportNotice] = useState<string | null>(null)
  // An installed app is locked to landscape by the manifest; the CSS rotation
  // exists only for a browser tab, where no lock is possible on iOS.
  const standalone = window.matchMedia('(display-mode: standalone)').matches
  const [isPortrait, setIsPortrait] = useState(
    () => !standalone && window.innerWidth < window.innerHeight,
  )

  const redTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const blueTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fsErrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const exportNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => { writeStoredValue(LS_RED, String(red)) }, [red])
  useEffect(() => { writeStoredValue(LS_BLUE, String(blue)) }, [blue])
  useEffect(() => { writeStoredValue('name-red', redName) }, [redName])
  useEffect(() => { writeStoredValue('name-blue', blueName) }, [blueName])

  // A second window (or the installed copy) owns storage events: follow the
  // writer instead of diverging until the next local tap overwrites it.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null) return
      adoptStoredValue(event.key, event.newValue)
      if (event.key === LS_RED) setRed(scoreFromValue(event.newValue))
      else if (event.key === LS_BLUE) setBlue(scoreFromValue(event.newValue))
      else if (event.key === 'name-red') setRedName(nameFromValue(event.newValue))
      else if (event.key === 'name-blue') setBlueName(nameFromValue(event.newValue))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    const onResize = () => setIsPortrait(!standalone && window.innerWidth < window.innerHeight)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('resize', onResize)
      if (redTimer.current) clearTimeout(redTimer.current)
      if (blueTimer.current) clearTimeout(blueTimer.current)
      if (fsErrorTimer.current) clearTimeout(fsErrorTimer.current)
      if (exportNoticeTimer.current) clearTimeout(exportNoticeTimer.current)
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

  // triggerPop is stable (useCallback with [] deps); include it and the writer
  // flag so a read-only document never mutates or animates a score.
  const addRed = useCallback(() => {
    if (!isWriter) return
    setRed(r => Math.min(SCORE_CEILING, r + 1))
    setServingSide('red')
    triggerPop('red')
    requestPersistence()
  }, [isWriter, requestPersistence, triggerPop])

  const addBlue = useCallback(() => {
    if (!isWriter) return
    setBlue(b => Math.min(SCORE_CEILING, b + 1))
    setServingSide('blue')
    triggerPop('blue')
    requestPersistence()
  }, [isWriter, requestPersistence, triggerPop])

  const minusRed = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (!isWriter) return
    setRed(r => Math.max(0, r - 1))
    triggerPop('red')
  }, [isWriter, triggerPop])

  const minusBlue = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (!isWriter) return
    setBlue(b => Math.max(0, b - 1))
    triggerPop('blue')
  }, [isWriter, triggerPop])

  const reset = useCallback(() => {
    // Same guard as the increments: a read-only tab must not zero the match the
    // other window is keeping score on.
    if (!isWriter) return
    setRed(0)
    setBlue(0)
    setServingSide(null)
  }, [isWriter])

  const exportMatch = useCallback(async () => {
    const text = serializeMatchSnapshot(readMatchSnapshot())
    const result = await shareMatchExport(text)
    if (result === 'cancelled') return

    if (result === 'failed') setExportNotice(SCOREBOARD_LABELS.exportFailed)
    else if (result === 'shared') setExportNotice(SCOREBOARD_LABELS.exportShared)
    else setExportNotice(SCOREBOARD_LABELS.exportCopied)

    if (exportNoticeTimer.current) clearTimeout(exportNoticeTimer.current)
    exportNoticeTimer.current = setTimeout(() => setExportNotice(null), 3000)
  }, [])

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) { exitFullscreen(); return }
    const err = await enterFullscreenLandscape()
    if (err) {
      setFsError(err)
      if (fsErrorTimer.current) clearTimeout(fsErrorTimer.current)
      fsErrorTimer.current = setTimeout(() => setFsError(null), 4000)
    }
  }, [isFullscreen])

  const doSwap = useCallback(() => setIsSwapped(s => !s), [])

  const nameA = redName || SCOREBOARD_LABELS.red.displayName
  const nameB = blueName || SCOREBOARD_LABELS.blue.displayName

  // FigCraft 07.5 / 07.6: Native vertical portrait split + landscape kiosk split.
  const containerStyle: React.CSSProperties = {
    width: '100vw',
    height: '100dvh',
  }
  const orientation = isPortrait ? 'portrait' : 'landscape'
  const redGamePoint = (red >= 20 && red > blue) || red >= 29
  const blueGamePoint = (blue >= 20 && blue > red) || blue >= 29

  const redSide: ScoreboardSideProps = useMemo(
    () => ({
      side: 'red',
      labels: SCOREBOARD_LABELS.red,
      score: red,
      displayName: nameA,
      editValue: redName,
      isEditing: isWriter && editingRed,
      isPop: popRed,
      isOverlay: false,
      orientation,
      isServing: servingSide === 'red',
      isGamePoint: redGamePoint,
      readOnly: !isWriter,
      onScore: addRed,
      onMinus: minusRed,
      onNameChange: (value: string) => { if (isWriter) setRedName(value) },
      onStartEditing: () => { if (isWriter) setEditingRed(true) },
      onStopEditing: () => setEditingRed(false),
    }),
    [red, nameA, redName, editingRed, popRed, orientation, servingSide, redGamePoint, addRed, minusRed, isWriter],
  )

  const blueSide: ScoreboardSideProps = useMemo(
    () => ({
      side: 'blue',
      labels: SCOREBOARD_LABELS.blue,
      score: blue,
      displayName: nameB,
      editValue: blueName,
      isEditing: isWriter && editingBlue,
      isPop: popBlue,
      isOverlay: false,
      orientation,
      isServing: servingSide === 'blue',
      isGamePoint: blueGamePoint,
      readOnly: !isWriter,
      onScore: addBlue,
      onMinus: minusBlue,
      onNameChange: (value: string) => { if (isWriter) setBlueName(value) },
      onStartEditing: () => { if (isWriter) setEditingBlue(true) },
      onStopEditing: () => setEditingBlue(false),
    }),
    [blue, nameB, blueName, editingBlue, popBlue, orientation, servingSide, blueGamePoint, addBlue, minusBlue, isWriter],
  )

  const statusNote = storageUnavailable
    ? SCOREBOARD_LABELS.storageUnavailable
    : persistenceStatus === 'not-persisted' || persistenceStatus === 'error'
      ? SCOREBOARD_LABELS.persistenceAtRisk
      : null

  // Keyed by side, not by position: swapping must not give the red half the
  // React identity of the blue one.
  const sides = isSwapped
    ? [{ id: 'blue', props: blueSide }, { id: 'red', props: redSide }]
    : [{ id: 'red', props: redSide }, { id: 'blue', props: blueSide }]

  const footer = (
    <ScoreboardFooter
      labels={SCOREBOARD_LABELS}
      isFullscreen={isFullscreen}
      onReset={reset}
      onSwap={doSwap}
      onExport={exportMatch}
      onToggleFullscreen={toggleFullscreen}
      inline={isPortrait}
    />
  )

  return (
    <main className={`flex ${isPortrait ? 'flex-col' : 'flex-row'} overflow-hidden select-none`} style={containerStyle}>
      <h1 className="sr-only">{SCOREBOARD_LABELS.pageTitle}</h1>
      {sides.map((side, i) => (
        <Fragment key={side.id}>
          {i > 0 && (isPortrait ? footer : <ScoreboardDivider />)}
          <ScoreboardSide {...side.props} safeTop={isPortrait && i === 0} safeBottom={isPortrait && i === 1} />
        </Fragment>
      ))}
      {fsError && (
        <div
          role="alert"
          className="fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-xl bg-surface/95 border border-border text-xs text-fg text-center"
          style={{ maxWidth: '80vw' }}
        >
          {fsError}
        </div>
      )}
      {exportNotice && (
        <div
          role="status"
          className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg text-xs text-white/80 text-center"
          style={{ maxWidth: '80vw', background: 'rgba(0,0,0,0.75)', border: '1px solid rgba(255,255,255,0.15)' }}
        >
          {exportNotice}
        </div>
      )}
      {statusNote && (
        <div
          role="status"
          className={
            isPortrait
              ? 'fixed bottom-[calc(1.75rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full text-2xs text-white/85 text-center whitespace-nowrap pointer-events-none'
              : 'fixed top-[env(safe-area-inset-top)] left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-b-lg text-2xs text-white/80 text-center pointer-events-none'
          }
          style={{ background: 'rgba(0,0,0,0.55)', letterSpacing: '0.06em' }}
        >
          {statusNote}
        </div>
      )}
      {!isWriter && (
        <div
          role="status"
          className="fixed top-[calc(2rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-lg text-2xs text-white/90 text-center pointer-events-none"
          style={{ background: 'rgba(0,0,0,0.65)', border: '1px solid rgba(255,255,255,0.15)' }}
        >
          {SCOREBOARD_LABELS.anotherWindow}
        </div>
      )}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-[calc(8rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-lg text-2xs text-white/80 text-center pointer-events-none"
          style={{ background: 'rgba(0,0,0,0.6)', letterSpacing: '0.08em' }}
        >
          {SCOREBOARD_LABELS.offline}
        </div>
      )}
      {!isPortrait && footer}
      <span
        data-testid="build-stamp"
        // On its own the 8px line at 30 percent white sat at roughly 1.5:1 on
        // the red and blue halves, which axe correctly failed. A dark pill
        // keeps the stamp unobtrusive and readable.
        className="fixed bottom-[calc(0.25rem+env(safe-area-inset-bottom))] left-[calc(0.5rem+env(safe-area-inset-left))] z-10 rounded bg-black/60 px-1 py-0.5 text-meta text-white/90 pointer-events-none"
      >
        {__BUILD_STAMP__}
      </span>
    </main>
  )
}
