// src/legacy/utils/teamMatchExport.ts
// The team-match share chain: one post per partai, then the summary card. It
// draws on canvas, so it sits apart from teamTournament.ts. That module is
// imported by the entry chunk, and a barrel import would carry the drawing code
// along with it.

import { drawMatchPost, drawTeamMatchPost, loadImage, ANNIVERSARY_LABEL, type TeamMatchPartaiRow } from './canvasPost'
import { canvasToBlob } from './share'
import {
  PARTAI_CLASSES,
  getPairName,
  teamColor,
  teamLogoPath,
  teamMatchOutcome,
  teamName,
  teamPhotoPath,
  type TeamInfo,
  type TeamMatch,
} from './teamTournament'

export interface BuildTeamMatchFilesOptions {
  teams: TeamInfo[]
  match: TeamMatch
  partaiPhotos: Record<string, HTMLImageElement>
  /** Photo key per partai index in `partaiPhotos`. */
  photoKey: (partaiIdx: number) => string
  overlays: Record<string, HTMLImageElement | undefined>
  /** Subtitle of each partai post; continued with ` · <class>`. */
  matchSubtitle: string
  summarySubtitle: string
  /** File name prefix, e.g. `tim-a-vs-tim-b` or `final`. */
  filePrefix: string
}

/**
 * Team-match export chain: team logo + placeholder, one post per partai (only
 * those with a photo and a score), then the summary card. The caller sets the file
 * name prefix and adds position posts (champion/runner-up) when needed.
 */
export async function buildTeamMatchFiles({
  teams, match, partaiPhotos, photoKey, overlays, matchSubtitle, summarySubtitle, filePrefix,
}: BuildTeamMatchFilesOptions): Promise<{ files: File[]; teamAName: string; teamBName: string }> {
  const out = teamMatchOutcome(match)
  const teamAName = teamName(teams, match.teamA)
  const teamBName = teamName(teams, match.teamB)
  const files: File[] = []

  const loadTeamPhoto = (name: string) => {
    const path = teamPhotoPath(name)
    if (path) return loadImage(path).catch(() => loadImage('/team-photo-placeholder.png').catch(() => undefined))
    return loadImage('/team-photo-placeholder.png').catch(() => undefined)
  }

  const teamALogoPath = teamLogoPath(teamAName)
  const teamBLogoPath = teamLogoPath(teamBName)
  const [teamALogoImg, teamBLogoImg, teamAPhotoImg, teamBPhotoImg] = await Promise.all([
    teamALogoPath ? loadImage(teamALogoPath).catch(() => undefined) : Promise.resolve(undefined),
    teamBLogoPath ? loadImage(teamBLogoPath).catch(() => undefined) : Promise.resolve(undefined),
    loadTeamPhoto(teamAName),
    loadTeamPhoto(teamBName),
  ])

  for (let pi = 0; pi < PARTAI_CLASSES.length; pi++) {
    const photo = partaiPhotos[photoKey(pi)]
    const p = match.partai[pi]
    if (!photo || p.scoreA === null || p.scoreB === null) continue
    const [clsA, clsB] = PARTAI_CLASSES[pi]
    const c = document.createElement('canvas')
    drawMatchPost({
      canvas: c,
      photo,
      pairAName: getPairName(teams, match.teamA, clsA, clsB),
      pairBName: getPairName(teams, match.teamB, clsA, clsB),
      scoreA: p.scoreA,
      scoreB: p.scoreB,
      subtitle: `${matchSubtitle} · ${clsA}${clsB}`,
      logo: overlays.logo,
      badge: overlays.badge,
      chevrons: overlays.chevrons,
      sponsor: overlays.sponsor,
      cardLogo: overlays.cardLogo,
      teamALogo: teamALogoImg,
      teamBLogo: teamBLogoImg,
      headerLabel: ANNIVERSARY_LABEL,
    })
    const blob = await canvasToBlob(c)
    if (blob) files.push(new File([blob], `${filePrefix}-${clsA}${clsB}.jpg`, { type: 'image/jpeg' }))
  }

  const partaiRows: TeamMatchPartaiRow[] = PARTAI_CLASSES.map(([clsA, clsB], pi) => ({
    tier: `${clsA}${clsB}`,
    nameA: getPairName(teams, match.teamA, clsA, clsB),
    nameB: getPairName(teams, match.teamB, clsA, clsB),
    scoreA: match.partai[pi].scoreA,
    scoreB: match.partai[pi].scoreB,
  }))
  const summaryCanvas = document.createElement('canvas')
  drawTeamMatchPost({
    canvas: summaryCanvas,
    teamAName,
    teamBName,
    teamAWins: out.aWins,
    teamBWins: out.bWins,
    partaiRows,
    subtitle: summarySubtitle,
    summaryBg: overlays.summaryBg,
    logo: overlays.logo,
    sponsor: overlays.sponsor,
    cardLogo: overlays.cardLogo,
    teamALogo: teamALogoImg,
    teamBLogo: teamBLogoImg,
    teamAPhoto: teamAPhotoImg,
    teamBPhoto: teamBPhotoImg,
    teamAColor: teamColor(teamAName),
    teamBColor: teamColor(teamBName),
  })
  const summaryBlob = await canvasToBlob(summaryCanvas)
  if (summaryBlob) files.push(new File([summaryBlob], `${filePrefix}-summary.jpg`, { type: 'image/jpeg' }))

  return { files, teamAName, teamBName }
}
