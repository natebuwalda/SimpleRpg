import { expect, test } from '@playwright/test';

for (const [width, height] of [
  [320, 568],
  [844, 390],
  [1280, 800],
] as const) {
  test(`About is readable and returns to the roster at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('./');
    const about = page.getByRole('button', { name: 'About Simple RPG' });
    await about.click();
    const dialog = page.getByRole('dialog', { name: 'About Simple RPG' });
    await expect(dialog.getByText('Nate Buwalda', { exact: true })).toBeInViewport();
    await expect(dialog).toContainText('Junkyard Creations Studios (JYC)');
    await expect(dialog).toContainText('AI-assisted development');
    const kevin = dialog.getByText('Gnibbleland will rise!');
    await kevin.scrollIntoViewIfNeeded();
    await expect(kevin).toBeInViewport();
    const mascot = dialog.locator('aside img');
    await expect(mascot).toHaveJSProperty('naturalWidth', 128);
    await expect(mascot).toBeInViewport();
    const watch = dialog.getByRole('button', { name: /Watch Kevin/ });
    await watch.click();
    const animation = page.getByRole('dialog', { name: 'JYC studio animation' });
    await expect(animation.getByRole('img')).toHaveJSProperty('naturalWidth', 384);
    await expect(animation.getByRole('img')).toBeInViewport({ ratio: 1 });
    await animation.getByRole('button', { name: 'Replay' }).click();
    await animation.getByRole('button', { name: 'Back to About' }).click();
    await expect(watch).toBeFocused();
    expect(await dialog.locator('.about-story').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(about).toBeFocused();
    await about.click();
    await expect(dialog.getByText('Nate Buwalda', { exact: true })).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
}
