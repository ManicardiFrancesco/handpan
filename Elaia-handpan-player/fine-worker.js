/* Prepares fine detail away from the page's own thread: one mesh, or one
 * strip of the normal map, per request. */
import { HandpanSurface } from './surface.mjs';
import { encodeNormals } from './normal-map.mjs';
import { MESHES, shellMesh } from './shell-mesh.mjs';

let surface = null;
onmessage = ({ data: { layout, mesh, side, size, area } }) => {
  if (layout) surface = new HandpanSurface(layout);
  if (mesh) {
    const { vertices, indices } = shellMesh(surface, MESHES.fine);
    postMessage({ vertices, indices }, [vertices.buffer, indices.buffer]);
  } else {
    const bytes = encodeNormals(surface, side, size, area);
    postMessage({ side, area, bytes }, [bytes.buffer]);
  }
};
