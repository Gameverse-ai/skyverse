// One texture holds every shop name, the taxi board and the taxi advert (white on black, used as a mask).
import * as THREE from 'three';

const COLS = 2;
const ROWS = 16;
const W = 512;
const H = 96;
const NAMES = [
  'LIVE JAZZ', 'OPTICS', 'CORNER DELI', 'VINYL & CO', 'NOODLE BAR', 'BOOKSHOP', 'GOLDEN SLICE', 'BARBER', 'STRINGS & KEYS', 'COFFEE',
  'FLORIST', 'ROOFTOP DINER', 'TAILOR', 'PHARMACY', 'BAKERY', 'CAMERA SHOP', 'HARDWARE', 'TEA HOUSE', 'SNEAKERS', 'LAUNDRY',
  'TOY SHOP', 'PIANO BAR', 'MARKET', 'HOT BAGELS', 'GALLERY', 'CYCLES', 'SHOE REPAIR', 'DUMPLINGS', 'ANTIQUES', 'NEWS',
];
const FONTS = ['900 62px "Arial Black", Arial', '700 64px Georgia', '700 66px "Trebuchet MS", Arial', '900 68px Impact, Arial', '700 60px "Courier New", monospace'];
export const SHOP_COUNT = NAMES.length;
export const SIGN_GRID = { cols: COLS, rows: ROWS };

const cell = (i) => {
  const c = i % COLS;
  const r = Math.floor(i / COLS);
  return [c / COLS, 1 - (r + 1) / ROWS, (c + 1) / COLS, 1 - r / ROWS];
};
export const SIGN_CELLS = { taxi: cell(30), ad: cell(31) };

export function makeSignAtlas() {
  const c = document.createElement('canvas');
  c.width = W * COLS;
  c.height = H * ROWS;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...NAMES, 'T A X I', 'SKYVERSE  LIVE'].forEach((name, i) => {
    g.font = FONTS[i % FONTS.length];
    g.fillText(name, ((i % COLS) + 0.5) * W, (Math.floor(i / COLS) + 0.53) * H, W * 0.88);
  });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}
