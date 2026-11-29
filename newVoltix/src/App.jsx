import { useEffect, useRef, useState } from 'react';

const LABEL_URL = 'textures/label.jpg';
const FALLBACK_IMG = 'images/voltix-can.webp';

// Straight off the back of the can (per 250 ml). Caffeine comes from the ingredients line.
const NUTRITION = [
  { name: 'Energy', v: 110, u: 'kcal' },
  { name: 'Total carbohydrate', v: 27, u: 'g' },
  { name: 'Sugars', v: 24, u: 'g', sub: true },
  { name: 'Protein', v: 0, u: 'g' },
  { name: 'Total fat', v: 0, u: 'g' },
  { name: 'Sodium', v: 120, u: 'mg' },
  { name: 'Caffeine', v: 32, u: 'mg' },
  { name: 'Vitamin B3 (niacin)', v: 16, u: 'mg', rda: 100 },
  { name: 'Vitamin B6', v: 1.7, u: 'mg', rda: 100 },
  { name: 'Vitamin B12', v: 2.4, u: 'mcg', rda: 100 },
];

const BENEFITS = [
  { icon: 'bolt', title: 'Instant energy', value: '32 mg', note: 'caffeine per can', text: 'A measured caffeine lift with 24 g of sugars to get you moving fast.' },
  { icon: 'leaf', title: 'B vitamins', value: '100%', note: 'RDA of B3, B6, B12', text: 'Niacin, B6 and B12, each at a full day’s recommended amount in one can.' },
  { icon: 'focus', title: 'Improves focus', value: '+ taurine', note: 'with caffeine', text: 'The classic pairing behind every energy drink, in a lighter 250 ml slim can.' },
  { icon: 'drop', title: 'Zero artificial colors', value: '0', note: 'artificial colors', text: 'Citrus flavor from natural and nature-identical sources, nothing dyed.' },
];

const MOMENTS = ['Morning commute', 'Study sessions', 'Game nights', 'Pre-workout', 'Long drives'];

const SECTIONS = [
  { id: 'top', label: 'Intro' },
  { id: 'benefits', label: 'Benefits' },
  { id: 'flavor', label: 'Flavor' },
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'find', label: 'Find a store' },
];

const NAV = [
  { id: 'benefits', label: 'Benefits' },
  { id: 'flavor', label: 'Flavor' },
  { id: 'nutrition', label: 'Nutrition' },
];

