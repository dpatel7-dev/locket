'use strict';
// Bastion, locket's armadillo. A bastion is a fortress wall; armadillos carry theirs everywhere and
// curl into a ball when they need to: Bastion curls up when locket locks.
// Every letter is one pixel; '.' is see-through.

const BIG = [
  '...............................',
  '............kkkk.........k.....',
  '........kkkkabookkkk....kEk....',
  '......kkoobaaboobaabkk..kEEk...',
  '.....krroobaaboobaabyyk.kEEk...',
  '....krrroobaaboobaabyyykHHHkk..',
  '...krrrroobaaboobaabyyyyHHeHk..',
  '...krrrroobaaboobaabyyyyHHHHHkk',
  '..kTkkkkkkkkkkkkkkkkkkkkkHHHHHn',
  '.kTk.kHHk.kHHk..kHHk.kHHkkkkkkk',
  'kTk..kHHk.kHHk..kHHk.kHHk......',
  'tk....kk...kk....kk...kk.......',
];

// the second step of walking: legs the other way
const WALK = BIG.slice(0, 9).concat([
  '.kTk..kHHk.kHHk..kHHk.kHHkkkkkk',
  'kTk...kHHk.kHHk..kHHk..kHHk....',
  'tk.....kk...kk....kk....kk.....',
]);

const MINI = [
  '............k...',
  '...kkkkkkk.kEk..',
  '..kobabobykkEk..',
  '.krobabobyyHekk.',
  '.krobabobyyHHHk.',
  'kTkkkkkkkkkkHHHn',
  'tkkHHk.kHHkkkkkk',
  '...kk...kk......',
];

// curled up in a ball (locked)
const BALL = [
  '.....kkkk..k.',
  '...kkrbobkkEk',
  '..krrbobaykk.',
  '.krrobobayyk.',
  'krrrobabayyyk',
  'krrrobabayyyk',
  'krrrobabayyyk',
  'krrrobabayyyk',
  '.krrobobayyk.',
  '..krrbobayk..',
  'tkkkkrbobkk..',
  '.....kkkk....',
];

const INK = { k: '#3a2a22', y: '#ffd23f', a: '#ffae1a', o: '#ff8a1f', b: '#c4541a', r: '#f2541b', H: '#e8b89a', E: '#d48f72', e: '#3a2a22', n: '#3a2a22', t: '#c9885a', T: '#e0a07c' };
// at night the outline lifts, so Bastion doesn't vanish into a dark screen
const INK_NIGHT = { ...INK, k: '#6b5446', e: '#1a1310', n: '#1a1310' };

module.exports = { BIG, WALK, MINI, BALL, INK, INK_NIGHT, NAME: 'Bastion' };
