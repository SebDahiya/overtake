// Starts the installed Chrome for the picture and speed scripts.
// GPU=low asks for the integrated graphics, GPU=high for the separate card. The default is low,
// because that is the target. Windows may ignore the wish, so always print gpuName() next to a time.
import { createServer } from 'node:net';
import { chromium } from 'playwright';

const WISH = { low: '--force_low_power_gpu', high: '--force_high_performance_gpu' };
// Only one script may use the graphics card at a time, or the times are wrong. An open port is the lock:
// Windows frees it by itself when a script ends or crashes.
const hold = () => new Promise((yes, no) => { const s = createServer(); s.once('error', no); s.listen({ port: 47391, host: '127.0.0.1', exclusive: true }, () => { s.unref(); yes(s); }); });
async function lock(minutes = 8) {
  for (let i = 0; ; i++) {
    try { return await hold(); } catch (e) {
      if (e.code !== 'EADDRINUSE' || i > minutes * 60) throw e;
      if (i === 0) console.log('Waiting for another script to finish with the graphics card.');
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
export async function launch() {
  const held = await lock();
  try {
    const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', WISH[process.env.GPU] ?? WISH.low] });
    browser.on('disconnected', () => held.close());
    return browser;
  } catch (e) { held.close(); throw e; }
}
export const gpuName = (page) => page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), info = gl?.getExtension('WEBGL_debug_renderer_info');
  return gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'no WebGL 2';
});
