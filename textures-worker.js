// Makes the surface maps away from the page, so nothing freezes while they are built.
import { makeSurfaceData } from './textures.js';
onmessage = ({ data: size }) => {
  const maps = makeSurfaceData(size);
  postMessage(maps, [maps.buffer]);
};
