import { makeMesh } from './sculpture-mesh.js';

self.onmessage = ({data: plate}) => {
  const mesh = makeMesh(plate);
  self.postMessage({plate, mesh}, [mesh.vertices.buffer]);
};
