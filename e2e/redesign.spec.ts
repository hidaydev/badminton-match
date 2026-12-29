import { expect, test } from 'playwright/test'
import { t } from '../apps/web/src/i18n'
import { state } from './global-setup'
import { signIn } from './session'

/**
 * End-to-end assertions for the v4.1 redesign contracts:
 * - unified inner-page top bar (`< [Page Name]` instead of the home wordmark)
 * - admin ratings ledger displaying real session titles
 * - session schedule 2-line player name tap-to-highlight + clear flow
 * - player rating detail rendering career stats & match history
 */
test.beforeEach(async ({ page }) => {
  await signIn(page)
})

test('inner pages show a unified back bar with the page name and return home', async ({ page }) => {
  const { communitySlug, communityName, playerName, sessionTitle, tournamentName } = state()

  // `ready` is the screen's own content. The header is in the shell, so it shows
  // before the screen's lazy chunk and data arrive; leaving then cancels that
  // chunk, and safeLazy reloads the outgoing page over the next navigation. Wait
  // for the content before the next goto, as visual.spec.ts does (VisualRoute.ready).
  const screens = [
    { path: `/c/${communitySlug}/rankings`, label: t('rankings.title'), ready: playerName },
    { path: `/c/${communitySlug}/tournaments`, label: t('tournaments.title'), ready: tournamentName },
    { path: `/c/${communitySlug}/sessions`, label: t('sessions.title'), ready: sessionTitle },
    { path: `/c/${communitySlug}/players`, label: t('players.title'), ready: playerName },
    { path: `/c/${communitySlug}/settings`, label: t('admin.title'), ready: communityName },
  ] as const

  for (const screen of screens) {
    await page.goto(screen.path)
    const header = page.getByRole('banner')
    await expect(header.getByRole('button', { name: t('shell.back') })).toBeVisible()
    await expect(header.getByText(screen.label, { exact: true })).toBeVisible()
    await expect(
      page.getByText(screen.ready, { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible()
  }

  // Navigate from home into Settings so browser history returns cleanly home.
  await page.goto(`/c/${communitySlug}`)
  await page.getByRole('button', { name: /Settings/ }).click()
  await expect(page).toHaveURL(new RegExp(`/c/${communitySlug}/settings$`))
  await page.getByRole('banner').getByRole('button', { name: t('shell.back') }).click()
  await expect(page).toHaveURL(new RegExp(`/c/${communitySlug}/?$`))
})

test('admin ratings ledger shows the real session title for rated sessions', async ({ page }) => {
  const { communitySlug, shareTitle } = state()

  await page.goto(`/c/${communitySlug}/admin/ratings`)
  await expect(page.getByText(shareTitle).first()).toBeVisible()
})

test('tapping a player on the session schedule highlights their matches and clears cleanly', async ({ page }) => {
  const { communitySlug, sessionId, sessionTitle } = state()

  await page.goto(`/c/${communitySlug}/sessions/${sessionId}`)
  await expect(page.getByRole('heading', { name: sessionTitle })).toBeVisible()

  await page.getByRole('button', { name: /^Ani/ }).first().click()
  const clear = page.getByRole('button', { name: t('legacy.clear') })
  await expect(clear).toBeVisible()

  await clear.click()
  await expect(clear).toBeHidden()
})

test('rankings player detail opens with rating stats and match history', async ({ page }) => {
  const { communitySlug, playerId, playerName } = state()

  await page.goto(`/c/${communitySlug}/rankings/${playerId}`)
  await expect(page.getByRole('heading', { name: new RegExp(playerName) })).toBeVisible()
  await expect(page.getByText('30–24').first()).toBeVisible()
})
