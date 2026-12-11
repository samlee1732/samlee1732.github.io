import { representativeLegPose } from './motor-purchase-model.js?v=20261211-leg-diagram';

const poses = new WeakMap();
const descriptions = {
  serial: '串联腿示意。髋关节和膝关节是主动关节，大腿和小腿依次连接到车轮。',
  'five-bar': '五连杆并联腿示意。两个主动关节固定在机身上，两条支链经各自的被动铰点汇合到同一车轮。',
};
const colors = {
  powered: '#8d3a72',
  passive: '#4b4358',
  thigh: '#665473',
  shin: '#387581',
  body: '#ded4e2',
  wheel: '#e4eaed',
  wheelOutline: '#70818b',
  text: '#514958',
};

function dot(context, point, radius, fill, outline) {
  context.beginPath();
  context.arc(point.x, point.y, radius, 0, 2 * Math.PI);
  context.fillStyle = fill;
  context.fill();
  if (outline) {
    context.strokeStyle = outline;
    context.lineWidth = 1.5;
    context.stroke();
  }
}

function link(context, from, to, color) {
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x, to.y);
  context.lineWidth = 4;
  context.lineCap = 'round';
  context.strokeStyle = color;
  context.stroke();
}

function paintLegend(context, width, y, fiveBar) {
  const labels = fiveBar ? ['主动关节', '被动铰点'] : ['主动关节'];
  context.font = '11px system-ui, "Microsoft YaHei", sans-serif';
  context.textBaseline = 'middle';
  const widths = labels.map(label => context.measureText(label).width + 15);
  const gap = 12;
  let x = (width - widths.reduce((sum, size) => sum + size, 0) - (labels.length - 1) * gap) / 2;
  labels.forEach((label, index) => {
    if (index === 0) dot(context, { x: x + 4, y }, 4, colors.powered);
    else dot(context, { x: x + 4, y }, 3.5, '#fff', colors.passive);
    context.fillStyle = colors.text;
    context.fillText(label, x + 12, y);
    x += widths[index] + gap;
  });
}

function paint(canvas, pose) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width < 64 || height < 72) return;
  const context = canvas.getContext('2d');
  if (!context) return;
  const density = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1));
  const pixelWidth = Math.round(width * density);
  const pixelHeight = Math.round(height * density);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  context.clearRect(0, 0, width, height);

  const points = [...pose.pivots, ...pose.knees, pose.wheel];
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y));
  const maxY = Math.max(...points.map(point => point.y));
  const wheelRadius = Math.min(17, width / 10, height / 8);
  const plotTop = 14;
  const plotBottom = height - 25 - wheelRadius;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const scale = Math.min(
    (width - 2 * (wheelRadius + 10)) / Math.max(spanX, 1e-6),
    (plotBottom - plotTop) / Math.max(spanY, 1e-6),
  );
  const project = ({ x, y }) => ({
    x: width / 2 + (x - (minX + maxX) / 2) * scale,
    y: (plotTop + plotBottom) / 2 + (y - (minY + maxY) / 2) * scale,
  });
  const pivots = pose.pivots.map(project);
  const knees = pose.knees.map(project);
  const wheel = project(pose.wheel);
  const fiveBar = pivots.length === 2;

  const frameLeft = Math.min(...pivots.map(point => point.x)) - 16;
  const frameRight = Math.max(...pivots.map(point => point.x)) + 16;
  context.fillStyle = colors.body;
  context.fillRect(frameLeft, pivots[0].y - 9, frameRight - frameLeft, 13);
  dot(context, wheel, wheelRadius, colors.wheel, colors.wheelOutline);
  dot(context, wheel, wheelRadius * 0.65, '#fff', colors.wheelOutline);
  pivots.forEach((pivot, index) => {
    link(context, pivot, knees[index], colors.thigh);
    link(context, knees[index], wheel, colors.shin);
  });
  const driveRadius = fiveBar ? Math.min(5.5, Math.abs(pivots[0].x - pivots[1].x) * 0.37) : 5.5;
  pivots.forEach(pivot => dot(context, pivot, driveRadius, colors.powered, '#fff'));
  knees.forEach(knee => {
    if (fiveBar) dot(context, knee, 4, '#fff', colors.passive);
    else dot(context, knee, driveRadius, colors.powered, '#fff');
  });
  dot(context, wheel, 3, colors.passive);
  paintLegend(context, width, height - 11, fiveBar);
}

const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(entries => {
  for (const { target } of entries) paint(target, poses.get(target));
}) : null;

export function renderLegDiagram(canvas, { structure, thighCm, shinCm } = {}) {
  const mode = structure === 'five-bar' ? structure : 'serial';
  let pose;
  try {
    pose = representativeLegPose({ structure: mode, thighCm, shinCm });
  } catch {
    pose = representativeLegPose({ structure: mode, thighCm: 10, shinCm: 10 });
  }
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', descriptions[mode]);
  const firstRender = !poses.has(canvas);
  poses.set(canvas, pose);
  if (firstRender) observer?.observe(canvas);
  paint(canvas, pose);
}
