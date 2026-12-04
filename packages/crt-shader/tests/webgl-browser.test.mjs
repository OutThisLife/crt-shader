import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {chromium} from 'playwright';

test('borrowed WebGL pipeline preserves pixels, stage invalidation, state and ownership', async () => {
  const bundle = await build({entryPoints:[new URL('./webgl-fixture.js', import.meta.url).pathname],bundle:true,write:false,format:'esm'});
  const browser = await chromium.launch({headless:true,channel:process.env.CRT_TEST_BROWSER_CHANNEL || 'chrome'});
  try {
    const page = await browser.newPage();
    await page.setContent('<html><body></body></html>');
    await page.addScriptTag({content:bundle.outputFiles[0].text,type:'module'});
    await page.waitForFunction(() => window.verify);
    const result = await page.evaluate(() => window.verify());
    assert(result.drawCalls > 0);
    console.log(JSON.stringify(result));
  } finally { await browser.close(); }
});
