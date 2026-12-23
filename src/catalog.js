// Everything the AI is allowed to choose from. It picks ids; it never writes a
// cause, a safety warning or a raw sound setting of its own.
import { PRESETS, RANGES, sanitize } from './engine.js';
import { toUnit, fromUnit, KNOBS } from './match.js';

const n = (label, family, material, coupling, v, extra = {}) => {
  const [rate, pitch, ring, bright, rough, uneven] = v;
  return { label, family, material, coupling, refSpeed: 40, rate, pitch, ring, bright, rough, uneven, pattern: [1], room: 0.12, ...extra };
};

export const NOISES = {
  cvClick: PRESETS.cvClick,
  brakeSqueal: PRESETS.brakeSqueal,
  pipeBang: PRESETS.pipeBang,
  brakeGrind: n('Grinding when braking', 'grind', 'metal', 'wheel', [4, 900, 0.1, 0.7, 0.8, 0.45]),
  wheelHum: n('Hum that rises with speed', 'hum', 'metal', 'wheel', [5, 120, 0.1, 0.45, 0.4, 0.4]),
  beltSqueal: n('Belt squeal', 'squeal', 'metal', 'engine', [9, 1500, 0.1, 0.8, 0.5, 0.5]),
  engineKnock: n('Knocking from the engine', 'impact', 'box', 'engine', [11, 420, 0.05, 0.5, 0.5, 0.2]),
  engineTick: n('Light ticking from the engine', 'impact', 'metal', 'engine', [13, 2600, 0.012, 0.6, 0.35, 0.12]),
  suspensionClunk: n('Clunk over bumps', 'impact', 'box', 'none', [0.8, 130, 0.12, 0.6, 0.7, 0.5], { room: 0.3 }),
  looseRattle: n('Loose metal rattle', 'impact', 'metal', 'engine', [18, 1900, 0.03, 0.8, 0.7, 0.9]),
  airHiss: n('Hiss of escaping air', 'hiss', 'metal', 'none', [1, 4200, 0.1, 0.6, 0.9, 0.2]),
  fridgeBuzz: n('Buzzing fridge or appliance', 'hum', 'metal', 'none', [2, 100, 0.1, 0.8, 0.2, 0.1]),
  fanScrape: n('Fan blade scraping', 'grind', 'metal', 'none', [6, 1600, 0.1, 0.5, 0.5, 0.8]),
  drumThump: n('Thump each time a drum turns', 'impact', 'box', 'none', [1.4, 75, 0.16, 0.85, 0.45, 0.15], { room: 0.3 }),
  dripTap: n('Dripping or tapping', 'impact', 'pipe', 'none', [1.2, 900, 0.06, 0.4, 0.2, 0.25], { room: 0.35 }),
};

export const CAUSES = {
  cvJoint: ['Outer CV joint', 'Look for a split rubber boot and grease behind the wheel. Clicks on full lock.'],
  wheelBearing: ['Wheel bearing', 'Lift the wheel, spin it and feel for roughness or play.'],
  brakePads: ['Worn brake pads', 'Measure pad thickness and check the wear indicator.'],
  brakeDebris: ['Rust or grit on the disc', 'Inspect the disc face and dust shield. May clear after a few stops.'],
  belt: ['Drive belt or tensioner', 'Check belt condition and tension, worst on a cold start.'],
  engineBearing: ['Engine bearing or piston wear', 'Check oil level and pressure before running the engine again.'],
  valvetrain: ['Valve lifter or injector tick', 'Check oil level. Compare cold and warm.'],
  heatShield: ['Loose heat shield or bracket', 'Tap the exhaust shields when cold and listen for the same rattle.'],
  exhaustLeak: ['Exhaust leak', 'Check joints and the manifold for soot marks.'],
  swayLink: ['Sway bar link, bush or strut mount', 'Push down each corner and check joints for play.'],
  tyres: ['Uneven tyre wear or a stone in the tread', 'Inspect the tread all the way round.'],
  vacuumLeak: ['Air or vacuum hose leak', 'Check hoses and clamps with the engine idling.'],
  waterHammer: ['Water hammer', 'Check pipe clips and arrestors near quick-closing valves.'],
  pipeExpansion: ['Pipe rubbing as it heats or cools', 'Check where pipes pass through joists.'],
  compressor: ['Compressor or its mounts', 'Check the unit is level and nothing touches the wall.'],
  fanBlocked: ['Fan hitting ice, dust or a wire', 'Unplug first, then check the blade turns freely.'],
  drumBearing: ['Drum bearing or uneven load', 'Turn the drum by hand when empty and feel for roughness.'],
  transformer: ['Mains hum from a transformer or ballast', 'Note if it stops when that device is switched off.'],
};

