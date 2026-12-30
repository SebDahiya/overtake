// Starts the installed Chrome for the picture and speed scripts.
// GPU=low asks for the integrated graphics, GPU=high for the separate card. The default is low,
// because that is the target. Windows may ignore the wish, so always print gpuName() next to a time.
import { chromium } from 'playwright';

const WISH = { low: '--force_low_power_gpu', high: '--force_high_performance_gpu' };
export const launch = () => chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', WISH[process.env.GPU] ?? WISH.low],
});
export const gpuName = (page) => page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), info = gl?.getExtension('WEBGL_debug_renderer_info');
  return gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'no WebGL 2';
});
