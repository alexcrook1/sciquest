import crypto from 'node:crypto';
import { biology } from '../data/biology.js';
import { chemistry } from '../data/chemistry.js';
import { physics } from '../data/physics.js';
import { moreBiology } from '../data/more-biology.js';
import { moreChemistry } from '../data/more-chemistry.js';
import { morePhysics } from '../data/more-physics.js';

// AQA GCSE Combined Science: Trilogy (8464) topic list.
export const TOPICS = [
  ['B1', 'Biology', 'Cell biology'],
  ['B2', 'Biology', 'Organisation'],
  ['B3', 'Biology', 'Infection and response'],
  ['B4', 'Biology', 'Bioenergetics'],
  ['B5', 'Biology', 'Homeostasis and response'],
  ['B6', 'Biology', 'Inheritance, variation and evolution'],
  ['B7', 'Biology', 'Ecology'],
  ['C1', 'Chemistry', 'Atomic structure and the periodic table'],
  ['C2', 'Chemistry', 'Bonding, structure and properties of matter'],
  ['C3', 'Chemistry', 'Quantitative chemistry'],
  ['C4', 'Chemistry', 'Chemical changes'],
  ['C5', 'Chemistry', 'Energy changes'],
  ['C6', 'Chemistry', 'The rate and extent of chemical change'],
  ['C7', 'Chemistry', 'Organic chemistry'],
  ['C8', 'Chemistry', 'Chemical analysis'],
  ['C9', 'Chemistry', 'Chemistry of the atmosphere'],
  ['C10', 'Chemistry', 'Using resources'],
  ['P1', 'Physics', 'Energy'],
  ['P2', 'Physics', 'Electricity'],
  ['P3', 'Physics', 'Particle model of matter'],
  ['P4', 'Physics', 'Atomic structure'],
  ['P5', 'Physics', 'Forces'],
  ['P6', 'Physics', 'Waves'],
  ['P7', 'Physics', 'Magnetism and electromagnetism'],
].map(([code, subject, name]) => ({ code, subject, name }));

export const TOPIC_BY_CODE = new Map(TOPICS.map((t) => [t.code, t]));

const raw = {};
for (const set of [biology, chemistry, physics]) Object.assign(raw, set);
for (const set of [moreBiology, moreChemistry, morePhysics]) for (const k of Object.keys(set)) raw[k] = [...(raw[k] || []), ...set[k]];

export const QUESTIONS = [];
for (const t of TOPICS) {
  for (const [q, correct, w1, w2, w3, explanation] of raw[t.code] || []) {
    const id = 'q' + crypto.createHash('md5').update(t.code + '|' + q).digest('hex').slice(0, 8);
    QUESTIONS.push({ id, topic: t.code, q, options: [correct, w1, w2, w3], explanation });
  }
}
export const Q_BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