export const LIKELY = {
  cvClick: ['cvJoint', 'tyres'], brakeSqueal: ['brakePads', 'brakeDebris'], pipeBang: ['waterHammer', 'pipeExpansion'],
  brakeGrind: ['brakePads', 'brakeDebris'], wheelHum: ['wheelBearing', 'tyres'], beltSqueal: ['belt'],
  engineKnock: ['engineBearing', 'exhaustLeak'], engineTick: ['valvetrain', 'exhaustLeak'], suspensionClunk: ['swayLink'],
  looseRattle: ['heatShield'], airHiss: ['vacuumLeak'], fridgeBuzz: ['compressor', 'transformer'], fanScrape: ['fanBlocked'],
  drumThump: ['drumBearing'], dripTap: ['pipeExpansion', 'waterHammer'],
};

// Fixed warnings. The matched noise raises brakes and engine. The words raise gas and
// burning, and the AI may flag those two in any language. Nothing can lower a warning.
const HAZARDS = {
  gas: { urgent: true, say: 'If you smell gas, do not touch switches. Leave the building and call your gas emergency line from outside.',
    words: /gas (smell|leak|pipe|line)|smell(s|ing)? (of |like )?gas|rotten egg|gas ki (smell|badboo|boo)|olor a gas|huele a gas|odeur de gaz|गैस/i },
  burning: { urgent: true, say: 'Burning smells, smoke or sparks: switch it off at the mains or stop the car, and get it checked before using it again.',
    words: /burning|burnt|smok(e|ing)|spark|arcing|scorch|jalne|jal raha|dhua|chingari|quemad|humo|chispa|fumée|brûl|जल(ने|ा|ी)|धुआ|धुएं|चिंगारी/i },
  brakes: { noise: 'brakeGrind', say: 'Grinding brakes can mean metal on metal. Do not drive it until the brakes have been inspected.' },
  engine: { noise: 'engineKnock', say: 'A deep engine knock can mean the engine is failing. Stop the engine and check the oil before driving.' },
};
export const cleanHazards = (ids) => [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => Object.hasOwn(HAZARDS, id) && HAZARDS[id].urgent);
export const warnings = (text, noise, flagged = []) => Object.entries(HAZARDS)
  .filter(([id, h]) => h.noise === (noise ?? null) || h.words?.test(text || '') || cleanHazards(flagged).includes(id))
  .map(([id, h]) => ({ id, urgent: !!h.urgent, say: h.say }));

