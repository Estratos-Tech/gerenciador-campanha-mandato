import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/biblioteca-2-tokens.css', import.meta.url), 'utf8');
const split = css.indexOf('html.dark');
const tokens = section => Object.fromEntries([...section.matchAll(/--(b2-[\w-]+):\s*([^;]+);/g)].map(match => [match[1], match[2].trim()]));
const rgb = hex => {
  const value = hex.slice(1);
  const full = value.length === 3 ? [...value].map(character => character.repeat(2)).join('') : value;
  assert.equal(full.length, 6, `Cor opaca esperada: ${hex}`);
  return [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16) / 255);
};
const luminance = color => color.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (foreground, background) => {
  const [low, high] = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};

// Bound each radial overlay by transparent/maximum opacity over both linear
// endpoints. This is conservative even when radial maxima do not overlap.
function surfaceBounds(value) {
  let bounds = [...value.matchAll(/#[\da-f]{3,6}\b/gi)].map(match => rgb(match[0]));
  assert.ok(bounds.length, `Superfície sem cor de base: ${value}`);
  const overlays = [...value.matchAll(/rgb\((\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\)/g)].map(match => ({ color: match.slice(1, 4).map(Number).map(channel => channel / 255), opacity: Number(match[4]) }));
  for (const overlay of overlays.reverse()) bounds = bounds.flatMap(base => [base, base.map((value, index) => overlay.color[index] * overlay.opacity + value * (1 - overlay.opacity))]);
  return bounds;
}

for (const [theme, section] of [['claro', css.slice(0, split)], ['escuro', css.slice(split)]]) {
  test(`texto, ajuda, links e ação B2 mantêm contraste no tema ${theme}`, () => {
    const palette = tokens(section);
    const surfaces = ['page-surface', 'parent', 'child', 'control', 'inset'].flatMap(name => surfaceBounds(palette[`b2-${name}`]));
    for (const name of ['ink', 'helper', 'link', 'critical', 'success', 'warning']) {
      const minimum = Math.min(...surfaces.map(background => contrast(rgb(palette[`b2-${name}`]), background)));
      assert.ok(minimum >= 4.5, `${name}: ${minimum.toFixed(3)}:1`);
    }
    assert.ok(contrast(rgb(palette['b2-action-ink']), rgb(palette['b2-action'])) >= 4.5);
    for (const name of ['control-edge', 'focus']) {
      const minimum = Math.min(...surfaces.map(background => contrast(rgb(palette[`b2-${name}`]), background)));
      assert.ok(minimum >= 3, `${name}: ${minimum.toFixed(3)}:1`);
    }
  });
}
