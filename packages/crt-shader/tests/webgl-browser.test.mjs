import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {chromium, firefox, webkit} from 'playwright';

test('borrowed WebGL pipeline preserves pixels, stage invalidation, state and ownership', async () => {
  const bundle = await build({entryPoints:[new URL('./webgl-fixture.js', import.meta.url).pathname],bundle:true,write:false,format:'esm'});
  const name = process.env.CRT_TEST_BROWSER || 'chromium';
  const browser = await {chromium, firefox, webkit}[name].launch({headless:true,...(name==='chromium'?{channel:process.env.CRT_TEST_BROWSER_CHANNEL || 'chrome'}:{})});
  try {
    for (const fallback of [false, true]) {
      const page = await browser.newPage();
      await page.setContent('<html><body></body></html>');
      if (fallback) await page.evaluate(() => {
        const getExtension = WebGL2RenderingContext.prototype.getExtension;
        WebGL2RenderingContext.prototype.getExtension = function(name) {
          return name === 'EXT_color_buffer_float' ? null : getExtension.call(this, name);
        };
      });
      await page.addScriptTag({content:bundle.outputFiles[0].text,type:'module'});
      await page.waitForFunction(() => window.verify);
      const result = await page.evaluate(() => window.verify());
      assert(result.drawCalls > 0);
      console.log(JSON.stringify({browser:name,fallback,...result}));
      await page.evaluate(() => { window.oracleFault = true; });
      await assert.rejects(page.evaluate(() => window.verify()), /original shader parity: image=false, GPU=false/);
      await page.close();
    }
  } finally { await browser.close(); }
});
