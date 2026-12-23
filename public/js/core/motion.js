const prefersReducedMotion = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initAmbientCanvas() {
  const canvas = document.getElementById('ambient-canvas');
  if (!canvas || prefersReducedMotion()) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let particles = [];
  const mouse = { x: -9999, y: -9999 };
  let animId = null;

  let particleRgb = '125, 211, 252';
  let lineRgb = '37, 99, 235';

  const syncThemeColors = () => {
    const styles = getComputedStyle(document.documentElement);
    particleRgb = styles.getPropertyValue('--particle-rgb').trim() || '125, 211, 252';
    lineRgb = styles.getPropertyValue('--particle-line-rgb').trim() || '37, 99, 235';
  };

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetCount = Math.min(62, Math.max(24, Math.floor((width * height) / 24000)));
    particles = Array.from({ length: targetCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.36,
      vy: (Math.random() - 0.5) * 0.36,
      r: Math.random() * 1.8 + 0.7,
      alpha: Math.random() * 0.45 + 0.22,
    }));
  }

  window.addEventListener('resize', resize);
  window.addEventListener(
    'mousemove',
    (e) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    },
    { passive: true }
  );

  // Watch data-theme attribute mutations to live-update canvas particle palette
  const observer = new MutationObserver(syncThemeColors);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  function frame() {
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;

      if (p.x < 0) p.x = width;
      if (p.x > width) p.x = 0;
      if (p.y < 0) p.y = height;
      if (p.y > height) p.y = 0;

      const dxm = p.x - mouse.x;
      const dym = p.y - mouse.y;
      const distM = Math.hypot(dxm, dym);
      if (distM > 0 && distM < 150) {
        const force = (150 - distM) / 150;
        p.x += (dxm / distM) * force * 0.8;
        p.y += (dym / distM) * force * 0.8;
      }

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${particleRgb}, ${p.alpha})`;
      ctx.fill();

      for (let j = i + 1; j < particles.length; j += 1) {
        const q = particles[j];
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 145) {
          const lineAlpha = (1 - dist / 145) * 0.16;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = `rgba(${lineRgb}, ${lineAlpha})`;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
      }
    }

    animId = requestAnimationFrame(frame);
  }

  syncThemeColors();
  resize();
  animId = requestAnimationFrame(frame);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(animId);
  };
}

export function bindSpotlightInteraction() {
  const reduced = prefersReducedMotion();
  document.addEventListener(
    'mousemove',
    (e) => {
      const card = e.target.closest?.('.spotlight-card');
      if (card) {
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        card.style.setProperty('--mouse-x', `${x}px`);
        card.style.setProperty('--mouse-y', `${y}px`);

        if (!reduced && rect.width > 120 && rect.height > 80) {
          const nx = (x / rect.width - 0.5) * 2;
          const ny = (y / rect.height - 0.5) * 2;
          card.style.setProperty('--tilt-x', `${(-ny * 3.2).toFixed(2)}deg`);
          card.style.setProperty('--tilt-y', `${(nx * 3.2).toFixed(2)}deg`);
        }
      }

      if (!reduced) {
        const magBtn = e.target.closest?.('.btn-primary, .btn-secondary');
        if (magBtn && !magBtn.disabled) {
          const r = magBtn.getBoundingClientRect();
          const mx = ((e.clientX - r.left) / r.width - 0.5) * 7;
          const my = ((e.clientY - r.top) / r.height - 0.5) * 5;
          magBtn.style.setProperty('--mag-x', `${mx.toFixed(1)}px`);
          magBtn.style.setProperty('--mag-y', `${my.toFixed(1)}px`);
        }
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'mouseleave',
    (e) => {
      const card = e.target.closest?.('.spotlight-card');
      if (card) {
        card.style.setProperty('--tilt-x', '0deg');
        card.style.setProperty('--tilt-y', '0deg');
      }
      const magBtn = e.target.closest?.('.btn-primary, .btn-secondary');
      if (magBtn) {
        magBtn.style.setProperty('--mag-x', '0px');
        magBtn.style.setProperty('--mag-y', '0px');
      }
    },
    true
  );

  // Kinetic shockwave ripple on button / card clicks
  document.addEventListener('pointerdown', (e) => {
    if (reduced) return;
    const target = e.target.closest?.('.btn, .hack-card, .landing-nav-pill');
    if (!target) return;
    const rip = document.createElement('span');
    rip.className = 'hf-ripple';
    rip.style.left = `${e.clientX}px`;
    rip.style.top = `${e.clientY}px`;
    document.body.appendChild(rip);
    setTimeout(() => rip.remove(), 580);
  });
}

export function animateStagger(container, selector = '.stagger-target') {
  if (!container || prefersReducedMotion()) return;
  const elements = container.querySelectorAll(selector);
  if (!elements.length) return;

  if (window.gsap) {
    window.gsap.fromTo(
      elements,
      { opacity: 0, y: 20, scale: 0.98 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.55,
        stagger: 0.048,
        ease: 'power3.out',
        clearProps: 'transform',
      }
    );
  }
}

export function animateHeroEntrance(root) {
  if (!root || prefersReducedMotion() || !window.gsap) return;
  const tl = window.gsap.timeline({ defaults: { ease: 'power3.out' } });
  const kicker = root.querySelector('.hero-kicker');
  const title = root.querySelector('.hero-title');
  const subtitle = root.querySelector('.hero-subtitle');
  const ctas = root.querySelector('.hero-cta-row');
  const telemetry = root.querySelector('.hero-telemetry');

  if (kicker) tl.fromTo(kicker, { opacity: 0, y: 16, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.44 });
  if (title) tl.fromTo(title, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.58 }, '-=0.22');
  if (subtitle) tl.fromTo(subtitle, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.46 }, '-=0.32');
  if (ctas) tl.fromTo(ctas, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.42 }, '-=0.25');
  if (telemetry) {
    tl.fromTo(
      telemetry,
      { opacity: 0, y: 28, scale: 0.95, rotateX: 6 },
      { opacity: 1, y: 0, scale: 1, rotateX: 0, duration: 0.72, clearProps: 'transform' },
      '-=0.48'
    );
  }
}

export function animateCounters(container) {
  if (!container) return;
  const counters = container.querySelectorAll('[data-count-to]');
  counters.forEach((el) => {
    const target = Number(el.dataset.countTo || 0);
    const suffix = el.dataset.countSuffix || '';
    if (prefersReducedMotion() || Number.isNaN(target)) {
      el.textContent = `${target}${suffix}`;
      return;
    }

    const state = { val: 0 };
    if (window.gsap) {
      window.gsap.to(state, {
        val: target,
        duration: 0.85,
        ease: 'power2.out',
        onUpdate: () => {
          el.textContent = `${Math.round(state.val)}${suffix}`;
        },
      });
    } else {
      el.textContent = `${target}${suffix}`;
    }
  });
}

export function dismissIntroSplash(delayMs = 1350) {
  const splash = document.getElementById('hf-intro-splash');
  if (!splash) return;
  if (prefersReducedMotion()) {
    splash.remove();
    return;
  }

  // Forge spark particle burst around the central logo
  const sparkCanvas = document.getElementById('intro-spark-canvas');
  let sparkRaf = null;
  if (sparkCanvas) {
    const ctx = sparkCanvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    sparkCanvas.width = w * dpr;
    sparkCanvas.height = h * dpr;
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cx = w / 2;
      const cy = h / 2 - 24;
      const sparks = Array.from({ length: 46 }, () => {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 4.4 + 1.4;
        return {
          x: cx + Math.cos(angle) * 26,
          y: cy + Math.sin(angle) * 26,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: Math.random() * 2.6 + 1,
          life: 1,
          decay: Math.random() * 0.018 + 0.012,
          color: Math.random() > 0.25 ? '56, 189, 248' : '245, 158, 11',
        };
      });

      const drawSparks = () => {
        ctx.clearRect(0, 0, w, h);
        let alive = false;
        for (const s of sparks) {
          if (s.life <= 0) continue;
          alive = true;
          s.x += s.vx;
          s.y += s.vy;
          s.vx *= 0.982;
          s.vy *= 0.982;
          s.life -= s.decay;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${s.color}, ${Math.max(0, s.life)})`;
          ctx.fill();
        }
        if (alive) sparkRaf = requestAnimationFrame(drawSparks);
      };
      sparkRaf = requestAnimationFrame(drawSparks);
    }
  }

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (sparkRaf) cancelAnimationFrame(sparkRaf);
    splash.classList.add('is-dismissed');
    setTimeout(() => splash.remove(), 750);
  };

  splash.addEventListener('click', finish, { once: true });
  setTimeout(finish, delayMs);
}

