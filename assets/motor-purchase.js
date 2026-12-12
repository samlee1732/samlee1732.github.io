import { renderLegDiagram } from './motor-purchase-diagram.js?v=20261211-leg-diagram';
import { estimateMotorRequirements } from './motor-purchase-model.js?v=20261211-leg-diagram';
import { initializeMotorPresets } from './motor-purchase-presets.js?v=20261211-leg-diagram';

const damiaoCatalog = 'https://raw.githubusercontent.com/dmBots/dmBot/master/2026-Damiao%20Technology-Product%20Selection%20Manual-2026-10-28.pdf';

const jointMotors = [
  {
    name: 'DM-J4310-2EC V1.2', voltage: 24, ratedTorqueNm: 3.5, peakTorqueNm: 12.5,
    ratedSpeedRpm: 120, noLoadSpeedRpm: 200,
    source: 'https://raw.githubusercontent.com/dmBots/DM-J4310-2EC/master/manual/DM-J4310-2EC%20V1.2%20Geared%20Motor%20User%20Manual%20V1.4%202026-09-14.pdf#page=7',
  },
  {
    name: 'DM-J6006-2EC', voltage: 24, ratedTorqueNm: 4, peakTorqueNm: 11,
    ratedSpeedRpm: 150, noLoadSpeedRpm: 226, source: damiaoCatalog + '#page=25',
  },
  {
    name: 'DM-J8006-2EC V1.1', voltage: 48, ratedTorqueNm: 8, peakTorqueNm: 20,
    ratedSpeedRpm: 120, noLoadSpeedRpm: 392.8, source: damiaoCatalog + '#page=27',
  },
  {
    name: 'DM-J8009-2EC', voltage: 48, ratedTorqueNm: 20, peakTorqueNm: 40,
    ratedSpeedRpm: 200, noLoadSpeedRpm: 335, source: damiaoCatalog + '#page=28',
  },
];

const wheelMotors = [
  {
    name: 'DM-H6215', voltage: 24, ratedTorqueNm: 1, peakTorqueNm: 2,
    ratedSpeedRpm: 120, noLoadSpeedRpm: 320, source: damiaoCatalog + '#page=43',
    mounting: '轮毂直驱，核对轮胎外径和安装尺寸。',
  },
  {
    name: 'DM-S3519-1EC', voltage: 24, ratedTorqueNm: 3.5, peakTorqueNm: 7.8,
    ratedSpeedRpm: 395, noLoadSpeedRpm: 435, source: damiaoCatalog + '#page=38',
    mounting: '按减速输出端与轮轴 1∶1 连接估算，另配驱动器，并让轮轴独立承载。',
  },
];

const torque = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const decimal = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function requirementTable(joints, wheel) {
  const wrap = element('div', undefined, 'motor-table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', '电机输出端选型参数，可横向滚动');
  const table = element('table', undefined, 'motor-table');
  const headings = table.createTHead().insertRow();
  for (const label of ['位置与数量', '持续扭矩 (N·m)', '峰值扭矩 (N·m)', '转速 (rpm)', '机械功率 (W)']) {
    const cell = element('th', label);
    cell.scope = 'col';
    headings.append(cell);
  }

  const body = table.createTBody();
  const appendRow = (name, target, speed, power, condition) => {
    const row = body.insertRow();
    const header = element('th', name);
    header.scope = 'row';
    row.append(header);
    row.insertCell().textContent = torque.format(target.ratedTorqueNm);
    row.insertCell().textContent = torque.format(target.peakTorqueNm);
    row.insertCell().textContent = `${Math.ceil(speed)} ${condition}`;
    row.insertCell().textContent = `${decimal.format(power)} ${condition}`;
  };
  for (const joint of joints) {
    appendRow(`${joint.name} × 2`, joint, joint.peakSpeedRpm, joint.peakPowerW, '峰值');
  }
  appendRow('行进轮 × 2', wheel, wheel.ratedSpeedRpm, wheel.ratedPowerW, '带载');
  wrap.append(table);
  return wrap;
}