const CLICK = 'click|clack|tick|pop|khat|khad|tak[ -]?tak|खट|टक|खड़', TURN = 'turn|corner|steer|mod[ti]|mudt|मोड़|मुड़';
const SQUEAL = 'squeal|squeak|screech|whine|high|chee|ch[iu]n|ची|चीं|चूं', BRAKE = 'brak|brek|ब्रेक', GRIND = 'grind|scrap|metal on metal|ghis|kharr|घिस|खर्र|रगड़';
const BANG = 'bang|knock|thud|hammer|thump|dhak|dham|thak|धक|धम|ठक', WATER = 'wall|pipe|tap |tap$|water|flush|deewar|paani|nal |पाइप|दीवार|पानी|नल';
const DRUM = 'washer|washing|dryer|drum|spin|वॉशिंग|मशीन';
const both = (a, b) => new RegExp(`(${a}).*(${b})|(${b}).*(${a})`, 'i'), any = (a) => new RegExp(a, 'i');
const WORDS = [
  ['brakeGrind', both(GRIND, BRAKE)], ['brakeSqueal', both(SQUEAL, BRAKE)], ['cvClick', both(CLICK, TURN)],
  ['pipeBang', both(BANG, WATER)], ['drumThump', both(BANG, DRUM)], ['beltSqueal', both(SQUEAL, 'belt|engine|start|bonnet|hood|इंजन')],
  ['engineKnock', both(BANG, 'engine|accelerat|इंजन')], ['engineTick', both(CLICK, 'engine|idl|bonnet|hood|इंजन')],
  ['fanScrape', any('fan|blade|pankha|पंखा')], ['fridgeBuzz', any('fridge|freezer|buzz|transformer|appliance|फ्रिज|भन')],
  ['suspensionClunk', any('bump|clunk|pothole|suspension|speed ?breaker|gadd[ae]|गड्ढ')], ['looseRattle', any('rattl|loose|jingl|jhan|khan[ -]?khan|झन|खनखन')],
  ['airHiss', any('hiss|air leak|leaking air|sss|फुस|सीं')], ['wheelHum', any('hum|drone|roar|whir|growl|goonj|ghoo|गूंज|घूं')],
  ['dripTap', any('drip|tip[ -]?tip|टप')], ['brakeGrind', any(GRIND)], ['beltSqueal', any('belt|squeal|squeak|screech|chirp|chee|चीं')],
  ['drumThump', any('thump|thud|dhak|धक|धम')], ['engineKnock', any('knock')], ['cvClick', any(CLICK)], ['pipeBang', any(BANG)],
];
// Used when no AI key is set or the model fails. Returns null if nothing matches.
export function byKeywords(text) {
  const hit = WORDS.find(([, re]) => re.test(text));
  return hit ? { noise: hit[0], adjust: {}, causes: LIKELY[hit[0]], question: null, source: 'keywords' } : null;
}

// adjust: -2..2 per knob, each step is 8% of that knob's full range.
export function applyAdjust(params, adjust = {}) {
  const out = { ...params };
  for (const k of KNOBS) {
    const a = Number(adjust?.[k]);
    if (Number.isFinite(a) && a) out[k] = fromUnit(k, toUnit(k, out[k]) + Math.max(-2, Math.min(2, a)) * 0.08);
  }
  return sanitize(out);
}

const cleanAdjust = (a) => Object.fromEntries(Object.keys(RANGES).filter((k) => Number.isFinite(Number(a?.[k])) && Number(a[k])).map((k) => [k, Math.max(-2, Math.min(2, Number(a[k])))]));
const cleanCauses = (ids) => [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => Object.hasOwn(CAUSES, id)).slice(0, 3);
const cut = (s, len) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, len);

// The question may only ask when the noise happens. Anything that sends a person to
// touch, open or test something is dropped. English and Hindi words only, so the
// prompt forbids it too.
const HANDS = /\b(press|push|pull|touch|hold|grab|hit|shak|wiggl|open|remov|unplug|loosen|tighten)(e|es|s|ing|ed)?\b|\b(under the car|by hand|gloved?|dabao|dabane|chhune|haath|kholo|kholne|hilao)\b|दबा|छू|हाथ|खोल|हिला/i;
const NORMAL = /brake|pedal|brek|bump|pothole|accelerator|throttle|door|tap|faucet|ब्रेक|पेडल|दरवाज|नल/i; // everyday use, not a repair test
const handsOn = (t) => HANDS.test(t) && !NORMAL.test(t);

// Turns whatever the model returned into something safe, or throws.
export function checkReply(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('reply is not an object');
  const hazards = cleanHazards(raw.hazards);
  if (raw.noise === 'none') return { noise: null, hazards, source: 'ai' };
  if (!Object.hasOwn(NOISES, raw.noise)) throw new Error(`unknown noise: ${cut(raw.noise, 40)}`);
  const causes = cleanCauses(raw.causes);
  const opts = (raw.question?.options || []).slice(0, 3).map((o) => ({ label: cut(o?.label, 40), adjust: cleanAdjust(o?.adjust), causes: cleanCauses(o?.causes) })).filter((o) => o.label);
  const text = cut(raw.question?.text, 120);
  return {
    noise: raw.noise, hazards, adjust: cleanAdjust(raw.adjust), causes: causes.length ? causes : LIKELY[raw.noise],
    question: text && opts.length >= 2 && !opts.some((o) => handsOn(`${text} ${o.label}`)) ? { text, options: opts } : null, source: 'ai',
  };
}
