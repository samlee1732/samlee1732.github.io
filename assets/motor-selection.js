(() => {
  'use strict';

  const directory = document.querySelector('[data-motor-directory]');
  if (directory) {
    const compact = window.matchMedia('(max-width: 960px)');
    const header = document.querySelector('.site-header');
    const entries = Array.from(directory.querySelectorAll('a[href^="#"]'), (link) => ({
      link,
      section: document.getElementById(link.hash.slice(1)),
    }));
    for (const { section } of entries) section.tabIndex = -1;

    let current;
    function updateDirectory() {
      const cutoff = header.getBoundingClientRect().bottom + 28;
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const entry = atEnd ? entries.at(-1) : (
        entries.findLast(({ section }) => section.getBoundingClientRect().top <= cutoff) || entries[0]
      );
      if (current === entry) return;
      current?.link.removeAttribute('aria-current');
      current = entry;
      current.link.setAttribute('aria-current', 'location');
    }

    function updateDirectoryWidth() {
      directory.open = !compact.matches;
      updateDirectory();
    }

    directory.addEventListener('click', (event) => {
      if (compact.matches && event.target.closest('a') && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        directory.open = false;
      }
    });
    compact.addEventListener('change', updateDirectoryWidth);
    window.addEventListener('scroll', updateDirectory, { passive: true });
    window.addEventListener('resize', updateDirectory);
    updateDirectoryWidth();
  }

  const demo = document.querySelector('[data-torque-demo]');
  if (!demo) return;

  const inputs = {
    mass: demo.querySelector('[data-input="mass"]'),
    length: demo.querySelector('[data-input="length"]'),
    angle: demo.querySelector('[data-input="angle"]'),
  };
  const values = Object.fromEntries(Object.keys(inputs).map((name) => [
    name, demo.querySelector(`[data-value="${name}"]`),
  ]));
  const results = {
    force: demo.querySelector('[data-result="force"]'),
    arm: demo.querySelector('[data-result="arm"]'),
    torque: demo.querySelector('[data-result="torque"]'),
  };
  const canvas = demo.querySelector('[data-torque-canvas]');
  const context = canvas.getContext('2d');
  const playButton = demo.querySelector('[data-action="play"]');
  const resetButton = demo.querySelector('[data-action="reset"]');
  const announcement = demo.querySelector('[data-torque-announcement]');
  const units = { mass: '千克', length: '厘米', angle: '度' };
  let animationFrame = null;
  let latestTorque = '';

  function line(x1, y1, x2, y2, color, width = 1) {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  }

  function circle(x, y, radius, color) {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  }

  function label(text, x, y, color, align = 'left') {
    context.fillStyle = color;
    context.textAlign = align;
    context.font = '600 17px Arial, "Microsoft YaHei", sans-serif';
    context.fillText(text, x, y);
  }

  function drawLeg(length, theta, force, arm) {
    if (!context) return;

    const width = 480;
    const height = 320;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const density = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(bounds.width * density);
    const pixelHeight = Math.round(bounds.height * density);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    context.clearRect(0, 0, width, height);

    const accent = '#92316f';
    const ink = '#362439';
    const muted = '#62566a';
    const reaction = '#22615c';
    const wheel = { x: 341, y: 229, radius: 30 };
    const ground = wheel.y + wheel.radius;
    const legPixels = length * 5.1;
    const joint = { x: wheel.x - legPixels * Math.sin(theta), y: wheel.y - legPixels * Math.cos(theta) };

    context.fillStyle = '#f6eff5';
    context.fillRect(0, ground, width, height - ground);
    line(31, ground, 449, ground, '#a098a4', 1.5);

    context.setLineDash([5, 5]);
    line(joint.x, joint.y, joint.x, ground + 32, '#a799aa', 1.4);
    line(wheel.x, wheel.y - 36, wheel.x, ground + 32, reaction, 1.4);
    context.setLineDash([]);

    circle(wheel.x, wheel.y, wheel.radius, ink);
    circle(wheel.x, wheel.y, 20, '#eadce8');

    context.lineCap = 'round';
    line(joint.x, joint.y, wheel.x, wheel.y, accent, 11);
    context.lineCap = 'butt';
    circle(wheel.x, wheel.y, 6, ink);
    circle(joint.x, joint.y, 10, ink);
    circle(joint.x, joint.y, 4, '#fff');
    label('关节中心', joint.x - 14, joint.y - 13, ink, 'right');

    context.beginPath();
    context.arc(joint.x, joint.y, 27, Math.PI / 2 - theta, Math.PI / 2);
    context.strokeStyle = accent;
    context.lineWidth = 1.7;
    context.stroke();
    label('θ', joint.x - 13, joint.y + 40, accent, 'right');

    const arrowTop = 112 - force * .85;
    line(wheel.x, wheel.y - 36, wheel.x, arrowTop, reaction, 2.4);
    line(wheel.x, arrowTop, wheel.x - 6, arrowTop + 9, reaction, 2.4);
    line(wheel.x, arrowTop, wheel.x + 6, arrowTop + 9, reaction, 2.4);
    circle(wheel.x, ground, 4, reaction);
    label(`F = ${force.toFixed(2)} N`, wheel.x + 14, arrowTop + 5, reaction);

    line(joint.x, ground + 16, wheel.x, ground + 16, accent, 1.6);
    line(joint.x, ground + 12, joint.x, ground + 20, accent, 1.6);
    line(wheel.x, ground + 12, wheel.x, ground + 20, accent, 1.6);
    label(`力臂 d = ${arm.toFixed(1)} cm`, width / 2, height - 13, muted, 'center');
  }

  function update() {
    const mass = inputs.mass.valueAsNumber;
    const length = inputs.length.valueAsNumber;
    const angle = inputs.angle.valueAsNumber;
    const theta = angle * Math.PI / 180;
    const force = mass * 9.81 / 2;
    const arm = length * Math.sin(theta);
    latestTorque = (force * arm / 100).toFixed(2);

    const display = { mass: mass.toFixed(1), length: length.toFixed(0), angle: angle.toFixed(0) };
    for (const [name, value] of Object.entries(display)) {
      values[name].textContent = value;
      inputs[name].setAttribute('aria-valuetext', `${value} ${units[name]}`);
    }
    results.force.textContent = force.toFixed(2);
    results.arm.textContent = arm.toFixed(1);
    results.torque.textContent = latestTorque;
    drawLeg(length, theta, force, arm);
  }

  function announce() {
    if (announcement) announcement.textContent = `静态关节扭矩 ${latestTorque} 牛米`;
  }

  function pause() {
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    animationFrame = null;
    playButton.textContent = '播放姿态变化';
  }

  function play() {
    if (animationFrame !== null) {
      pause();
      announce();
      return;
    }

    const minAngle = Number(inputs.angle.min);
    const maxAngle = Number(inputs.angle.max);
    const middle = (minAngle + maxAngle) / 2;
    const amplitude = (maxAngle - minAngle) / 2;
    const startAngle = inputs.angle.valueAsNumber;
    const phase = Math.asin((startAngle - middle) / amplitude);
    const duration = 4800;
    let startTime;
    playButton.textContent = '暂停姿态变化';

    function tick(now) {
      startTime ??= now;
      const progress = Math.min((now - startTime) / duration, 1);
      inputs.angle.value = Math.round(middle + amplitude * Math.sin(phase + progress * 2 * Math.PI));
      update();

      if (progress < 1) {
        animationFrame = requestAnimationFrame(tick);
      } else {
        pause();
        announce();
      }
    }

    animationFrame = requestAnimationFrame(tick);
  }

  for (const input of Object.values(inputs)) {
    input.addEventListener('input', () => {
      if (animationFrame !== null) pause();
      update();
    });
    input.addEventListener('change', announce);
  }
  playButton.addEventListener('click', play);
  resetButton.addEventListener('click', () => {
    pause();
    for (const input of Object.values(inputs)) input.value = input.defaultValue;
    update();
    announce();
  });

  if ('ResizeObserver' in window) new ResizeObserver(update).observe(canvas);
  else window.addEventListener('resize', update);
  update();
})();
