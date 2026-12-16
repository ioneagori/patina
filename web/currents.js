// Original browser implementation inspired by Index Open Source C013
// (inconvergent/sand-spline) and C058 (anvaka/fieldplay).
const tau = 2 * Math.PI;

// Uniform cubic B-spline. Reusing the same knots for adjacent sections
// keeps the slope and curvature continuous across the whole sweep.
function spline(points, x) {
  const pos = x * (points.length - 3);
  const i = Math.min(points.length - 4, Math.floor(pos));
  const u = pos - i, v = 1 - u;
  return (v ** 3 * points[i] + (4 - 6*u*u + 3*u*u*u) * points[i + 1] +
    (4 - 6*v*v + 3*v*v*v) * points[i + 2] + u ** 3 * points[i + 3]) / 6;
}

export class SandPaths {
  constructor() {
    this.top = new Float32Array(10);
    this.bottom = new Float32Array(10);
  }

  update(art) {
    const {phase, design, bands, bass, mid, high} = art;
    const time = phase * .69 + design.phase;
    for (let i = 0; i < this.top.length; i++) {
      const x = (i - 1) / (this.top.length - 3);
      const strength = bands[Math.round(Math.max(0, Math.min(1, x)) * (bands.length - 1))];
      const envelope = .45 + .55 * Math.sin(Math.PI * x);
      const drift = art.flow(i * .63, time * .29, 3);
      const swell = Math.sin(x * tau * design.frequency - time);
      const crossing = Math.cos(x * tau * 1.35 + time * .81);
      this.top[i] = .07 + envelope * (.36 + (.25 + bass * .1) * swell + .11 * drift + strength * .08);
      this.bottom[i] = .04 + envelope * (.22 + (.23 + mid * .09) * crossing - .08 * drift + high * .04);
    }
  }

  sample(x) {
    this.a = spline(this.top, x);
    this.b = spline(this.bottom, x);
  }
}

const cols = 40, rows = 20;

// Sample nearby currents on a small grid. Each patch of grains follows
// the same local flow, with a distinct response to it per particle.
export class Current {
  constructor() {
    this.x = new Float32Array((cols + 1) * (rows + 1));
    this.y = new Float32Array(this.x.length);
  }

  velocity(x, y, t, dx, dy) {
    // Crossed shears create curls. A restoring force limits displacement
    // so an extended sound never carries the whole pattern off the canvas.
    this.vx = this.strength * Math.sin(11 * (y + dy) + 4*x - t) - 1.75 * dx;
    this.vy = this.strength * Math.cos(13 * (x + dx) - 3*y + .77*t) - 1.75 * dy;
  }

  advance(art, dt) {
    const time = this.lastPhase ?? art.phase;
    const phaseStep = art.phase - time;
    this.lastPhase = art.phase;
    const startTime = time + art.design.phase;
    this.strength = art.lift * (.024 + .029 * art.mid + .018 * art.high);
    // Fourth-order Runge-Kutta advection, independent of screen resolution.
    const half = dt / 2;
    for (let i = 0; i < this.x.length; i++) {
      const x = (i % (cols + 1)) / cols;
      const y = Math.floor(i / (cols + 1)) / rows;
      const dx = this.x[i], dy = this.y[i];
      this.velocity(x,y,startTime,dx,dy);
      const ax = this.vx, ay = this.vy;
      this.velocity(x,y,startTime + phaseStep / 2,dx + half*ax,dy + half*ay);
      const bx = this.vx, by = this.vy;
      this.velocity(x,y,startTime + phaseStep / 2,dx + half*bx,dy + half*by);
      const cx = this.vx, cy = this.vy;
      this.velocity(x,y,startTime + phaseStep,dx + dt*cx,dy + dt*cy);
      this.x[i] += dt * (ax + 2*bx + 2*cx + this.vx) / 6;
      this.y[i] += dt * (ay + 2*by + 2*cy + this.vy) / 6;
    }
  }

  sample(u, v) {
    const x = u * cols, y = v * rows;
    const i = Math.min(cols - 1, Math.floor(x)), j = Math.min(rows - 1, Math.floor(y));
    const start = j * (cols + 1) + i;
    const end = start + cols + 1;
    const fx = x - i, fy = y - j;
    const a = (1-fx)*(1-fy), b = fx*(1-fy), c = (1-fx)*fy, d = fx*fy;
    this.dx = a*this.x[start] + b*this.x[start+1] + c*this.x[end] + d*this.x[end+1];
    this.dy = a*this.y[start] + b*this.y[start+1] + c*this.y[end] + d*this.y[end+1];
  }
}
