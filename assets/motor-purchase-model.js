const gravity = 9.81;
const torqueMargin = 1.3;
const wheelRadius = 0.06;
const slope = 5 * Math.PI / 180;
const rollingResistance = 0.03;
const shortAcceleration = 1;
const rpmPerRadian = 60 / (2 * Math.PI);
const samples = 80;
const singularityTolerance = 1e-5;

function geometryError() {
  return new Error('估算行程内出现奇异位形，请调整杆长或按实际机构几何核算。');
}

function verticalReach(footX, pivots, thigh, shin) {
  const innerReach = Math.abs(thigh - shin);
  const outerReach = thigh + shin;
  let lower = 0;
  let upper = outerReach;
  for (const pivot of pivots) {
    const offset = Math.abs(footX - pivot);
    if (offset >= outerReach) throw geometryError();
    lower = Math.max(lower, Math.sqrt(Math.max(0, (innerReach - offset) * (innerReach + offset))));
    upper = Math.min(upper, Math.sqrt((outerReach - offset) * (outerReach + offset)));
  }
  return { lower, upper };
}

function serialAngles(x, y, thigh, shin) {
  const kneeCosine = (x * x + y * y - thigh * thigh - shin * shin) / (2 * thigh * shin);
  if (!(Math.abs(kneeCosine) < 1)) throw geometryError();
  const knee = Math.acos(kneeCosine);
  const hip = Math.atan2(y, x) - Math.atan2(shin * Math.sin(knee), thigh + shin * kneeCosine);
  return { hip, knee };
}

function serialKinematics(x, y, thigh, shin) {
  const { hip, knee } = serialAngles(x, y, thigh, shin);
  const shinX = shin * Math.cos(hip + knee);
  const shinY = shin * Math.sin(hip + knee);

  // J = [[-y, -shinY], [x, shinX]]. Use J^T for vertical force and J^-1 for vertical speed.
  const determinant = thigh * shin * Math.sin(knee);
  if (!(determinant > singularityTolerance * thigh * shin)) throw geometryError();
  return {
    determinant,
    verticalLeverage: [x, shinX],
    angularRatePerSpeed: [shinY / determinant, -y / determinant],
  };
}

function fiveBarBranch(x, y, pivot, bend, thigh, shin) {
  const distance = Math.hypot(x - pivot, y);
  const cosine = (thigh * thigh + distance * distance - shin * shin) / (2 * thigh * distance);
  if (!(Math.abs(cosine) < 1)) throw geometryError();
  const angle = Math.atan2(y, x - pivot) + bend * Math.acos(cosine);
  const shinX = x - pivot - thigh * Math.cos(angle);
  const shinY = y - thigh * Math.sin(angle);
  const transmission = thigh * (-shinX * Math.sin(angle) + shinY * Math.cos(angle));
  return { shinX, shinY, transmission };
}

function fiveBarState(x, y, spacing, thigh, shin) {
  // Pick a fixed assembly with the branches bending away from one another.
  const front = fiveBarBranch(x, y, spacing / 2, -1, thigh, shin);
  const rear = fiveBarBranch(x, y, -spacing / 2, 1, thigh, shin);
  const determinant = front.shinX * rear.shinY - front.shinY * rear.shinX;
  const regular = Math.abs(determinant) > singularityTolerance * shin * shin &&
    [front, rear].every(branch => Math.abs(branch.transmission) > singularityTolerance * thigh * shin);
  return { front, rear, determinant, regular };
}

function fiveBarWorkingReach(x, { lower, upper }, spacing, thigh, shin) {
  // The overlapping reach circles alone do not exclude a straight line through both shins.
  // Search from high to low for the longest sampled interval on one side of any singularity.
  const step = (upper - lower) / (samples + 1);
  let previousSign = 0;
  let intervalUpper = upper;
  let longest = { lower: upper, upper };
  for (let sample = 1; sample <= samples; sample += 1) {
    const y = upper - sample * step;
    const { determinant, regular } = fiveBarState(x, y, spacing, thigh, shin);
    const sign = regular ? Math.sign(determinant) : 0;
    if (sign !== previousSign) intervalUpper = y;
    if (regular && intervalUpper - y > longest.upper - longest.lower) {
      longest = { lower: y, upper: intervalUpper };
    }
    previousSign = sign;
  }
  return longest;
}

function fiveBarKinematics(x, y, spacing, thigh, shin) {
  const { front, rear, determinant, regular } = fiveBarState(x, y, spacing, thigh, shin);
  if (!regular) throw geometryError();

  // Differentiating each fixed shin length gives A * footVelocity = B * driveSpeed.
  // The rows of A are the shin vectors. B is diagonal with the branch transmissions.
  return {
    determinant,
    verticalLeverage: [-rear.shinX * front.transmission / determinant, front.shinX * rear.transmission / determinant],
    angularRatePerSpeed: [front.shinY / front.transmission, rear.shinY / rear.transmission],
  };
}

function legGeometry(structure, thigh, shin) {
  const fiveBar = structure === 'five-bar';
  const spacing = fiveBar ? 0.30 * thigh : 0;
  const footX = 0.10 * (thigh + shin);
  const pivots = fiveBar ? [spacing / 2, -spacing / 2] : [0];
  const geometricReach = verticalReach(footX, pivots, thigh, shin);
  if (!(geometricReach.upper - geometricReach.lower > singularityTolerance * (thigh + shin))) throw geometryError();
  const reach = fiveBar ? fiveBarWorkingReach(footX, geometricReach, spacing, thigh, shin) : geometricReach;
  const workingSpan = reach.upper - reach.lower;
  if (!(workingSpan > singularityTolerance * (thigh + shin))) throw geometryError();
  return { spacing, footX, pivots, start: reach.lower + 0.35 * workingSpan, stroke: 0.45 * workingSpan };
}

