import { expect, test } from '@playwright/test';
import { loadApp, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());

test('[FINCH-MODEL] Basic stays local and Standard cannot rewrite a restricted reference', async ({ page }) => {
  const remote: string[] = [];
  await page.context().route(/huggingface\.co|cdn\.jsdelivr\.net/, route => {
    remote.push(route.request().url());
    return route.abort();
  });
  const app = await loadApp(page, { launch: true });
  try {
    // Simulate presence only. Never invoke inference on test bytes.
    await page.evaluate(async () => {
      const cache = await caches.open('finch-qwen25-4.1.0');
      for (const url of ['https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/wasm/wllama.wasm',
        'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf'])
        await cache.put(url, new Response('fixture'));
    });
    const panel = page.getByRole('dialog', { name: 'Finch' });
    await page.getByRole('button', { name: 'Ask Finch' }).click();
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: 'Enable Finch' }).click();
    const ask = async (q: string) => {
      const box = panel.getByRole('textbox');
      await box.fill(q);
      await box.press('Enter');
    };
    const model = panel.locator('.finch-model');
    const explain = model.getByRole('button', { name: 'Explain with local AI' });
    await ask('Where is the bag planner?');
    await expect(explain).toBeVisible();
    await ask('How do I replan stages?');
    await expect(panel.getByRole('log')).toContainText('before applying the changes');
    await expect(explain).toHaveCount(0);
    await model.locator('summary').click();
    await expect(model).toContainText('Finch Basic');
    await expect(model).toContainText('Finch Standard');
    await model.getByRole('button', { name: 'Remove model' }).click();
    await expect(model.getByRole('button', { name: /Download model/ })).toBeVisible();
    await ask('Where is the journal?');
    await expect(panel.getByRole('log')).toContainText('Travel journal');
    await expect(explain).toHaveCount(0);
    expect(remote).toEqual([]);
    expect(await page.evaluate(() => caches.has('finch-qwen25-4.1.0'))).toBe(false);
  } finally { await app.close(); }
});
