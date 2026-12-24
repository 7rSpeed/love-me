(() => {
  'use strict';

  const shell = document.getElementById('app-shell');
  const canvas = document.getElementById('heart-canvas');
  const ctx = canvas.getContext('2d', { alpha: true });
  const startPrompt = document.getElementById('start-prompt');
  const messageNode = document.getElementById('love-message');
  const playerButton = document.getElementById('btn-play');
  const muteButton = document.getElementById('btn-mute');
  const seekBar = document.getElementById('seek-bar');
  const currentTimeNode = document.getElementById('time-current');
  const durationNode = document.getElementById('time-duration');
  const fileInput = document.getElementById('mp3-file');
  const messageChoices = document.getElementById('message-choices');
  const sceneTabs = document.getElementById('scene-tabs');
  const asciiTools = document.getElementById('ascii-tools');
  const toastNode = document.getElementById('toast');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const messages = [
    'كل نبضة هنا بتقولك إني بحبك أكتر من إمبارح.',
    'معاك الدنيا أهدى، والقلب اطمأن.',
    'كل لحظة جنبك بتنوّر حتة جديدة في قلبي.',
    'إنت أحلى حكاية بقت جزء من أيامي.',
    'لو الحب نغمة، فإنت أجمل لحن فيها.'
  ];
  const synthLength = 48;
  const qualityLevels = ['منخفضة', 'متوسطة', 'عالية'];
  const qualityCounts = [75, 150, 250];
  const chords = [
    [110, 164.81, 220, 261.63],
    [130.81, 164.81, 196, 246.94],
    [146.83, 174.61, 220, 293.66],
    [98, 146.83, 196, 246.94]
  ];
  const melody = [261.63, 329.63, 392, 329.63, 293.66, 349.23, 392, 493.88, 440, 392, 329.63, 293.66];

  let width = 0;
  let height = 0;
  let dpr = 1;
  let frameId = 0;
  let lastFrame = 0;
  let lastUiUpdate = 0;
  let elapsed = 0;
  let qualityIndex = 1;
  let particles = [];
  let audioEnergy = 0;
  let audioContext = null;
  let analyser = null;
  let masterGain = null;
  let synthBus = null;
  let recordDestination = null;
  let frequencyData = null;
  let synthOscillators = [];
  let synthStep = 0;
  let lastChord = -1;
  let lastNoteTime = 0;
  let fileAudio = null;
  let fileSource = null;
  let fileUrl = '';
  let activeSource = 'synth';
  let isPlaying = false;
  let isMuted = false;
  let isStarted = false;
  let isPaused = false;
  let isRecording = false;
  let isAscii = false;
  let scene = 'heart';
  let syntheticElapsed = 0;
  let synthStartedAt = 0;
  let toastTimeout = 0;
  let recorder = null;
  let recordChunks = [];
  let pointer = { x: .5, y: .5, active: false };

  function setCanvasSize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    createParticles();
  }

  function createParticles() {
    const amount = qualityCounts[qualityIndex];
    particles = Array.from({ length: amount }, () => ({
      x: Math.random() * Math.max(width, 1),
      y: Math.random() * Math.max(height, 1),
      radius: .45 + Math.random() * 1.6,
      speed: .08 + Math.random() * .34,
      drift: (Math.random() - .5) * .22,
      phase: Math.random() * Math.PI * 2,
      alpha: .16 + Math.random() * .52,
      hue: Math.random() > .84 ? 18 : 343 + Math.random() * 24
    }));
  }

  function heartPoint(angle) {
    const x = 16 * Math.pow(Math.sin(angle), 3);
    const y = 13 * Math.cos(angle) - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle);
    return { x, y: -y };
  }

  function traceHeart(scale, offsetY = 0) {
    ctx.beginPath();
    const steps = 240;
    for (let i = 0; i <= steps; i++) {
      const p = heartPoint((i / steps) * Math.PI * 2);
      const x = p.x * scale;
      const y = p.y * scale + offsetY;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawRays(cx, cy, scale, time, energy) {
    const count = qualityIndex === 0 ? 54 : 82;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineWidth = .7;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const wobble = Math.sin(time * .5 + i * 1.7) * 3;
      const point = heartPoint(angle);
      const edgeX = point.x * scale * 1.04;
      const edgeY = point.y * scale * 1.04;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * scale * .7, Math.sin(angle) * scale * .7);
      ctx.lineTo(edgeX + Math.cos(angle) * wobble, edgeY + Math.sin(angle) * wobble);
      ctx.strokeStyle = `rgba(255, ${112 + Math.round(energy * 60)}, ${145 + Math.round(energy * 45)}, ${.1 + energy * .12})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHeart(time, energy) {
    const cx = width * .5;
    const cy = height * .445;
    const baseScale = Math.min(width / 39, height / 40, 22);
    const beat = reduceMotion.matches ? 1 : 1 + Math.max(0, Math.sin(time * 2.8)) * (.013 + energy * .025);
    const scale = baseScale * beat;

    const glow = ctx.createRadialGradient(cx, cy - scale * .2, 1, cx, cy, scale * 15);
    glow.addColorStop(0, `rgba(255, 74, 112, ${.16 + energy * .2})`);
    glow.addColorStop(.48, 'rgba(108, 14, 37, .12)');
    glow.addColorStop(1, 'rgba(13, 2, 8, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - scale * 18, cy - scale * 18, scale * 36, scale * 36);

    drawRays(cx, cy, scale, time, energy);

    ctx.save();
    ctx.translate(cx, cy);
    traceHeart(scale * 1.08);
    ctx.shadowColor = 'rgba(255, 30, 75, .36)';
    ctx.shadowBlur = 28 + energy * 22;
    const fill = ctx.createRadialGradient(0, -scale * 3, 1, 0, 0, scale * 16);
    fill.addColorStop(0, `rgba(255, 151, 171, ${.36 + energy * .2})`);
    fill.addColorStop(.24, `rgba(201, 39, 74, ${.3 + energy * .12})`);
    fill.addColorStop(.72, 'rgba(80, 10, 31, .25)');
    fill.addColorStop(1, 'rgba(36, 5, 20, .08)');
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowBlur = 0;

    const ribbon = ctx.createLinearGradient(-scale * 15, -scale * 8, scale * 15, scale * 11);
    ribbon.addColorStop(0, 'rgba(255, 204, 216, .5)');
    ribbon.addColorStop(.3, 'rgba(255, 87, 126, .93)');
    ribbon.addColorStop(.7, 'rgba(255, 195, 207, .85)');
    ribbon.addColorStop(1, 'rgba(255, 70, 111, .53)');

    ctx.lineWidth = Math.max(1, scale * .095);
    ctx.strokeStyle = 'rgba(255, 213, 222, .78)';
    ctx.shadowColor = 'rgba(255, 73, 116, .8)';
    ctx.shadowBlur = 13 + energy * 17;
    traceHeart(scale * .985);
    ctx.stroke();
    ctx.lineWidth = Math.max(.7, scale * .055);
    ctx.strokeStyle = ribbon;
    ctx.shadowBlur = 5;
    traceHeart(scale * 1.055, Math.sin(time * .9) * 1.1);
    ctx.stroke();
    ctx.setLineDash([Math.max(2, scale * .18), Math.max(3, scale * .15)]);
    ctx.lineWidth = Math.max(.6, scale * .035);
    ctx.strokeStyle = 'rgba(255, 214, 224, .46)';
    ctx.shadowBlur = 0;
    traceHeart(scale * 1.125);
    ctx.stroke();
    ctx.setLineDash([]);

    const dots = qualityIndex === 0 ? 48 : 94;
    for (let i = 0; i < dots; i++) {
      const point = heartPoint((i / dots) * Math.PI * 2);
      const twinkle = .35 + .65 * Math.abs(Math.sin(time * 1.6 + i * 2.1));
      const radius = (.8 + ((i * 13) % 9) / 10) * (1 + energy * .35);
      ctx.beginPath();
      ctx.arc(point.x * scale, point.y * scale, radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, ${176 + Math.round(twinkle * 64)}, ${195 + Math.round(twinkle * 52)}, ${.42 + twinkle * .54})`;
      ctx.shadowColor = 'rgba(255, 91, 132, .8)';
      ctx.shadowBlur = radius * (3 + energy * 2);
      ctx.fill();
    }
    ctx.restore();

    const core = ctx.createRadialGradient(cx, cy, 1, cx, cy, scale * 2.5);
    core.addColorStop(0, `rgba(255, 231, 224, ${.7 + energy * .28})`);
    core.addColorStop(.22, 'rgba(255, 127, 146, .72)');
    core.addColorStop(1, 'rgba(255, 89, 126, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, scale * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function petalPath(x, y, s, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-s * .72, -s * .35, -s * .56, -s * 1.22, 0, -s * 1.42);
    ctx.bezierCurveTo(s * .56, -s * 1.22, s * .72, -s * .35, 0, 0);
    ctx.closePath();
    ctx.restore();
  }

  function drawTulip(x, baseY, s, tilt, color, time, index) {
    const bloomY = baseY - s * 2.42;
    ctx.save();
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.bezierCurveTo(x + tilt * 8, baseY - s * .76, x - tilt * 9, bloomY + s * .3, x + tilt * 2, bloomY + s * .43);
    ctx.strokeStyle = 'rgba(113, 95, 94, .88)';
    ctx.lineWidth = Math.max(1.5, s * .065);
    ctx.shadowColor = 'rgba(255, 63, 102, .22)';
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.moveTo(x, baseY - s * .55);
    ctx.bezierCurveTo(x - s * .9, baseY - s * .95, x - s * .8, baseY - s * 1.35, x - s * 1.24, baseY - s * 1.43);
    ctx.bezierCurveTo(x - s * .92, baseY - s * 1.13, x - s * .52, baseY - s * 1.04, x, baseY - s * .9);
    ctx.fillStyle = 'rgba(78, 71, 68, .8)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + s * .05, baseY - s * .82);
    ctx.bezierCurveTo(x + s * .72, baseY - s * 1.18, x + s * .78, baseY - s * 1.55, x + s * 1.19, baseY - s * 1.67);
    ctx.bezierCurveTo(x + s * .9, baseY - s * 1.3, x + s * .55, baseY - s * 1.14, x + s * .03, baseY - s * 1.08);
    ctx.fillStyle = 'rgba(93, 72, 72, .78)';
    ctx.fill();

    const bloom = ctx.createRadialGradient(x - s * .12, bloomY - s * .54, s * .08, x, bloomY - s * .55, s * 1.55);
    bloom.addColorStop(0, color[0]);
    bloom.addColorStop(.62, color[1]);
    bloom.addColorStop(1, color[2]);
    ctx.shadowColor = 'rgba(255, 55, 97, .38)';
    ctx.shadowBlur = 16 + Math.max(0, Math.sin(time * 2 + index)) * 8;
    for (const petal of [-.48, 0, .48]) {
      ctx.save();
      ctx.translate(x + tilt * 2, bloomY);
      ctx.rotate(petal + tilt * .17);
      ctx.beginPath();
      ctx.moveTo(0, s * .28);
      ctx.bezierCurveTo(-s * .7, s * .02, -s * .55, -s * .98, 0, -s * 1.18);
      ctx.bezierCurveTo(s * .56, -s * .95, s * .66, s * .03, 0, s * .28);
      ctx.closePath();
      ctx.fillStyle = bloom;
      ctx.fill();
      ctx.restore();
    }
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(x + tilt * 2, bloomY + s * .12);
    ctx.bezierCurveTo(x + tilt * 1.6, bloomY - s * .35, x + tilt * 1.1, bloomY - s * .77, x + tilt * 2, bloomY - s * 1.03);
    ctx.strokeStyle = 'rgba(255, 215, 219, .48)';
    ctx.lineWidth = Math.max(.8, s * .025);
    ctx.stroke();
    ctx.restore();
  }

  function drawBouquet(time, energy) {
    const cx = width * .5;
    const baseY = height * .69;
    const scale = Math.min(width / 17, height / 15, 48) * (1 + Math.max(0, Math.sin(time * 2)) * energy * .012);
    const blooms = [
      { x: -3.6, s: .82, tilt: -.22, color: ['#ffd1db', '#f05278', '#78142e'] },
      { x: -2.25, s: 1.02, tilt: -.11, color: ['#ffe0e4', '#fd607f', '#87162e'] },
      { x: -.78, s: 1.2, tilt: -.045, color: ['#ffe0e4', '#e93662', '#77112d'] },
      { x: .8, s: 1.15, tilt: .035, color: ['#fff0e7', '#ff7184', '#8b1634'] },
      { x: 2.25, s: .98, tilt: .12, color: ['#ffd8dd', '#ed466b', '#78132c'] },
      { x: 3.55, s: .8, tilt: .2, color: ['#ffe1e7', '#f95a7b', '#851530'] }
    ];

    const glow = ctx.createRadialGradient(cx, baseY - scale * 2.2, 2, cx, baseY - scale * 1.6, scale * 7.5);
    glow.addColorStop(0, `rgba(204, 27, 67, ${.16 + energy * .14})`);
    glow.addColorStop(1, 'rgba(10, 1, 4, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - scale * 8, baseY - scale * 8, scale * 16, scale * 10);

    blooms.forEach((flower, i) => drawTulip(cx + flower.x * scale, baseY, flower.s * scale, flower.tilt, flower.color, time, i));

    // A soft satin bow gathers the bouquet stems.
    const knotY = baseY - scale * .36;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, knotY);
    ctx.bezierCurveTo(cx - scale * .64, knotY - scale * .56, cx - scale * 1.24, knotY - scale * .4, cx - scale * 1.12, knotY + scale * .05);
    ctx.bezierCurveTo(cx - scale * .98, knotY + scale * .35, cx - scale * .4, knotY + scale * .1, cx, knotY);
    ctx.bezierCurveTo(cx + scale * .54, knotY - scale * .6, cx + scale * 1.2, knotY - scale * .38, cx + scale * 1.08, knotY + scale * .04);
    ctx.bezierCurveTo(cx + scale * .93, knotY + scale * .35, cx + scale * .4, knotY + scale * .1, cx, knotY);
    const bow = ctx.createLinearGradient(cx - scale, knotY, cx + scale, knotY + scale * .2);
    bow.addColorStop(0, '#d44b68'); bow.addColorStop(.5, '#ffb4c2'); bow.addColorStop(1, '#bb274b');
    ctx.fillStyle = bow;
    ctx.shadowColor = 'rgba(255, 65, 109, .45)';
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, knotY, scale * .17, scale * .13, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd2db';
    ctx.fill();
    ctx.restore();
  }

  function drawAscii(time, energy) {
    ctx.fillStyle = 'rgba(5, 1, 4, .46)';
    ctx.fillRect(0, 0, width, height);
    const fontSize = Math.max(7, Math.min(width < 480 ? 8 : 11, width / 92));
    const charWidth = fontSize * .68;
    const lineHeight = fontSize * 1.3;
    const columns = Math.max(20, Math.floor(width / charWidth));
    const rows = Math.max(14, Math.floor(height / lineHeight));
    const left = (width - columns * charWidth) / 2;
    const top = (height - rows * lineHeight) / 2 - 14;
    ctx.font = `${fontSize}px "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = scene === 'heart' ? ['.', ':', '+', '*', '♥', '♡', '✦', '·'] : ['.', ':', '+', '*', '❀', '✿', '♥', '·'];

    if (scene === 'heart') {
      for (let row = 0; row < rows; row++) {
        const y = 1.35 - ((row + .5) / rows) * 2.7;
        for (let col = 0; col < columns; col++) {
          const x = ((col + .5) / columns) * 3.15 - 1.575;
          const xx = x * x;
          const yy = y * y;
          const equation = Math.pow(xx + yy - 1, 3) - xx * Math.pow(y, 3);
          if (equation > 0) continue;
          const edge = Math.min(1, Math.max(0, -equation * 1.6));
          const pulse = .5 + .5 * Math.sin(time * 2.6 + row * .33 + col * .11);
          const shine = Math.max(0, Math.min(chars.length - 1, Math.floor((edge * .55 + pulse * .25 + energy * .35) * (chars.length - 1))));
          ctx.fillStyle = `hsla(${344 + shine * 2}, ${72 + shine * 2}%, ${34 + shine * 5}%, ${.68 + pulse * .3})`;
          ctx.fillText(chars[shine], left + col * charWidth, top + row * lineHeight);
        }
      }
    } else {
      const stemBottom = top + rows * lineHeight * .79;
      const centerX = width / 2;
      const flowers = [-.32, -.2, -.07, .07, .2, .32];
      flowers.forEach((f, index) => {
        const fx = centerX + f * width;
        const headRow = Math.floor(rows * (.31 + Math.abs(f) * .18));
        for (let y = headRow - 2; y <= headRow + 2; y++) {
          for (let x = -3; x <= 3; x++) {
            if (Math.abs(x) + Math.abs(y - headRow) * .75 > 4.1) continue;
            const character = chars[(index + x * x + Math.abs(y - headRow) + Math.floor(time * 2)) % chars.length];
            const gx = Math.round((fx + x * charWidth - left) / charWidth);
            if (gx < 0 || gx >= columns) continue;
            ctx.fillStyle = `rgba(255, ${105 + (index % 3) * 25}, ${146 + (index % 2) * 35}, ${.58 + energy * .34})`;
            ctx.fillText(character, left + gx * charWidth, top + y * lineHeight);
          }
        }
        const stemX = Math.round((fx - left) / charWidth);
        const fromY = headRow + 3;
        const toY = Math.round((stemBottom - top) / lineHeight);
        for (let y = fromY; y < toY; y++) {
          if (stemX >= 0 && stemX < columns) {
            ctx.fillStyle = 'rgba(200, 97, 123, .76)';
            ctx.fillText(y % 4 === 0 ? '╱' : '|', left + stemX * charWidth, top + y * lineHeight);
          }
        }
      });
      const ribbonText = '───  ♥  ───';
      ctx.font = `bold ${fontSize * 1.25}px "Courier New", monospace`;
      ctx.fillStyle = 'rgba(255, 164, 184, .85)';
      ctx.fillText(ribbonText, centerX, stemBottom + fontSize * 1.3);
    }
  }

  function drawParticles(time, energy) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const particle of particles) {
      if (!isPaused && !reduceMotion.matches) {
        particle.y -= particle.speed * (1 + energy * 2.2);
        particle.x += particle.drift + Math.sin(time + particle.phase) * .08;
        if (particle.y < -5) { particle.y = height + 5; particle.x = Math.random() * width; }
        if (particle.x < -4) particle.x = width + 4;
        if (particle.x > width + 4) particle.x = -4;
      }
      const shimmer = .55 + .45 * Math.sin(time * 1.5 + particle.phase);
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius * (1 + energy * .4), 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${particle.hue}, 86%, ${67 + Math.floor(energy * 16)}%, ${particle.alpha * shimmer * (isStarted ? 1 : .55)})`;
      ctx.shadowColor = `hsla(${particle.hue}, 92%, 65%, .6)`;
      ctx.shadowBlur = particle.radius * 4;
      ctx.fill();
    }
    ctx.restore();
  }

  function readAudioEnergy() {
    if (!analyser || !isPlaying || !frequencyData) {
      audioEnergy *= .93;
      return audioEnergy;
    }
    analyser.getByteFrequencyData(frequencyData);
    let total = 0;
    const limit = Math.min(frequencyData.length, 48);
    for (let i = 2; i < limit; i++) total += frequencyData[i];
    const next = limit > 2 ? total / ((limit - 2) * 255) : 0;
    audioEnergy += (next - audioEnergy) * .12;
    return audioEnergy;
  }

  function animate(timestamp) {
    if (!lastFrame) lastFrame = timestamp;
    const dt = Math.min(.05, (timestamp - lastFrame) / 1000);
    lastFrame = timestamp;
    if (!isPaused) elapsed += dt;
    const time = elapsed;
    const energy = isPaused ? 0 : readAudioEnergy();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (isAscii) drawAscii(time, energy);
    else if (scene === 'tulip') drawBouquet(time, energy);
    else drawHeart(time, energy);
    drawParticles(time, energy);

    if (isPlaying && activeSource === 'synth') updateSynthSequence();
    if (timestamp - lastUiUpdate > 140) {
      updatePlayerUi();
      lastUiUpdate = timestamp;
    }
    frameId = window.requestAnimationFrame(animate);
  }

  function ensureAudioGraph() {
    if (audioContext) return true;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      showToast('المتصفح لا يدعم تشغيل الصوت التفاعلي.');
      return false;
    }
    try {
      audioContext = new AudioContextClass();
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = .84;
      frequencyData = new Uint8Array(analyser.frequencyBinCount);
      masterGain = audioContext.createGain();
      masterGain.gain.value = 0;
      recordDestination = audioContext.createMediaStreamDestination();
      synthBus = audioContext.createGain();
      synthBus.gain.value = 0;
      synthBus.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(audioContext.destination);
      masterGain.connect(recordDestination);
      createSynthOscillators();
      if (fileAudio && !fileSource) connectFileAudio();
      return true;
    } catch (error) {
      console.error('تعذر إعداد الصوت:', error);
      showToast('تعذر تهيئة الصوت في هذا المتصفح.');
      return false;
    }
  }

  function createSynthOscillators() {
    if (!audioContext || synthOscillators.length) return;
    const levels = [.036, .024, .018, .012];
    const types = ['sine', 'sine', 'triangle', 'sine'];
    const firstChord = chords[0];
    for (let i = 0; i < 4; i++) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = types[i];
      oscillator.frequency.value = firstChord[i];
      gain.gain.value = levels[i];
      oscillator.connect(gain);
      gain.connect(synthBus || masterGain);
      oscillator.start();
      synthOscillators.push({ oscillator, gain, level: levels[i] });
    }
  }

  function connectFileAudio() {
    if (!audioContext || !fileAudio || fileSource) return;
    try {
      fileSource = audioContext.createMediaElementSource(fileAudio);
      fileSource.connect(masterGain);
    } catch (error) {
      console.warn('تعذر وصل ملف الصوت بمحلل الترددات:', error);
      showToast('تعذر تحليل هذا الملف صوتيًا؛ سيحاول المتصفح تشغيله دون المرئي الصوتي.');
    }
  }

  function updateSynthSequence() {
    if (!audioContext || !masterGain) return;
    const position = currentTrackTime();
    const chordIndex = Math.floor(position / 6) % chords.length;
    if (chordIndex !== lastChord) {
      const chord = chords[chordIndex];
      synthOscillators.forEach((voice, index) => {
        voice.oscillator.frequency.setTargetAtTime(chord[index], audioContext.currentTime, .7);
      });
      lastChord = chordIndex;
    }
    const now = audioContext.currentTime;
    if (now - lastNoteTime > .95) {
      const noteIndex = (Math.floor(position / .95) + synthStep) % melody.length;
      synthStep = (synthStep + 1) % melody.length;
      lastNoteTime = now;
      playSoftNote(melody[noteIndex]);
    }
  }

  function playSoftNote(frequency) {
    if (!audioContext || !masterGain) return;
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(.0001, audioContext.currentTime);
    envelope.gain.exponentialRampToValueAtTime(.035, audioContext.currentTime + .035);
    envelope.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + 1.35);
    oscillator.connect(envelope);
    envelope.connect(synthBus || masterGain);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 1.4);
  }

  function currentTrackTime() {
    if (activeSource === 'file' && fileAudio && Number.isFinite(fileAudio.currentTime)) return fileAudio.currentTime;
    if (isPlaying) return (syntheticElapsed + (performance.now() - synthStartedAt) / 1000) % synthLength;
    return Math.min(syntheticElapsed, synthLength);
  }

  function trackDuration() {
    if (activeSource === 'file' && fileAudio && Number.isFinite(fileAudio.duration) && fileAudio.duration > 0) return fileAudio.duration;
    return synthLength;
  }

  function updatePlayerUi() {
    const duration = trackDuration();
    const current = Math.min(currentTrackTime(), duration || synthLength);
    seekBar.max = String(duration || synthLength);
    seekBar.value = String(current);
    currentTimeNode.textContent = formatTime(current);
    durationNode.textContent = formatTime(duration);
    const playing = isPlaying && (activeSource !== 'file' || (fileAudio && !fileAudio.paused));
    playerButton.textContent = playing ? '❚❚' : '▶';
    playerButton.setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل');
    playerButton.title = playing ? 'إيقاف مؤقت' : 'تشغيل';
    muteButton.textContent = isMuted ? '♪̸' : '♪';
    muteButton.setAttribute('aria-label', isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت');
    muteButton.title = isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت';
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }

  async function startAudio() {
    if (!ensureAudioGraph()) return false;
    try {
      if (audioContext.state === 'suspended') await audioContext.resume();
      if (masterGain) masterGain.gain.setTargetAtTime(isMuted ? 0 : .66, audioContext.currentTime, .08);
      if (synthBus) synthBus.gain.setTargetAtTime(activeSource === 'file' ? 0 : 1, audioContext.currentTime, .12);
      if (activeSource === 'file' && fileAudio) {
        connectFileAudio();
        await fileAudio.play();
      } else {
        activeSource = 'synth';
        synthStartedAt = performance.now();
        isPlaying = true;
      }
      isPlaying = true;
      setStarted(true);
      updatePlayerUi();
      return true;
    } catch (error) {
      console.warn('لم يبدأ الصوت:', error);
      showToast('المس زر التشغيل للسماح بتشغيل الصوت في جهازك.');
      isPlaying = false;
      updatePlayerUi();
      return false;
    }
  }

  function setStarted(value) {
    isStarted = value;
    shell.classList.toggle('is-started', isStarted);
  }

  async function togglePlayback() {
    if (!isStarted) {
      await startAudio();
      return;
    }
    if (isPlaying) {
      if (activeSource === 'file' && fileAudio) {
        fileAudio.pause();
      } else {
        syntheticElapsed = currentTrackTime();
        if (audioContext && synthBus) synthBus.gain.setTargetAtTime(0, audioContext.currentTime, .05);
      }
      isPlaying = false;
      updatePlayerUi();
      return;
    }
    await startAudio();
  }

  async function handleFileSelection(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!(file.type === 'audio/mpeg' || /\.mp3$/i.test(file.name))) {
      showToast('اختر ملف MP3 من جهازك.');
      fileInput.value = '';
      return;
    }
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    fileUrl = URL.createObjectURL(file);
    if (!fileAudio) {
      fileAudio = new Audio();
      fileAudio.preload = 'metadata';
      fileAudio.addEventListener('loadedmetadata', updatePlayerUi);
      fileAudio.addEventListener('timeupdate', updatePlayerUi);
      fileAudio.addEventListener('ended', () => { isPlaying = false; updatePlayerUi(); });
      fileAudio.addEventListener('error', () => { isPlaying = false; showToast('تعذر قراءة ملف الصوت المحدد.'); updatePlayerUi(); });
    } else {
      fileAudio.pause();
    }
    fileAudio.src = fileUrl;
    activeSource = 'file';
    isPlaying = false;
    setStarted(true);
    if (!ensureAudioGraph()) return;
    connectFileAudio();
    fileAudio.load();
    const played = await startAudio();
    if (played) showToast('يُشغّل الملف محليًا من جهازك.');
  }

  function seekTo(value) {
    const target = Math.max(0, Number(value) || 0);
    if (activeSource === 'file' && fileAudio && Number.isFinite(fileAudio.duration)) {
      fileAudio.currentTime = Math.min(target, fileAudio.duration || target);
    } else {
      syntheticElapsed = target % synthLength;
      if (isPlaying) synthStartedAt = performance.now();
      lastChord = -1;
    }
    updatePlayerUi();
  }

  function toggleMute() {
    isMuted = !isMuted;
    if (audioContext && masterGain) masterGain.gain.setTargetAtTime(isMuted ? 0 : (isPlaying ? .66 : 0), audioContext.currentTime, .06);
    updatePlayerUi();
  }

  function setAsciiMode(enabled) {
    isAscii = enabled;
    shell.classList.toggle('ascii-mode', isAscii);
    document.getElementById('btn-ascii').setAttribute('aria-pressed', String(isAscii));
    sceneTabs.hidden = !isAscii;
    asciiTools.hidden = !isAscii;
    syncSceneTabs();
    const url = new URL(window.location.href);
    if (isAscii) url.searchParams.set('scene', scene);
    else url.searchParams.delete('scene');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function setScene(nextScene) {
    scene = nextScene === 'tulip' ? 'tulip' : 'heart';
    shell.dataset.scene = scene;
    if (isAscii) {
      const url = new URL(window.location.href);
      url.searchParams.set('scene', scene);
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
    syncSceneTabs();
    canvas.setAttribute('aria-label', scene === 'heart' ? 'مشهد قلب مضيء متحرك' : 'مشهد باقة توليب مضيئة متحركة');
  }

  function syncSceneTabs() {
    sceneTabs.querySelectorAll('[data-scene]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.scene === scene));
    });
  }

  function setMessage(index) {
    const nextIndex = Math.max(0, Math.min(messages.length - 1, Number(index) || 0));
    messageNode.textContent = messages[nextIndex];
    messageChoices.querySelectorAll('button').forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === nextIndex));
    });
  }

  function setCleanMode(clean) {
    shell.classList.toggle('clean-view', clean);
    document.getElementById('restore-clean').hidden = !clean;
    document.getElementById('btn-cinema').setAttribute('aria-pressed', String(clean));
  }

  function showToast(text) {
    toastNode.textContent = text;
    toastNode.hidden = false;
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => { toastNode.hidden = true; }, 2600);
  }

  function chooseQuality() {
    qualityIndex = (qualityIndex + 1) % qualityLevels.length;
    document.getElementById('btn-quality').textContent = `الجودة: ${qualityLevels[qualityIndex]}`;
    createParticles();
    showToast(`جودة المشهد: ${qualityLevels[qualityIndex]}`);
  }

  function replayScene() {
    elapsed = 0;
    particles.forEach(p => { p.x = Math.random() * width; p.y = Math.random() * height; });
    showToast('بدأ المشهد من جديد.');
  }

  function downloadSnapshot() {
    let completed = false;
    const finishDownload = (href, shouldRevoke = false) => {
      if (completed) return;
      completed = true;
      try {
        const link = document.createElement('a');
        link.href = href;
        link.download = 'love-me-scene.png';
        link.click();
        if (shouldRevoke) window.setTimeout(() => URL.revokeObjectURL(href), 1500);
        showToast('حُفظت لقطة PNG.');
      } catch (error) {
        if (shouldRevoke) URL.revokeObjectURL(href);
        console.warn('تعذر تنزيل لقطة PNG:', error);
        showToast('تعذر حفظ لقطة PNG.');
      }
    };
    const fallbackToDataUrl = () => {
      if (completed) return;
      try {
        const dataUrl = canvas.toDataURL('image/png');
        if (!dataUrl || dataUrl === 'data:,') throw new Error('Canvas returned an empty image.');
        finishDownload(dataUrl);
      } catch (error) {
        completed = true;
        console.warn('تعذر إنشاء صورة PNG:', error);
        showToast('تعذر حفظ الصورة في هذا المتصفح.');
      }
    };

    if (typeof canvas.toBlob !== 'function') {
      fallbackToDataUrl();
      return;
    }

    try {
      canvas.toBlob(blob => {
        if (completed) return;
        if (!blob) { fallbackToDataUrl(); return; }
        finishDownload(URL.createObjectURL(blob), true);
      }, 'image/png');
      window.setTimeout(fallbackToDataUrl, 500);
    } catch (error) {
      fallbackToDataUrl();
    }
  }

  async function toggleRecording() {
    if (isRecording && recorder) {
      recorder.stop();
      return;
    }
    if (!canvas.captureStream || !window.MediaRecorder) {
      showToast('تسجيل WebM غير مدعوم في هذا المتصفح.');
      return;
    }
    const formats = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mimeType = formats.find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) { showToast('لا يتوفر ترميز WebM في هذا المتصفح.'); return; }
    try {
      if (!audioContext) ensureAudioGraph();
      const stream = canvas.captureStream(30);
      if (recordDestination) recordDestination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
      recordChunks = [];
      recorder = new MediaRecorder(stream, { mimeType });
      recorder.addEventListener('dataavailable', event => { if (event.data && event.data.size) recordChunks.push(event.data); });
      recorder.addEventListener('stop', () => {
        const blob = new Blob(recordChunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'love-me-scene.webm';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 3000);
        stream.getTracks().forEach(track => track.stop());
        isRecording = false;
        setRecordButton(false);
        showToast('اكتمل تسجيل WebM وحُفظ على جهازك.');
      });
      recorder.addEventListener('error', () => {
        isRecording = false;
        setRecordButton(false);
        showToast('تعذر تسجيل المشهد.');
      });
      recorder.start(300);
      isRecording = true;
      setRecordButton(true);
      showToast('بدأ تسجيل المشهد. اضغط «إيقاف التسجيل» عند الانتهاء.');
    } catch (error) {
      console.warn('فشل التسجيل:', error);
      showToast('تعذر بدء تسجيل WebM.');
    }
  }

  function setRecordButton(active) {
    const button = document.getElementById('btn-record');
    button.textContent = active ? 'إيقاف التسجيل' : 'تسجيل';
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (shell.requestFullscreen) {
        await shell.requestFullscreen();
      } else {
        showToast('ملء الشاشة غير متاح في هذا المتصفح.');
        return;
      }
    } catch (error) {
      showToast('تعذر تفعيل ملء الشاشة. جرّب من قائمة المتصفح.');
    }
  }

  function onScenePointer(event) {
    const rect = canvas.getBoundingClientRect();
    pointer = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height, active: true };
    if (!isStarted) startAudio();
    else if (scene === 'heart') audioEnergy = Math.min(1, audioEnergy + .25);
  }

  document.getElementById('btn-play').addEventListener('click', togglePlayback);
  document.getElementById('btn-mute').addEventListener('click', toggleMute);
  document.getElementById('btn-cinema').addEventListener('click', () => setCleanMode(true));
  document.getElementById('restore-clean').addEventListener('click', () => setCleanMode(false));
  document.getElementById('btn-ascii').addEventListener('click', () => setAsciiMode(!isAscii));
  startPrompt.addEventListener('click', async () => { if (!isStarted) await startAudio(); });
  canvas.addEventListener('pointerdown', onScenePointer, { passive: true });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse') {
      const rect = canvas.getBoundingClientRect();
      pointer = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height, active: true };
    }
  }, { passive: true });
  canvas.addEventListener('pointerleave', () => { pointer.active = false; });
  fileInput.addEventListener('change', handleFileSelection);
  seekBar.addEventListener('input', event => seekTo(event.target.value));
  messageChoices.addEventListener('click', event => {
    const button = event.target.closest('[data-message]');
    if (button) setMessage(button.dataset.message);
  });
  sceneTabs.addEventListener('click', event => {
    const button = event.target.closest('[data-scene]');
    if (!button) return;
    if (button.dataset.scene === 'home') {
      setScene('heart');
      setAsciiMode(false);
    } else {
      setScene(button.dataset.scene);
    }
  });
  document.getElementById('btn-pause-scene').addEventListener('click', () => {
    isPaused = !isPaused;
    document.getElementById('btn-pause-scene').textContent = isPaused ? 'تشغيل' : 'إيقاف';
    document.getElementById('btn-pause-scene').setAttribute('aria-pressed', String(isPaused));
  });
  document.getElementById('btn-replay').addEventListener('click', replayScene);
  document.getElementById('btn-quality').addEventListener('click', chooseQuality);
  document.getElementById('btn-snapshot').addEventListener('click', downloadSnapshot);
  document.getElementById('btn-record').addEventListener('click', toggleRecording);
  document.getElementById('btn-fullscreen-main').addEventListener('click', toggleFullscreen);
  document.getElementById('btn-fullscreen-alt').addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    document.getElementById('btn-fullscreen-alt').textContent = document.fullscreenElement ? 'إنهاء ملء الشاشة' : 'ملء الشاشة';
    const fullButton = document.getElementById('btn-fullscreen-main');
    const label = document.fullscreenElement ? 'إنهاء ملء الشاشة' : 'ملء الشاشة';
    fullButton.setAttribute('aria-label', label);
    fullButton.title = label;
  });

  document.addEventListener('keydown', event => {
    const tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target.isContentEditable) return;
    const key = event.key.toLowerCase();
    if (key === 'h') { event.preventDefault(); setCleanMode(!shell.classList.contains('clean-view')); }
    else if (key === 'f') { event.preventDefault(); toggleFullscreen(); }
    else if (key === 'r' && isAscii) { event.preventDefault(); replayScene(); }
    else if (key === 's' && isAscii) { event.preventDefault(); downloadSnapshot(); }
    else if (key === ' ' && isAscii) {
      event.preventDefault();
      document.getElementById('btn-pause-scene').click();
    } else if (key === 'a') { setAsciiMode(!isAscii); }
  });

  window.addEventListener('resize', setCanvasSize, { passive: true });
  window.addEventListener('beforeunload', () => {
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    if (frameId) window.cancelAnimationFrame(frameId);
  });

  const params = new URLSearchParams(window.location.search);
  const requestedScene = params.get('scene');
  if (requestedScene === 'heart' || requestedScene === 'tulip') {
    setScene(requestedScene);
    setAsciiMode(true);
  } else {
    setScene('heart');
  }
  updatePlayerUi();
  setCanvasSize();
  frameId = window.requestAnimationFrame(animate);
})();