export function representativeLegPose({ thighCm, shinCm, structure }) {
  if (![thighCm, shinCm].every(value => Number.isFinite(value) && value > 0)) throw geometryError();
  const thigh = thighCm / 100;
  const shin = shinCm / 100;
  const { spacing, footX, pivots, start, stroke } = legGeometry(structure, thigh, shin);
  const wheel = { x: footX, y: start + stroke / 2 };
  let knees;
  if (structure === 'five-bar') {
    const { front, rear, regular } = fiveBarState(wheel.x, wheel.y, spacing, thigh, shin);
    if (!regular) throw geometryError();
    knees = [front, rear].map(branch => ({ x: wheel.x - branch.shinX, y: wheel.y - branch.shinY }));
  } else {
    const { hip } = serialAngles(wheel.x, wheel.y, thigh, shin);
    knees = [{ x: thigh * Math.cos(hip), y: thigh * Math.sin(hip) }];
  }
  return { pivots: pivots.map(x => ({ x, y: 0 })), knees, wheel };
}

export function estimateMotorRequirements({ massKg, thighCm, shinCm, structure, jumpCm, speedMps }) {
  if (![massKg, thighCm, shinCm].every(value => Number.isFinite(value) && value > 0) ||
      ![jumpCm, speedMps].every(value => Number.isFinite(value) && value >= 0)) {
    throw new Error('请输入有效的质量、杆长、跳高和车速。');
  }
  if (structure !== 'serial' && structure !== 'five-bar') throw new Error('请选择串联或五连杆并联结构。');

  const thigh = thighCm / 100;
  const shin = shinCm / 100;
  const jump = jumpCm / 100;
  const fiveBar = structure === 'five-bar';
  const { spacing, footX, start, stroke } = legGeometry(structure, thigh, shin);
  const takeoffSpeedMps = Math.sqrt(2 * gravity * jump);
  const weightPerLeg = massKg * gravity / 2;
  const jumpForceN = weightPerLeg * (1 + jump / stroke);
  const names = fiveBar ? ['前侧驱动', '后侧驱动'] : ['髋关节', '膝关节'];
  const joints = names.map(name => ({ name, ratedTorqueNm: 0, peakTorqueNm: 0, peakSpeedRpm: 0, peakPowerW: 0 }));
  let previousDeterminant;

  for (let sample = 0; sample <= samples; sample += 1) {
    const fraction = sample / samples;
    const y = start + fraction * stroke;
    const footSpeed = takeoffSpeedMps * Math.sqrt(fraction);
    const kinematics = fiveBar ? fiveBarKinematics(footX, y, spacing, thigh, shin) : serialKinematics(footX, y, thigh, shin);
    if (previousDeterminant !== undefined && Math.sign(kinematics.determinant) !== Math.sign(previousDeterminant)) {
      throw geometryError();
    }
    previousDeterminant = kinematics.determinant;

    for (const [index, joint] of joints.entries()) {
      const leverage = Math.abs(kinematics.verticalLeverage[index]);
      const jumpTorque = jumpForceN * leverage * torqueMargin;
      const speed = Math.abs(kinematics.angularRatePerSpeed[index]) * footSpeed;
      joint.ratedTorqueNm = Math.max(joint.ratedTorqueNm, weightPerLeg * leverage * torqueMargin);
      joint.peakTorqueNm = Math.max(joint.peakTorqueNm, jumpTorque);
      joint.peakSpeedRpm = Math.max(joint.peakSpeedRpm, speed * rpmPerRadian);
      joint.peakPowerW = Math.max(joint.peakPowerW, jumpTorque * speed);
    }
  }

  // Split the total traction between two wheels. Short acceleration is added to the steady uphill load.
  const roadForce = massKg * gravity * (Math.sin(slope) + rollingResistance * Math.cos(slope));
  const wheelAngularSpeed = speedMps / wheelRadius;
  const ratedTorqueNm = roadForce / 2 * wheelRadius * torqueMargin;
  const wheel = {
    ratedTorqueNm,
    peakTorqueNm: (roadForce + massKg * shortAcceleration) / 2 * wheelRadius * torqueMargin,
    ratedSpeedRpm: wheelAngularSpeed * rpmPerRadian,
    ratedPowerW: ratedTorqueNm * wheelAngularSpeed,
  };
  if (![takeoffSpeedMps, jumpForceN, ...Object.values(wheel),
    ...joints.flatMap(({ ratedTorqueNm, peakTorqueNm, peakSpeedRpm, peakPowerW }) => [ratedTorqueNm, peakTorqueNm, peakSpeedRpm, peakPowerW]),
  ].every(Number.isFinite)) throw new Error('参数超出可计算范围，请检查输入值。');

  return {
    geometry: { strokeCm: stroke * 100, hipSpacingCm: spacing * 100, horizontalOffsetCm: footX * 100 },
    takeoffSpeedMps,
    jumpForceN,
    joints,
    wheel,
  };
}
