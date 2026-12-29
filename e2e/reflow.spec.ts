import { expect, test } from 'playwright/test'
import { state } from './global-setup'
import { signIn } from './session'

/**
 * QA-19: WCAG 1.4.10 reflow. A 200 percent zoom on a 393 CSS pixel phone leaves
 * 196 CSS pixels of layout width, which is below the 320 CSS pixel floor the
 * criterion names. Testing at 320 is therefore stricter than the zoom the
 * finding asks for, and it needs no browser-zoom API.
 *
 * The assertion is on the document, not on a container: a screen that scrolls
 * sideways hides content for a keyboard or a magnifier even when the markup
 * looks fine.
 */

test.use({ viewport: { width: 320, height: 640 } })

const screens = [
  { name: 'community', path: () => `/c/${state().communitySlug}` },
  { name: 'sessions', path: () => `/c/${state().communitySlug}/sessions` },
  { name: 'settings', path: () => `/c/${state().communitySlug}/settings` },
  { name: 'session wizard', path: () => `/c/${state().communitySlug}/session/new` },
]

for (const screen of screens) {
  test(`${screen.name} reflows at 320 CSS pixels without horizontal scroll`, async ({
    page,
  }) => {
    await signIn(page)
    await page.goto(screen.path())
    await expect(page.getByRole('banner')).toBeVisible()

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    )
    expect(overflow, `${screen.name} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(1)
  })
}

/**
 * F-091: an overflow check cannot see a label that `overflow: hidden` cuts off,
 * because the document is not wider than the viewport. A clipped label has
 * content larger than its box, which is what this measures on the step bar.
 */
test('session step labels are not clipped at 320 CSS pixels', async ({ page }) => {
  await signIn(page)
  await page.goto(`/c/${state().communitySlug}/session/new`)
  await expect(page.locator('nav .grid-cols-4')).toBeVisible()

  const labels = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('nav .grid-cols-4 > div > span')].map((label) => ({
      text: label.textContent?.trim() ?? '',
      clipped:
        label.scrollHeight > label.clientHeight + 1 || label.scrollWidth > label.clientWidth + 1,
    })),
  )
  expect(labels).toHaveLength(4)
  expect(labels.filter((label) => label.clipped)).toEqual([])
})
