// src/pages/InstagramPostPage.tsx
import { useRef, useState, useEffect, useCallback, useMemo } from 'react'
import { instagramTemplates } from '../config/instagramTemplates'
import { CANVAS_COLORS, POST_HEIGHT, POST_WIDTH, STORY_HEIGHT, STORY_WIDTH } from '../config/canvas'
import { ACTIVE_TEMPLATE } from '../utils/canvas-templates/config'
import { useListSessions, useFetchSession } from '../queries'
import { computeStandings } from '../utils/standings'
import { isPlaceholderName } from '../utils/placeholders'
import type { SessionMeta } from '../queries'
import { context2d, loadImage, drawStandingsCanvas, type OverlayImages } from '../utils/canvasPost'
import { drawPostCanvas } from '../utils/canvas-templates'
import { loadOverlayImages } from '../utils/overlays'
import { LoadingState } from '../../components/LoadingState'
import { todayLocal } from '../utils/time'
import { Overlay } from '../../components/Overlay'
import { Spinner } from '../../components/Spinner'
import { FileInput, Input } from '../../components/Field'
import { IconButton } from '../../components/Button'
import { Card } from '../../components/Card'
import Icon from '../../components/Icon'
import { t } from '../../i18n'
import { recallPosterPhoto, rememberPosterPhoto } from '../store/posterPhoto'

const TEMPLATE = instagramTemplates[ACTIVE_TEMPLATE - 1]

const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC']


type StandingMode = 'post' | 'story'