export function spawnSparkBurst(originEl) {
  if (prefersReducedMotion() || !originEl) return;
  const rect = originEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  const colors = ['#38bdf8', '#2563eb', '#06b6d4', '#10b981', '#f59e0b'];
  for (let i = 0; i < 16; i += 1) {
    const dot = document.createElement('span');
    dot.className = 'spark-particle';
    const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.35;
    const dist = 26 + Math.random() * 38;
    dot.style.left = `${cx}px`;
    dot.style.top = `${cy}px`;
    dot.style.background = colors[i % colors.length];
    dot.style.setProperty('--tx', `${Math.cos(angle) * dist}px`);
    dot.style.setProperty('--ty', `${Math.sin(angle) * dist}px`);
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 620);
  }
}

export function bindLiveCountdowns(container = document) {
  const nodes = container.querySelectorAll('[data-countdown-target]');
  if (!nodes.length) return () => {};

  const update = () => {
    const now = Date.now();
    nodes.forEach((el) => {
      const targetMs = new Date(el.dataset.countdownTarget).getTime();
      if (Number.isNaN(targetMs)) return;
      const diff = targetMs - now;
      if (diff <= 0) {
        el.innerHTML = `<span class="cd-seg cd-overdue">DEADLINE PASSED</span>`;
        return;
      }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      el.innerHTML = `
        <span class="cd-seg"><b>${String(d).padStart(2, '0')}</b><small>D</small></span>
        <span class="cd-sep">:</span>
        <span class="cd-seg"><b>${String(h).padStart(2, '0')}</b><small>H</small></span>
        <span class="cd-sep">:</span>
        <span class="cd-seg"><b>${String(m).padStart(2, '0')}</b><small>M</small></span>
        <span class="cd-sep">:</span>
        <span class="cd-seg"><b>${String(s).padStart(2, '0')}</b><small>S</small></span>
      `;
    });
  };

  update();
  const id = setInterval(update, 1000);
  return () => clearInterval(id);
}

export function animateUnlockPulse(el) {
  if (!el || prefersReducedMotion() || !window.gsap) return;
  window.gsap.to(el, {
    scale: 1.025,
    boxShadow: '0 0 0 2px rgba(16,185,129,0.6), 0 24px 70px rgba(16,185,129,0.28)',
    duration: 0.28,
    yoyo: true,
    repeat: 1,
    ease: 'power2.inOut',
  });
}
