// Round mini-map: city blocks around the hero, turned so "ahead" is up.
const MAP_SCALE = 2.4; // metres per pixel in the pre-drawn city image
const VIEW_RADIUS_M = 260; // metres from centre to rim

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.image = null;
    this.half = 0;
  }

  setCity(layout) {
    const size = Math.ceil((layout.half * 2) / MAP_SCALE);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = '#33505a';
    g.fillRect(0, 0, size, size);
    const toPx = (v) => (v + layout.half) / MAP_SCALE;
    for (const b of layout.buildings) {
      const t = Math.min(1, b.h / 140);
      g.fillStyle = `rgb(${Math.round(118 + t * 90)}, ${Math.round(150 + t * 60)}, ${Math.round(150 + t * 40)})`;
      g.fillRect(toPx(b.x - b.w / 2), toPx(b.z - b.d / 2), b.w / MAP_SCALE, b.d / MAP_SCALE);
    }
    g.fillStyle = '#f2a33c';
    g.beginPath();
    g.arc(toPx(0), toPx(0), 12 / MAP_SCALE + 2, 0, Math.PI * 2);
    g.fill();
    this.image = c;
    this.half = layout.half;
  }

  draw(player, yaw, target) {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const R = W / 2;
    const k = R / VIEW_RADIUS_M; // canvas px per metre
    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.beginPath();
    ctx.arc(R, R, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#12262e';
    ctx.fillRect(0, 0, W, W);
    ctx.translate(R, R);
    ctx.rotate(yaw);
    if (this.image) {
      const s = MAP_SCALE * k;
      ctx.drawImage(this.image, -(player.pos.x + this.half) * k, -(player.pos.z + this.half) * k, this.image.width * s, this.image.height * s);
    }
    if (target) {
      let dx = (target.x - player.pos.x) * k;
      let dz = (target.z - player.pos.z) * k;
      const d = Math.hypot(dx, dz);
      if (d > R - 8) {
        dx *= (R - 8) / d;
        dz *= (R - 8) / d;
      }
      ctx.fillStyle = '#f2a33c';
      ctx.strokeStyle = '#0e1d24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(dx, dz, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // north marker
    ctx.fillStyle = '#eef4ee';
    ctx.font = '800 20px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.translate(0, -(R - 14));
    ctx.rotate(-yaw);
    ctx.fillText('N', 0, 0);
    ctx.restore();
    ctx.restore();

    // hero arrow (always pointing up = where the camera looks, turned by heading difference)
    ctx.save();
    ctx.translate(R, R);
    ctx.rotate(-(player.heading + Math.PI - yaw));
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(10, 11);
    ctx.lineTo(0, 5);
    ctx.lineTo(-10, 11);
    ctx.closePath();
    ctx.fillStyle = '#5fe8d6';
    ctx.strokeStyle = '#0e1d24';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
}