export default function InstagramPostPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // A photo picked earlier in this tab comes back with its framing, so leaving
  // the page and returning does not make the host upload it again.
  const [remembered] = useState(recallPosterPhoto)
  const [userPhoto, setUserPhoto] = useState<HTMLImageElement | null>(remembered?.image ?? null)
  const [photoOffset, setPhotoOffset] = useState(remembered?.offset ?? { x: 0, y: 0 })
  const [photoZoom, setPhotoZoom] = useState(remembered?.zoom ?? 1)
  const [overlays, setOverlays] = useState<OverlayImages>({})
  const [isDragging, setIsDragging] = useState(false)
  const [fontReady, setFontReady] = useState(false) // true once browser fonts are loaded
  // FE-21: the poster is drawn twice, once without the template overlays and
  // again when they arrive. Until both the faces and the overlays are in, the
  // canvas is a blank box, so the screen shows a loading state instead of
  // pretending the drawing is finished.
  const [overlaysReady, setOverlaysReady] = useState(false)
  const [dateValue, setDateValue] = useState(() => todayLocal())
  const [exportError, setExportError] = useState<string | null>(null)
  const [overlayError, setOverlayError] = useState<string | null>(null)
  const dragStart = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const pinchStart = useRef<{ dist: number; zoom: number } | null>(null)
  const rafRef = useRef<number | null>(null)

  const drawing = fontReady && overlaysReady

  const parsedDate = useMemo(() => {
    const [year, month, day] = dateValue.split('-')
    return { day: String(parseInt(day)), month: MONTHS[parseInt(month) - 1], year }
  }, [dateValue])

  // Wait for browser to finish loading the @font-face fonts declared in index.html
  useEffect(() => {
    document.fonts.ready
      .then(() => setFontReady(true))
      .catch(() => {
        // `fonts.ready` does not reject in current browsers; if a future engine
        // does, mount with the fallback faces rather than never mounting.
        setFontReady(true)
      })
  }, [])

  // Load template overlay images once
  useEffect(() => {
    const loadOverlays = async () => {
      try {
        const loaded = await loadOverlayImages({
          logo: TEMPLATE.logo,
          footer: TEMPLATE.footer,
          brushStroke: TEMPLATE.brushStroke,
          chevrons: TEMPLATE.chevrons,
          storyBg: TEMPLATE.storyBg,
          badge: TEMPLATE.badge,
        })
        setOverlays(loaded as OverlayImages)
      } catch (err) {
        console.error('Failed to load overlay images', err)
        setOverlayError(t('instagram.error.overlays'))
      } finally {
        // A failed overlay still ends the wait: the poster without its
        // decorations is better than a skeleton that never resolves.
        setOverlaysReady(true)
      }
    }
    void loadOverlays()
  }, [])

  // Redraw canvas whenever inputs change
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    drawPostCanvas({ canvas, userPhoto, photoOffset, photoZoom, overlays, date: parsedDate })
  }, [userPhoto, photoOffset, photoZoom, overlays, parsedDate, fontReady])

  // Mirror the photo into the in-memory copy so the next visit in this tab restores it.
  useEffect(() => {
    if (userPhoto) rememberPosterPhoto({ image: userPhoto, offset: photoOffset, zoom: photoZoom })
  }, [userPhoto, photoOffset, photoZoom])

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const url = URL.createObjectURL(file)
    try {
      const img = await loadImage(url)
      setUserPhoto(img)
      setPhotoOffset({ x: 0, y: 0 })
      setPhotoZoom(1)
    } catch (err) {
      console.error('Failed to load image', err)
      setExportError(t('instagram.error.loadPhoto'))
    } finally {
      URL.revokeObjectURL(url)
    }
  }, [])

  const toCanvasCoords = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (canvas === null) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY }
  }, [])

  const clampOffset = useCallback((x: number, y: number, img: HTMLImageElement, zoom: number) => {
    const canvas = canvasRef.current
    if (canvas === null) return { x, y }
    const scale = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight) * zoom
    const w = img.naturalWidth * scale
    const h = img.naturalHeight * scale
    const maxX = (w - canvas.width) / 2
    const maxY = (h - canvas.height) / 2
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const handler = (e: TouchEvent) => {
      e.preventDefault()
      if (e.touches.length === 2 && pinchStart.current && userPhoto) {
        const dx = e.touches[0].clientX - e.touches[1].clientX
        const dy = e.touches[0].clientY - e.touches[1].clientY
        const dist = Math.sqrt(dx * dx + dy * dy)
        const newZoom = Math.max(1, Math.min(4, pinchStart.current.zoom * (dist / pinchStart.current.dist)))
        setPhotoZoom(newZoom)
        setPhotoOffset(prev => clampOffset(prev.x, prev.y, userPhoto, newZoom))
        return
      }
      const start = dragStart.current
      if (!start || !userPhoto) return
      const touch = e.touches[0]
      const pos = toCanvasCoords(touch.clientX, touch.clientY)
      const dx = pos.x - start.x
      const dy = pos.y - start.y
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => {
        // The pointer can lift before this frame runs; `mouseup`/`touchend`
        // nulls the ref, so the frame must not dereference it.
        if (!dragStart.current) return
        setPhotoOffset(clampOffset(start.ox + dx, start.oy + dy, userPhoto, photoZoom))
      })
    }
    canvas.addEventListener('touchmove', handler, { passive: false })
    return () => canvas.removeEventListener('touchmove', handler)
  }, [toCanvasCoords, userPhoto, clampOffset, photoZoom])

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (!userPhoto) return
    const pos = toCanvasCoords(e.clientX, e.clientY)
    dragStart.current = { x: pos.x, y: pos.y, ox: photoOffset.x, oy: photoOffset.y }
    setIsDragging(true)
  }, [userPhoto, photoOffset, toCanvasCoords])

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    const start = dragStart.current
    if (!start || !userPhoto) return
    const pos = toCanvasCoords(e.clientX, e.clientY)
    const dx = pos.x - start.x
    const dy = pos.y - start.y
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => {
      if (!dragStart.current) return
      setPhotoOffset(clampOffset(start.ox + dx, start.oy + dy, userPhoto, photoZoom))
    })
  }, [toCanvasCoords, userPhoto, clampOffset, photoZoom])

  const onMouseUp = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    dragStart.current = null
    setIsDragging(false)
  }, [])

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (!userPhoto) return
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      pinchStart.current = { dist: Math.sqrt(dx * dx + dy * dy), zoom: photoZoom }
      dragStart.current = null
      return
    }
    const touch = e.touches[0]
    const pos = toCanvasCoords(touch.clientX, touch.clientY)
    dragStart.current = { x: pos.x, y: pos.y, ox: photoOffset.x, oy: photoOffset.y }
    pinchStart.current = null
    setIsDragging(true)
  }, [userPhoto, photoOffset, photoZoom, toCanvasCoords])

  const onTouchEnd = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    dragStart.current = null
    pinchStart.current = null
    setIsDragging(false)
  }, [])

  const [showDownloadSheet, setShowDownloadSheet] = useState(false)

  const [sheetScreen, setSheetScreen] = useState<'formats' | 'session-picker'>('formats')
  const [pendingStandingMode, setPendingStandingMode] = useState<StandingMode | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [sessionQuery, setSessionQuery] = useState('')
  // The picker lists the latest sessions as soon as it opens; typing narrows them.
  const { data: sessions, isLoading: sessionsLoading } = useListSessions({
    q: sessionQuery.trim() || undefined,
    enabled: sheetScreen === 'session-picker',
  })
  const fetchSession = useFetchSession()

  const triggerDownload = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, [])

  const closeSheet = useCallback(() => {
    setShowDownloadSheet(false)
    setSheetScreen('formats')
    setPendingStandingMode(null)
    setIsGenerating(false)
  }, [])

  const handleDownloadStanding = useCallback(async (sessionMeta: SessionMeta) => {
    if (!pendingStandingMode) return
    const mode = pendingStandingMode
    setIsGenerating(true)

    try {
      const snapshot = await fetchSession(sessionMeta.id)
      if (!snapshot) {
        closeSheet()
        setExportError(t('instagram.error.standings'))
        return
      }

      const standings = computeStandings(
        snapshot.players.filter(p => !(snapshot.absentPlayers ?? []).includes(p.id) && !isPlaceholderName(p.name)),
        snapshot.schedule,
        snapshot.gameScores,
        [
          ...(snapshot.absentPlayers ?? []),
          ...snapshot.players.filter(p => isPlaceholderName(p.name)).map(p => p.id),
        ], // skip_player: a game with an absent player still counts for the
        // players who played
        snapshot.skippedPlayers ?? {},
        snapshot.playedGames,
      )

      const isStory = mode === 'story'
      const W = POST_WIDTH
      const H = isStory ? STORY_HEIGHT : POST_HEIGHT

      const offscreen = document.createElement('canvas')
      offscreen.width = W
      offscreen.height = H

      drawStandingsCanvas({
        canvas: offscreen,
        standings,
        meta: {
          date: sessionMeta.date,
          title: sessionMeta.title,
          playerCount: sessionMeta.playerCount,
        },
        overlays,
        isStory,
        userPhoto,
        photoOffset,
        photoZoom,
        hideHeader: ACTIVE_TEMPLATE === 2,
      })

      // Wait for the encoder so the spinner covers the whole export, not only
      // the synchronous part.
      const blob = await new Promise<Blob | null>((resolve) => {
        offscreen.toBlob(resolve, 'image/jpeg', 0.92)
      })
      if (!blob) {
        console.error('toBlob returned null for standing export')
        closeSheet()
        setExportError(t('instagram.error.generate'))
        return
      }
      const slug = sessionMeta.date.replace(/-/g, '')
      triggerDownload(blob, `majadu-standing-${isStory ? 'story' : 'post'}-${slug}.jpg`)
      closeSheet()
    } catch (err) {
      console.error('Standing export failed', err)
      closeSheet()
      setExportError(t('instagram.error.standings'))
    } finally {
      // Success and every failure path must release the picker spinner.
      setIsGenerating(false)
    }
  }, [pendingStandingMode, fetchSession, overlays, triggerDownload, closeSheet, photoOffset, photoZoom, userPhoto, setExportError, setIsGenerating])

  const handleDownloadPost = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !userPhoto) {
      closeSheet()
      setExportError(t('instagram.error.photoRequired'))
      return
    }
    closeSheet()
    canvas.toBlob((blob) => {
      if (!blob) {
        console.error('toBlob returned null for post download')
        setExportError(t('instagram.error.generate'))
        return
      }
      triggerDownload(blob, `majadu-post-${dateValue}.jpg`)
    }, 'image/jpeg', 0.92)
  }, [userPhoto, dateValue, triggerDownload, closeSheet, setExportError])

  const handleDownloadStory = useCallback(() => {
    const postCanvas = canvasRef.current
    if (!postCanvas || !userPhoto) {
      closeSheet()
      setExportError(t('instagram.error.photoRequired'))
      return
    }
    closeSheet()

    const W = STORY_WIDTH, H = STORY_HEIGHT
    const offscreen = document.createElement('canvas')
    offscreen.width = W
    offscreen.height = H
    const ctx = context2d(offscreen)

    // Background
    if (overlays.storyBg) {
      ctx.drawImage(overlays.storyBg, 0, 0, W, H)
    } else {
      ctx.fillStyle = CANVAS_COLORS.brand
      ctx.fillRect(0, 0, W, H)
    }

    // Post canvas centered with padding, rounded corners + shadow
    const pad = 60
    const pW = W - pad * 2
    const pH = pW * (postCanvas.height / postCanvas.width)
    const pX = pad
    const pY = (H - pH) / 2

    const radius = 28

    // Shadow
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 40
    ctx.shadowOffsetY = 8
    ctx.fillStyle = '#000'
    ctx.beginPath()
    ctx.roundRect(pX, pY, pW, pH, radius)
    ctx.fill()
    ctx.restore()

    // Clip to rounded rect then draw post
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(pX, pY, pW, pH, radius)
    ctx.clip()
    ctx.drawImage(postCanvas, pX, pY, pW, pH)
    ctx.restore()

    offscreen.toBlob((blob) => {
      if (!blob) {
        console.error('toBlob returned null for story download')
        setExportError(t('instagram.error.generate'))
        return
      }
      triggerDownload(blob, `majadu-story-${dateValue}.jpg`)
    }, 'image/jpeg', 0.92)
  }, [userPhoto, overlays, dateValue, triggerDownload, closeSheet, setExportError])

  return (
    <div className="flex flex-col">
      {(exportError || overlayError) && (
        <div className="mx-1 mt-2 rounded-xl border border-red-700 bg-red-950/80 px-3 py-2 text-xs text-red-200 flex items-center justify-between gap-2">
          <span>{exportError || overlayError}</span>
          <IconButton
            label={t('instagram.dismissError')}
            size="sm"
            onClick={() => { setExportError(null); setOverlayError(null) }}
            className="shrink-0 text-red-400 hover:text-red-200"
          >
            ✕
          </IconButton>
        </div>
      )}
      {/* Compact header — back ditangani HomeLayout (global) */}
      <div className="flex items-center gap-3 px-1 pt-4 pb-3">
        <div>
          <p
            className="text-meta font-sans text-slate-400 uppercase"
            style={{ letterSpacing: '0.2em' }}
          >
            {t('legacy.create')}
          </p>
          <h1 className="text-lg font-bold text-yellow-400 tracking-tight leading-none">{t('home.card.post')}</h1>
        </div>
        <Input
          type="date"
          aria-label={t('instagram.postDate')}
          value={dateValue}
          onChange={e => setDateValue(e.target.value)}
          className="ml-auto w-auto px-3 font-semibold"
        />
      </div>

      {/* Canvas — full width, no side padding. The layout's content box is
          `px-3`, so cancelling four units left the poster 8px wider than the
          viewport: a horizontal scroll and the left edge cropped. */}
      <div className="relative -mx-3">
        <canvas
          ref={canvasRef}
          width={TEMPLATE.width}
          height={TEMPLATE.height}
          className={`w-full ${drawing ? '' : 'invisible'} ${userPhoto ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'}`}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        />

        {!drawing && (
          // Absolute, so the poster keeps its box and the page does not jump
          // when the drawing lands.
          <div className="absolute inset-0 flex items-start justify-center pt-6">
            <LoadingState label={t('app.loading')} rows={2} />
          </div>
        )}

        {/* Upload prompt overlay when no photo */}
        {!userPhoto && (
          <button
            onClick={() => fileInputRef.current?.click()}
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900/60 active:bg-slate-900/70 transition-colors min-h-11"
          >
            <div className="w-16 h-16 rounded-full bg-slate-800 border-2 border-dashed border-slate-600 flex items-center justify-center text-2xl">
              📷
            </div>
            <span className="text-sm font-semibold text-slate-300">{t('legacy.instagram.upload')}</span>
          </button>
        )}


        {/* Swap + Download buttons — top right corner when photo uploaded */}
        {userPhoto && (
          <div className="absolute top-3 right-3 flex gap-2">
            <IconButton
              label={t('instagram.replacePhoto')}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-full bg-black/50 text-white hover:bg-black/70"
            >
              <Icon name="rotate" size={17} stroke="white" />
            </IconButton>
            <IconButton
              label={t('instagram.download')}
              onClick={() => setShowDownloadSheet(true)}
              className="rounded-full bg-yellow-400 text-black hover:bg-yellow-300"
            >
              <Icon name="download-tray" size={17} stroke="black" />
            </IconButton>
          </div>
        )}
      </div>


      <FileInput
        ref={fileInputRef}
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
      />

      {/* Download format bottom sheet */}
      {showDownloadSheet && (
        <Overlay
          onClose={closeSheet}
          title={sheetScreen === 'formats' ? t('instagram.sheet.downloadAs') : t('instagram.sheet.pickSession')}
          labelledBy="instagram-sheet-title"
          focusKey={sheetScreen}
        >
          {sheetScreen === 'formats' && (
            <>
              <h2 id="instagram-sheet-title" className="text-xs font-sans text-slate-400 tracking-widest uppercase mb-4 pt-4">{t('instagram.sheet.downloadAs')}</h2>
              <div className="grid grid-cols-2 gap-3">
                {/* Photo Post */}
                <Card
                  as="button"
                  variant="interactive"
                  onClick={handleDownloadPost}
                  className="flex flex-col items-center gap-3 p-4"
                >
                  <div className="w-12 h-15 rounded-lg bg-slate-700 border border-slate-600" />
                  <div className="text-center">
                    <p className="text-sm font-bold text-white">{t('legacy.instagram.post')}</p>
                    <p className="text-2xs text-slate-400">{POST_WIDTH} × {POST_HEIGHT}</p>
                  </div>
                </Card>

                {/* Photo Story */}
                <Card
                  as="button"
                  variant="interactive"
                  onClick={handleDownloadStory}
                  className="flex flex-col items-center gap-3 p-4"
                >
                  <div className="w-12 h-15 rounded-lg bg-yellow-300 border border-yellow-500 flex items-center justify-center">
                    <div className="w-7 h-7 rounded bg-yellow-500/40" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-bold text-black">{t('legacy.instagram.story')}</p>
                    <p className="text-2xs text-yellow-800">{STORY_WIDTH} × {STORY_HEIGHT}</p>
                  </div>
                </Card>

                {/* Standing Post */}
                <Card
                  as="button"
                  variant="interactive"
                  onClick={() => { setPendingStandingMode('post'); setSheetScreen('session-picker') }}
                  className="flex flex-col items-center gap-3 p-4"
                >
                  <div className="w-12 h-15 rounded-lg bg-slate-700 border border-slate-600 flex items-center justify-center">
                    <Icon name="tournament" size={20} />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-bold text-white">{t('legacy.instagram.leaderboardPost')}</p>
                    <p className="text-2xs text-slate-400">{POST_WIDTH} × {POST_HEIGHT}</p>
                  </div>
                </Card>

                {/* Standing Story */}
                <Card
                  as="button"
                  variant="interactive"
                  onClick={() => { setPendingStandingMode('story'); setSheetScreen('session-picker') }}
                  className="flex flex-col items-center gap-3 p-4"
                >
                  <div className="w-12 h-15 rounded-lg bg-yellow-300 border border-yellow-500 flex items-center justify-center">
                    <Icon name="tournament" size={20} />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-bold text-black">{t('legacy.instagram.leaderboardStory')}</p>
                    <p className="text-2xs text-yellow-800">{STORY_WIDTH} × {STORY_HEIGHT}</p>
                  </div>
                </Card>
              </div>
            </>
          )}

          {sheetScreen === 'session-picker' && (
            <>
              <div className="flex items-center gap-3 mb-4 pt-4">
                <IconButton
                  label={t('instagram.back')}
                  size="sm"
                  onClick={() => { setSheetScreen('formats'); setIsGenerating(false) }}
                  className="rounded-full bg-slate-800 text-slate-400 hover:bg-slate-700"
                >
                  ←
                </IconButton>
                <h2 id="instagram-sheet-title" className="text-xs font-sans text-slate-400 tracking-widest uppercase">{t('instagram.sheet.pickSession')}</h2>
              </div>

              <div className="mb-3">
                {/* Inline search inside the sheet: the placeholder names it and
                    a visible label would repeat the sheet heading. */}
                <Input
                  type="text"
                  value={sessionQuery}
                  onChange={(e) => setSessionQuery(e.target.value)}
                  placeholder={t('legacy.placeholder.searchSession')}
                  aria-label={t('legacy.placeholder.searchSession')}
                  className="px-3"
                />
              </div>

              {isGenerating && (
                <div className="flex items-center justify-center py-8 gap-3">
                  <Spinner size={20} className="text-yellow-400" />
                  <span className="text-sm text-slate-400">{t('legacy.instagram.generating')}</span>
                </div>
              )}

              {!isGenerating && (
                <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
                  {sessionsLoading && (
                    <p className="text-sm text-slate-400 text-center py-4">{t('legacy.instagram.loadingSessions')}</p>
                  )}
                  {!sessionsLoading && sessions.length === 0 && (
                    <p className="text-sm text-slate-400 text-center py-4">{t('legacy.instagram.noSessions')}</p>
                  )}
                  {sessions.map(s => (
                    <Card
                      as="button"
                      variant="interactive"
                      key={s.id}
                      onClick={() => handleDownloadStanding(s)}
                      className="flex items-center gap-3 px-4 py-3"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{s.title}</p>
                        <p className="text-2xs text-slate-400">{t('legacy.instagram.sessionMeta', { date: s.date, players: s.playerCount })}</p>
                      </div>
                      <span className="text-slate-400 text-xs">→</span>
                    </Card>
                  ))}
                </div>
              )}
            </>
          )}
        </Overlay>
      )}
    </div>
  )
}
