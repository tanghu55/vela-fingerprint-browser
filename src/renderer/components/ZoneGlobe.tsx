import { useEffect, useRef } from 'react';
import { zoneCenters } from '../lib/zoneCenters';
import landMask from '../assets/land.png';

const rad = Math.PI / 180;
const turn = Math.PI * 2;
type Point = [number, number, number];

function sphere(latitude: number, longitude: number): Point {
  const lat = latitude * rad;
  const lon = longitude * rad;
  return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
}

// Sample the bundled Natural Earth 1:110m land mask at roughly equal distances.
// No map service, network connection or device location is needed.
async function sampleLand() {
  const image = new Image();
  image.src = landMask;
  await image.decode();
  const surface = document.createElement('canvas');
  const width = surface.width = image.naturalWidth;
  const height = surface.height = image.naturalHeight;
  const ctx = surface.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const points: Point[] = [];
  for (let lat = -89; lat < 90; lat += 1.22) {
    const row = Math.floor((90 - lat) * height / 180);
    for (let lon = -180; lon < 180; lon += 1.22 / Math.cos(lat * rad)) {
      const column = Math.floor((lon + 180) * width / 360);
      if (pixels[(row * width + column) * 4]) points.push(sphere(lat, lon));
    }
  }
  return points;
}

let land: Promise<Point[]> | undefined;
const grid: Point[][] = [];
for (let lon = 0; lon < 360; lon += 20) {
  grid.push(Array.from({ length: 91 }, (_, i) => sphere(i * 2 - 90, lon)));
}
for (let lat = -80; lat <= 80; lat += 20) {
  grid.push(Array.from({ length: 181 }, (_, i) => sphere(lat, i * 2)));
}

function draw(ctx: CanvasRenderingContext2D, points: Point[], lat: number, lon: number,
              marker: Point | undefined, light: boolean) {
  const a = Math.sin(lon), b = Math.cos(lon), c = Math.sin(lat), d = Math.cos(lat);
  function project([x, y, z]: Point): Point {
    const depth = x * a + z * b;
    return [(x * b - z * a) * 150, (depth * c - y * d) * 150, depth * d + y * c];
  }

  ctx.setTransform(2, 0, 0, 2, 360, 360);
  ctx.clearRect(-180, -180, 360, 360);
  const ocean = ctx.createRadialGradient(-25, 30, 12, 0, 0, 151);
  ocean.addColorStop(0, light ? '#f3f8fc' : '#0a101c');
  ocean.addColorStop(.84, light ? '#dcecf3' : '#102737');
  ocean.addColorStop(1, light ? '#c5e6e5' : '#275166');
  ctx.beginPath();
  ctx.arc(0, 0, 150, 0, turn);
  ctx.fillStyle = ocean;
  ctx.fill();
  ctx.lineWidth = .8;
  ctx.strokeStyle = light ? '#387e9745' : '#97fbea85';
  ctx.stroke();

  ctx.strokeStyle = light ? '#37668b26' : '#90b9df2a';
  ctx.lineWidth = .6;
  ctx.beginPath();
  for (const line of grid) {
    let connected = false;
    for (const p of line) {
      const [x, y, z] = project(p);
      if (z > 0) {
        if (connected) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      connected = z > 0;
    }
  }
  ctx.stroke();

  const dots = ctx.createLinearGradient(-100, -100, 70, 115);
  dots.addColorStop(0, light ? '#126561' : '#adffda');
  dots.addColorStop(.55, light ? '#248796' : '#59c9bc');
  dots.addColorStop(1, light ? '#7599c0' : '#34749d');
  ctx.fillStyle = dots;
  ctx.beginPath();
  for (const p of points) {
    const [x, y, z] = project(p);
    if (z < .04) continue;
    const radius = .46 + .64 * z;
    ctx.moveTo(x + radius, y);
    ctx.arc(x, y, radius, 0, turn);
  }
  ctx.fill();
  if (!marker) return;
  const [x, y, z] = project(marker);
  if (z <= 0) return;
  const ink = light ? '#086047' : '#c1ff74';
  const halo = ctx.createRadialGradient(x, y, 1, x, y, 32);
  halo.addColorStop(0, ink + 'cf');
  halo.addColorStop(1, ink + '00');
  ctx.fillStyle = halo;
  ctx.fillRect(x - 32, y - 32, 64, 64);
  for (const size of [17, 10, 4]) {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, turn);
    ctx.strokeStyle = ink + (size === 17 ? '70' : 'ee');
    ctx.lineWidth = 1.2;
    ctx.stroke();
    if (size === 4) {
      ctx.fillStyle = light ? ink : '#fff';
      ctx.fill();
    }
  }
}

export function ZoneGlobe({ zone, light }: { zone: string; light: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef<[number, number] | null>(null);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const center = zoneCenters[zone];
    const marker = center && sphere(...center);
    const latitude = (center?.[0] ?? 24) * rad * .72;
    const longitude = ((center?.[1] ?? 0) + 12) * rad;
    const [lat, lon] = camera.current ?? [latitude, longitude];
    const delta = Math.atan2(Math.sin(longitude - lon), Math.cos(longitude - lon));
    const animate = camera.current && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let stopped = false;
    let frame = 0;
    land ??= sampleLand().catch(() => []);
    void land.then(points => {
      const start = performance.now();
      function paint(now: number) {
        if (stopped || !ctx) return;
        const t = animate ? Math.min(1, Math.max(0, now - start) / 460) : 1;
        const fraction = t * t * (3 - 2 * t);
        camera.current = [lat + (latitude - lat) * fraction, lon + delta * fraction];
        draw(ctx, points, ...camera.current, marker, light);
        if (t < 1) frame = requestAnimationFrame(paint);
      }
      paint(start);
    });
    return () => { stopped = true; cancelAnimationFrame(frame); };
  }, [zone, light]);

  return <canvas ref={canvas} className="zone-globe" width={720} height={720} aria-hidden="true" />;
}