function Icon({ name, size = 28 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  if (name === 'bolt') return <svg {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" fill="currentColor" stroke="none" /></svg>;
  if (name === 'leaf') return <svg {...p}><path d="M20 4c-9 0-15 4.5-15 11a5 5 0 0 0 5 5c6.5 0 10-6 10-16Z" /><path d="M4 20c3-5 6-8 11-11" /></svg>;
  if (name === 'focus') return <svg {...p}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.2" /><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" /></svg>;
  if (name === 'drop') return <svg {...p}><path d="M12 3c3.5 4.4 6 7.8 6 11a6 6 0 0 1-12 0c0-3.2 2.5-6.6 6-11Z" /><path d="M9.5 14.5a2.6 2.6 0 0 0 2.5 2.5" /></svg>;
  if (name === 'warn') return <svg {...p}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4.5M12 17.2v.3" /></svg>;
  if (name === 'spin') return <svg {...p} width={18} height={18}><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" /><path d="M18 3v4h-4M6 21v-4h4" /></svg>;
  return null;
}

/* Painted background: brushed light shape behind the cans plus hand-drawn doodles around them.
   The 3D scene moves both through CSS variables on .paint as you scroll. */
const DOODLES = [
  // bubbles
  { d: 'M53 -62 a7 7 0 1 0 -14 0 a7 7 0 1 0 14 0' },
  { d: 'M64.5 -46 a4.5 4.5 0 1 0 -9 0 a4.5 4.5 0 1 0 9 0' },
  { d: 'M43 -38 a3 3 0 1 0 -6 0 a3 3 0 1 0 6 0' },
  { d: 'M69 -74 a3 3 0 1 0 -6 0 a3 3 0 1 0 6 0' },
  // lightning bolt
  { d: 'M-42 -50 L-55 -27 L-45 -27 L-53 -6 L-35 -33 L-45 -33 L-37 -50 Z' },
  // sparkle
  { d: 'M-52 26 Q-50 37 -40 39 Q-50 41 -52 52 Q-54 41 -64 39 Q-54 37 -52 26 Z' },
  // citrus slice
  { d: 'M66 26 a13 13 0 1 0 -26 0 a13 13 0 1 0 26 0' },
  { d: 'M62.5 26 a9.5 9.5 0 1 0 -19 0 a9.5 9.5 0 1 0 19 0' },
  { d: 'M53 26 L53 16.5 M53 26 L61 21.5 M53 26 L61 30.5 M53 26 L53 35.5 M53 26 L45 30.5 M53 26 L45 21.5' },
  // squiggle
  { d: 'M-34 68 q6 -7 12 0 t12 0 t12 0 t12 0 t12 0' },
  // spiral
  { d: 'M-64 -72 a3 3 0 1 1 3 3 a6 6 0 1 1 -6 -6 a9 9 0 1 1 9 9 a12 12 0 1 1 -12 -12' },
  // motion lines
  { d: 'M40 52 l15 -5 M42 60 l17 -5 M45 68 l12 -4' },
  // little crosses and dots
  { d: 'M72 -6 l6 6 m0 -6 l-6 6' },
  { d: 'M-74 6 l5 5 m0 -5 l-5 5' },
  { d: 'M-66 -12 a2.5 2.5 0 1 0 -5 0 a2.5 2.5 0 1 0 5 0' },
  { d: 'M30 -82 l4 -8 M38 -80 l7 -5 M26 -78 l-2 -8' },
];

function Paint({ section }) {
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <div className="paint" aria-hidden="true">
      <svg width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
          <filter id="brush" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.01 0.045" numOctaves="3" seed="3" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id="boil" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="1" seed="1" result="n">
              {!reduced && <animate attributeName="seed" values="1;2;3;4" dur="0.5s" repeatCount="indefinite" calcMode="discrete" />}
            </feTurbulence>
            <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" />
          </filter>
          <radialGradient id="paper" cx="45%" cy="45%" r="65%">
            <stop offset="0" stopColor="#f6f8f0" />
            <stop offset="0.7" stopColor="#e9eedf" />
            <stop offset="1" stopColor="#dfe7cf" />
          </radialGradient>
        </defs>
      </svg>
      <div className="blob">
        <svg viewBox="-110 -110 220 220" preserveAspectRatio="none">
          <path className="blob-under" filter="url(#brush)" d="M0 -96 C52 -98 96 -60 97 -4 C98 50 62 95 4 97 C-54 99 -97 58 -96 2 C-95 -52 -54 -94 0 -96 Z" transform="rotate(4) scale(1.022 1.01)" />
          <path className="blob-main" filter="url(#brush)" d="M0 -96 C52 -98 96 -60 97 -4 C98 50 62 95 4 97 C-54 99 -97 58 -96 2 C-95 -52 -54 -94 0 -96 Z" />
        </svg>
      </div>
      <div className="doodles">
        <svg key={section} viewBox="-100 -100 200 200">
          <g filter="url(#boil)">
            {DOODLES.map((x, i) => (
              <path key={i} d={x.d} pathLength="1" style={{ '--i': i }} />
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
}

function Logo({ className = '' }) {
  return <span className={`logo ${className}`}>VOLTIX<sup>®</sup></span>;
}

const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('en-IN');

export default function App() {
  const canvasRef = useRef(null);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState('');
  const [per100, setPer100] = useState(false);

  // 3D scene: loaded on demand so the page still works if WebGL or three.js is unavailable.
  useEffect(() => {
    let scene;
    let cancelled = false;
    const failSafe = setTimeout(() => setReady(true), 9000);
    import('./scene/CanScene.js')
      .then(({ createCanScene }) => {
        if (cancelled) return;
        scene = createCanScene({
          canvas: canvasRef.current,
          labelUrl: LABEL_URL,
          onProgress: (p) => setProgress((x) => Math.max(x, p * 100)),
          onReady: () => { setProgress(100); setReady(true); },
        });
      })
      .catch((err) => {
        console.warn('3D scene unavailable, showing static can.', err);
        setFallback(true);
        setReady(true);
      });
    return () => { cancelled = true; clearTimeout(failSafe); scene?.dispose(); };
  }, []);

  // Loader bar creeps forward while the texture loads.
  useEffect(() => {
    if (ready) return;
    const id = setInterval(() => setProgress((p) => (p < 88 ? p + (88 - p) * 0.08 : p)), 120);
    return () => clearInterval(id);
  }, [ready]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: '-45% 0px -50% 0px' }
    );
    document.querySelectorAll('main section[id]').forEach((s) => io.observe(s));
    return () => { window.removeEventListener('scroll', onScroll); io.disconnect(); };
  }, []);

  useEffect(() => { document.documentElement.classList.toggle('no3d', fallback); }, [fallback]);

  // Section content animates in once its section is the one on screen.
  useEffect(() => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.classList.add('anim');
  }, []);
  const inCls = (id) => (active === id ? ' in' : '');

  const k = per100 ? 0.4 : 1;

  return (
    <>
      <div className={`loader ${ready ? 'done' : ''}`} aria-hidden={ready}>
        <Logo />
        <div className="bar"><i style={{ width: `${progress}%` }} /></div>
        <p>Chilling the can…</p>
      </div>

      <Paint section={active} />

      <canvas ref={canvasRef} className={`stage ${fallback ? 'off' : ''}`} aria-hidden="true" />

      <header className={`nav ${scrolled ? 'solid' : ''}`}>
        <a href="#top" className="nav-logo" aria-label="Voltix home"><Logo /></a>
        <nav aria-label="Sections">
          {NAV.map((n) => (
            <a key={n.id} href={`#${n.id}`} className={active === n.id ? 'on' : ''}>{n.label}</a>
          ))}
        </nav>
        <a href="#find" className="btn btn-lime btn-sm">Find a store</a>
      </header>

      <nav className="dots" aria-label="Jump to section">
        {SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className={active === s.id ? 'on' : ''} aria-label={s.label} aria-current={active === s.id ? 'true' : undefined}>
            <span>{s.label}</span>
          </a>
        ))}
      </nav>

      <main>
        <section id="top" className={`hero${inCls('top')}`} data-can="x:0.2;y:0.01;rx:0.08;s:0.9;spin:1;glow:1;ca:1;bx:1.12;by:0.5;bw:1;bh:1.2;brot:-14" data-can-m="x:0;y:0.12;rx:0.08;s:0.6;spin:1;glow:1;ca:1;bx:0.5;by:0.33;bw:0.55;bh:0.48;brot:-8">
          {fallback && <img className="fallback-can" src={FALLBACK_IMG} alt="Voltix Electric Citrus can" />}
          <div className="drag" data-drag>
            {!fallback && <span className="hint"><Icon name="spin" /> Drag to spin</span>}
          </div>
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <h1>Electric<br />Citrus</h1>
              <p>Sparkling energy drink with caffeine, taurine and B vitamins. One slim 250 ml can, best ice cold.</p>
              <div className="actions">
                <a href="#find" className="btn btn-lime">Find a store</a>
                <a href="#nutrition" className="btn btn-ghost">What’s inside</a>
              </div>
              <dl className="hero-stats">
                <div><dt>Energy</dt><dd>110<small>kcal</small></dd></div>
                <div><dt>Caffeine</dt><dd>32<small>mg</small></dd></div>
                <div><dt>B3 · B6 · B12</dt><dd>100<small>% RDA</small></dd></div>
              </dl>
            </div>
          </div>
        </section>

        <section id="benefits" className={`section${inCls('benefits')}`} data-can="x:0.25;y:0;ry:-0.1;rz:-0.14;s:0.86;glow:0.5;bx:1.18;by:0.55;bw:1;bh:1.15;brot:10" data-can-m="x:0;y:0.24;ry:-0.1;rz:-0.12;s:0.48;glow:0.5;bx:0.5;by:0.26;bw:0.5;bh:0.42;brot:6">
          <div className="wrap">
            <div className="panel col-left">
              <h2>Built for the long afternoon.</h2>
              <p className="lead">Four promises on the label, and the numbers behind each one.</p>
              <ul className="benefits">
                {BENEFITS.map((b) => (
                  <li key={b.title}>
                    <span className="ico"><Icon name={b.icon} /></span>
                    <div>
                      <h3>{b.title}</h3>
                      <p>{b.text}</p>
                    </div>
                    <span className="val">{b.value}<small>{b.note}</small></span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="flavor" className={`section${inCls('flavor')}`} data-can="x:-0.2;y:0.17;rz:1.95;s:0.62;glow:0.35;pour:1;gx:-0.31;gy:-0.38;gs:0.9;bx:-0.18;by:0.45;bw:1;bh:1.2;brot:16" data-can-m="x:0.1;y:0.3;rz:1.95;s:0.42;glow:0.35;pour:1;gx:-0.17;gy:0;gs:0.5;bx:0.45;by:0.27;bw:0.52;bh:0.44;brot:-6">
          <div className="wrap">
            <div className="panel col-right">
              <h2>Sharp citrus.<br />Fine bubbles.<br />Ice cold.</h2>
              <p className="lead">Electric Citrus rides a bright citrus flavor on lively carbonation. Crack it straight from the fridge for the full fizz.</p>
              <ul className="chips" aria-label="Good for">
                {MOMENTS.map((m, i) => <li key={m} style={{ '--i': i }}>{m}</li>)}
              </ul>
              <dl className="specs">
                <div><dt>Format</dt><dd>250 ml slim can</dd></div>
                <div><dt>Style</dt><dd>Sparkling</dd></div>
                <div><dt>Flavor</dt><dd>Natural &amp; nature-identical citrus</dd></div>
              </dl>
            </div>
          </div>
        </section>

        <section id="nutrition" className={`section nutrition${inCls('nutrition')}`} data-can="x:0.31;y:0;ry:0.5;s:1;glow:0.25;bx:1.3;by:0.5;bw:0.9;bh:1.2;brot:-8" data-can-m="x:0;y:0.22;ry:0.5;s:0.55;glow:0.25;bx:0.5;by:0.26;bw:0.5;bh:0.44;brot:4">
          <div className="wrap">
            <div className="panel col-wide">
              <h2>Read the back of the can.</h2>
              <p className="lead">Nutrition facts, straight off the label.</p>
              <div className="toggle" role="group" aria-label="Serving size">
                <button type="button" aria-pressed={!per100} onClick={() => setPer100(false)}>Per can · 250 ml</button>
                <button type="button" aria-pressed={per100} onClick={() => setPer100(true)}>Per 100 ml</button>
              </div>
              <div className="nf-grid">
              <table className="nf">
                <thead><tr><th scope="col">Nutrient</th><th scope="col">Amount</th><th scope="col">% RDA</th></tr></thead>
                <tbody>
                  {NUTRITION.map((r) => (
                    <tr key={r.name} className={r.sub ? 'sub' : ''}>
                      <th scope="row">{r.name}</th>
                      <td><span className="nowrap">{fmt(r.v * k)} {r.u}</span></td>
                      <td>{r.rda ? `${fmt(r.rda * k)}%` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="nf-side">
              <p className="ingredients"><strong>Ingredients:</strong> Carbonated water, sugar, citric acid (INS 330), taurine, caffeine (32 mg/250 ml), vitamins (B3, B6, B12), natural &amp; nature-identical flavor (citrus), preservative (INS 211).</p>
              <div className="caution">
                <Icon name="warn" size={22} />
                <p><strong>High caffeine content (32 mg per 250 ml).</strong> Not recommended for children, pregnant or lactating women, and people sensitive to caffeine.</p>
              </div>
              </div>
              </div>
            </div>
          </div>
        </section>

        <section id="find" className={`section find${inCls('find')}`} data-can="x:0;y:0.14;rx:0.32;s:0.6;spin:1;glow:1;crack:1;cb:1;bx:0.5;by:0.14;bw:0.8;bh:0.46;brot:0" data-can-m="x:0;y:0.2;rx:0.3;s:0.48;spin:1;glow:1;crack:1;cb:1;bx:0.5;by:0.26;bw:0.62;bh:0.42;brot:0">
          <div className="wrap">
            <div className="find-copy panel">
              <h2>Crack one open.</h2>
              <p className="lead">Voltix Electric Citrus, 250 ml. In the fridge aisle near you.</p>
              <div className="actions center">
                <a href="#find" className="btn btn-lime">Find a store</a>
                <a href="#find" className="btn btn-ghost">Shop online</a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="wrap foot-grid">
          <div>
            <Logo />
            <p>Sparkling energy drink · Electric Citrus</p>
          </div>
          <nav aria-label="Footer">
            {NAV.map((n) => <a key={n.id} href={`#${n.id}`}>{n.label}</a>)}
            <a href="#find">Find a store</a>
          </nav>
          <p className="fine">Contains caffeine. Not recommended for children, pregnant or lactating women, and people sensitive to caffeine. © 2026 Voltix.</p>
        </div>
      </footer>
    </>
  );
}
