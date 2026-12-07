// Leader registry. Add a leader by creating a file next to this one and listing it here.
import trump from './trump.js';
import xi from './xi.js';
import vonDerLeyen from './von-der-leyen.js';
import carney from './carney.js';
import sheinbaum from './sheinbaum.js';
import modi from './modi.js';
import takaichi from './takaichi.js';

export const LEADERS = [trump, xi, vonDerLeyen, carney, sheinbaum, modi, takaichi];

export const getLeader = (id) => LEADERS.find((l) => l.id === id);
