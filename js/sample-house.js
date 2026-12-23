// Made-up house for desktop testing. Three connected rooms with 12 cm walls. Not anyone's real home.
import { addDoorway, addFurniture, addHazard, emptyHouse, setBack, setRoom } from './house.js';

export function sampleHouse() {
  const h = emptyHouse();
  const living = setRoom(h, [[-2.5, -2], [2.5, -2], [2.5, 2], [-2.5, 2]]);
  living.name = 'Living room';
  addDoorway(h, living, [2.5, -0.45], [2.5, 0.45]);
  const hall = setRoom(h, [[2.62, -2], [4.02, -2], [4.02, 4.5], [2.62, 4.5]]);
  hall.name = 'Hallway';
  addDoorway(h, hall, [4.02, 2.2], [4.02, 3.05]);
  // L-shaped bedroom
  const bed = setRoom(h, [[4.14, 0.6], [8.1, 0.6], [8.1, 4.5], [5.6, 4.5], [5.6, 3.6], [4.14, 3.6]]);
  bed.name = 'Bedroom';
  const top = (y, ...p) => p.map(([x, z]) => [x, y, z]);
  addFurniture(h, living, top(0.45, [-2.45, -0.9], [-1.6, 1.1]), 'couch');
  setBack(h.furniture[0], [-2.25, 0.85, 0.1]);
  addFurniture(h, living, top(0.74, [0.3, 1.0], [1.7, 1.0], [1.7, 1.8]), 'table');
  addFurniture(h, bed, top(0.55, [6.1, 1.4], [8.05, 1.4], [8.05, 2.95], [6.1, 2.95]), 'bed');
  addFurniture(h, bed, top(1.8, [4.2, 0.65], [5.2, 1.2]), 'other');
  addHazard(h, hall, top(0, [2.62, -2], [4.02, -1.1]), 'stairs');
  return h;
}
