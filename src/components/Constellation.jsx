import {
  useEffect, useLayoutEffect, useRef, useState,
} from 'react';
import propTypes from 'prop-types';

const LINK_DISTANCE = 120;
const LINK_COLOR = '183, 212, 238';
const DRIFT_PX_PER_SEC = 0.18 * 60;

const paletteFor = (variant) => (
  variant === 'field'
    ? ['#ffffff', '#f4f8fc', '#c5dff5', '#7eb6e0']
    : ['#ffffff', '#f3f7fb', '#d5e6f5', '#9ec8ea']
);

const particleCount = (variant, width, height) => {
  if (variant === 'field') return 120;
  const areaRatio = (width * height) / (1600 * 900);
  return Math.max(8, Math.round(32 * areaRatio));
};

const createParticles = (count, width, height, variant) => {
  const palette = paletteFor(variant);
  const field = variant === 'field';
  const minSize = field ? 1.2 : 0.5;
  const maxSize = field ? 3 : 1.8;

  return Array.from({ length: count }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = DRIFT_PX_PER_SEC * (0.45 + Math.random() * 0.7);
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: minSize + Math.random() * (maxSize - minSize),
      color: palette[Math.floor(Math.random() * palette.length)],
      alpha: 0.2 + Math.random() * 0.6,
      alphaSpeed: (0.08 + Math.random() * 0.12) * (Math.random() < 0.5 ? 1 : -1),
    };
  });
};

function Constellation({ id, variant }) {
  const canvasRef = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const frameId = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(frameId);
  }, []);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const context = canvas.getContext('2d');
    if (!context) return undefined;

    const field = variant === 'field';
    const linkOpacity = field ? 0.45 : 0.2;
    const linkWidth = field ? 1.2 : 0.5;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let particles = [];
    let frame = 0;
    let lastTime = 0;
    let alive = true;
    let onScreen = true;
    let pageVisible = document.visibilityState === 'visible';

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const bufferWidth = Math.floor(rect.width * dpr);
      const bufferHeight = Math.floor(rect.height * dpr);
      if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
        canvas.width = bufferWidth;
        canvas.height = bufferHeight;
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      const nextCount = particleCount(variant, rect.width, rect.height);
      if (particles.length !== nextCount) {
        particles = createParticles(nextCount, rect.width, rect.height, variant);
      }
      width = rect.width;
      height = rect.height;
    };

    const draw = (dt) => {
      if (!width || !height) return;
      const seconds = dt / 1000;
      context.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const star = particles[i];
        if (!reducedMotion && dt) {
          star.x += star.vx * seconds;
          star.y += star.vy * seconds;
          if (star.x < 0) star.x += width;
          else if (star.x > width) star.x -= width;
          if (star.y < 0) star.y += height;
          else if (star.y > height) star.y -= height;
          star.alpha += star.alphaSpeed * seconds;
          if (star.alpha > 0.8) {
            star.alpha = 0.8;
            star.alphaSpeed = -Math.abs(star.alphaSpeed);
          } else if (star.alpha < 0.2) {
            star.alpha = 0.2;
            star.alphaSpeed = Math.abs(star.alphaSpeed);
          }
        }

        for (let j = i + 1; j < particles.length; j += 1) {
          const other = particles[j];
          const dx = star.x - other.x;
          const dy = star.y - other.y;
          const distance = Math.hypot(dx, dy);
          if (distance < LINK_DISTANCE) {
            const fade = 1 - distance / LINK_DISTANCE;
            context.strokeStyle = `rgba(${LINK_COLOR}, ${linkOpacity * fade})`;
            context.lineWidth = linkWidth;
            context.beginPath();
            context.moveTo(star.x, star.y);
            context.lineTo(other.x, other.y);
            context.stroke();
          }
        }

        context.globalAlpha = star.alpha;
        context.fillStyle = star.color;
        context.beginPath();
        context.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        context.fill();
      }

      context.globalAlpha = 1;
    };

    const loop = (now) => {
      if (!alive || !onScreen || !pageVisible) {
        frame = 0;
        return;
      }
      const dt = lastTime ? Math.min(now - lastTime, 48) : 16;
      lastTime = now;
      draw(dt);
      frame = requestAnimationFrame(loop);
    };

    const syncActivity = () => {
      const running = alive && onScreen && pageVisible && !reducedMotion;
      if (running && !frame) {
        lastTime = 0;
        frame = requestAnimationFrame(loop);
      } else if (!running && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
        lastTime = 0;
      }
    };

    resize();
    draw(0);

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (reducedMotion) draw(0);
    });
    resizeObserver.observe(canvas);

    const intersectionObserver = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      syncActivity();
    });
    intersectionObserver.observe(canvas);

    const onVisibility = () => {
      pageVisible = document.visibilityState === 'visible';
      syncActivity();
    };
    document.addEventListener('visibilitychange', onVisibility);
    syncActivity();

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [variant]);

  return (
    <div
      id={id}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ease-out motion-reduce:transition-none ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

Constellation.propTypes = {
  id: propTypes.string.isRequired,
  variant: propTypes.string,
};

Constellation.defaultProps = {
  variant: undefined,
};

export default Constellation;
