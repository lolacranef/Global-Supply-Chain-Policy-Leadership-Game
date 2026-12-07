import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geoNaturalEarth1 } from 'd3-geo';
import { MAP } from '../public/viz/map-data.js';
import { project } from '../public/viz/project.js';

test('client projection matches d3 for the generated map', () => {
  const d3p = geoNaturalEarth1().scale(MAP.scale).translate(MAP.translate);
  for (const pt of [[0, 0], [-98, 39], [104, 35], [26.5, -10.7], [-68.2, -23.5], [138, 36.5], [170, -45]]) {
    const [x1, y1] = project(pt);
    const [x2, y2] = d3p(pt);
    assert.ok(Math.abs(x1 - x2) < 0.01 && Math.abs(y1 - y2) < 0.01, `${pt}`);
  }
});
