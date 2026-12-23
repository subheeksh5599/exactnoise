// A saved sound is only its settings, so the whole card fits in the link itself.
// It sits after the # and is never sent to a server.
import { sanitize, RANGES } from './engine.js';
import { CAUSES, NOISES, cleanHazards } from './catalog.js';

const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

export function encode(card) {
  const p = card.params, k = Object.keys(RANGES).map((x) => +p[x].toPrecision(4));
  return b64(JSON.stringify([1, card.noise, k, card.speed, card.text, card.causes, card.answer || '', card.picks, card.hazards || [], card.source || '']));
}

export function decode(str) {
  if (str.length > 4000) throw new Error('link too long');
  const [v, noise, k, speed, text, causes, answer, picks, hazards, source] = JSON.parse(unb64(str));
  if (v !== 1 || !Object.hasOwn(NOISES, noise)) throw new Error('unknown card');
  const params = { ...NOISES[noise] };
  Object.keys(RANGES).forEach((x, i) => { params[x] = k[i]; });
  return {
    noise, params: sanitize(params), speed: Math.min(130, Math.max(5, Number(speed) || 40)),
    text: String(text).slice(0, 300), answer: String(answer).slice(0, 170),
    causes: (Array.isArray(causes) ? causes : []).filter((c) => Object.hasOwn(CAUSES, c)).slice(0, 3),
    hazards: cleanHazards(hazards), source: ['ai', 'keywords'].includes(source) ? source : '',
    picks: Math.min(99, Math.max(0, Math.round(Number(picks) || 0))),
  };
}