function motorCandidate(name, motors, target, speed) {
  const item = element('li');
  item.append(element('strong', name + '。'));
  const torqueMatches = motors.filter(motor => motor.ratedTorqueNm >= target.ratedTorqueNm
    && motor.peakTorqueNm >= target.peakTorqueNm && motor.noLoadSpeedRpm > speed);
  const candidate = torqueMatches.find(motor => motor.ratedSpeedRpm >= speed);
  const motor = candidate ?? torqueMatches.sort((left, right) => right.ratedSpeedRpm - left.ratedSpeedRpm)[0];
  if (!motor) {
    item.append('现有候选的扭矩或转速范围不足。按上表指标筛选其他型号，并核对同电压下的带载曲线。');
    return item;
  }

  const link = element('a', motor.name);
  link.href = motor.source;
  item.append(candidate ? '可优先核对 ' : '待查带载曲线 ', link,
    `（${motor.voltage} V，额定 ${motor.ratedTorqueNm} N·m，峰值 ${motor.peakTorqueNm} N·m，额定 ${motor.ratedSpeedRpm} rpm）。`);
  if (!candidate) {
    item.append(`目标 ${Math.ceil(speed)} rpm 高于目录额定转速，需确认该转速下仍有足够扭矩。`);
  }
  if (motor.mounting) item.append(motor.mounting);
  return item;
}

function showRequirements(container, { geometry, takeoffSpeedMps, jumpForceN, joints, wheel }) {
  let motion = '跳高设为 0 cm，腿部按静态承重估算。';
  if (takeoffSpeedMps > 0) {
    const pushSeconds = 2 * geometry.strokeCm / 100 / takeoffSpeedMps;
    motion = `估算推蹬行程 ${decimal.format(geometry.strokeCm)} cm，用时约 ${decimal.format(pushSeconds)} s，`
      + `离地速度 ${decimal.format(takeoffSpeedMps)} m/s，每条腿推蹬力约 ${decimal.format(jumpForceN)} N。`;
  }
  const summary = element('p', motion + '下表每行按单台电机输出端给出初选指标。', 'purchase-summary');
  const candidates = element('ul', undefined, 'purchase-candidates');
  for (const joint of joints) {
    candidates.append(motorCandidate(joint.name, jointMotors, joint, joint.peakSpeedRpm));
  }
  candidates.append(motorCandidate('行进轮', wheelMotors, wheel, wheel.ratedSpeedRpm));
  const verification = element('p', '峰值扭矩和峰值转速可能出现在不同姿态。向供应商核对同一工作点的扭矩和转速、峰值允许时间及重复频率。'
    + '把候选电机、驱动和安装件的质量计入整机后重算。参赛时按组委会的器材细则筛选。');
  container.replaceChildren(element('h3', '电机选型参数'), summary, requirementTable(joints, wheel),
    element('h3', '候选电机型号'), candidates, verification);
  container.hidden = false;
}

const form = document.getElementById('motor-purchase-form');
if (form) {
  const results = document.getElementById('motor-purchase-results');
  const status = document.getElementById('motor-purchase-status');
  const diagram = document.getElementById('motor-purchase-diagram');

  function parameters() {
    const values = new FormData(form);
    const number = name => Number(values.get(name));
    return {
      massKg: number('massKg'),
      thighCm: number('thighCm'),
      shinCm: number('shinCm'),
      structure: values.get('structure'),
      jumpCm: number('jumpCm'),
      speedMps: number('speedMps'),
    };
  }

  function calculate() {
    if (!form.reportValidity()) return;
    try {
      showRequirements(results, estimateMotorRequirements(parameters()));
      status.textContent = '选型结果已更新。';
    } catch (error) {
      results.hidden = true;
      status.textContent = error.message;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    calculate();
  });
  form.addEventListener('input', event => {
    const { name } = event.target;
    if (['structure', 'thighCm', 'shinCm'].includes(name)) renderLegDiagram(diagram, parameters());
    if (!name || results.hidden) return;
    results.hidden = true;
    status.textContent = '参数已修改，请重新计算。';
  });
  initializeMotorPresets(form, () => {
    renderLegDiagram(diagram, parameters());
    calculate();
  });
  renderLegDiagram(diagram, parameters());
}
