// Canvas-drawn textures so the project ships no image files.
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  return t;
}

/** Octagonal rooftop with a compass rose. */
export function makeTowerTop() {
  const S = 512;
  const [c, g] = canvas(S, S);
  const m = S / 2;
  g.fillStyle = '#968898';
  g.fillRect(0, 0, S, S);
  // plates
  g.strokeStyle = 'rgba(20,16,30,0.55)';
  g.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    g.beginPath();
    g.moveTo(m, m);
    g.lineTo(m + Math.cos(a) * S, m + Math.sin(a) * S);
    g.stroke();
  }
  // rays
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const long = i % 2 === 0;
    const len = long ? m * 0.92 : m * 0.62;
    const w = long ? 0.14 : 0.1;
    g.beginPath();
    g.moveTo(m, m);
    g.lineTo(m + Math.cos(a - w) * m * 0.35, m + Math.sin(a - w) * m * 0.35);
    g.lineTo(m + Math.cos(a) * len, m + Math.sin(a) * len);
    g.lineTo(m + Math.cos(a + w) * m * 0.35, m + Math.sin(a + w) * m * 0.35);
    g.closePath();
    g.fillStyle = long ? '#d8a060' : '#a07068';
    g.fill();
  }
  // rings
  const ring = (r, w, col) => {
    g.beginPath();
    g.arc(m, m, r, 0, Math.PI * 2);
    g.lineWidth = w;
    g.strokeStyle = col;
    g.stroke();
  };
  g.beginPath();
  g.arc(m, m, m * 0.42, 0, Math.PI * 2);
  g.fillStyle = '#6e6a8a';
  g.fill();
  ring(m * 0.42, 10, '#a86a5a');
  ring(m * 0.33, 4, '#e8c890');
  ring(m * 0.22, 8, '#2a6a7a');
  ring(m * 0.12, 3, '#e8c890');
  // hatches
  g.fillStyle = '#d8c8a8';
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate(m, m);
    g.rotate((i / 4) * Math.PI * 2 + Math.PI / 4);
    g.fillRect(-8, -m * 0.38, 16, 34);
    g.restore();
  }
  // outer bolts
  g.fillStyle = '#e8c890';
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    g.beginPath();
    g.arc(m + Math.cos(a) * m * 0.95, m + Math.sin(a) * m * 0.95, 3, 0, Math.PI * 2);
    g.fill();
  }
  return toTexture(c);
}

/** Navy panels with light seams for the tower shaft. */
export function makeTowerSide() {
  const [c, g] = canvas(64, 64);
  g.fillStyle = '#2c2a54';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#3c3a70';
  g.fillRect(8, 0, 20, 64);
  g.fillStyle = '#c86a4a';
  g.fillRect(44, 0, 4, 64);
  g.fillStyle = 'rgba(255,220,170,0.5)';
  g.fillRect(14, 20, 8, 12);
  g.fillStyle = '#1a1838';
  g.fillRect(0, 60, 64, 4);
  return toTexture(c, true);
}
