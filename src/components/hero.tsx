import { Link } from 'react-router-dom';
import styles from './styles/Hero.module.css';

// Decorative candles, not a market feed.
const candles = [
  [275, 244], [246, 213], [215, 242], [244, 266], [265, 226], [224, 184],
  [186, 157], [157, 195], [196, 216], [214, 187], [186, 126], [124, 102],
  [102, 143], [142, 164], [162, 123], [124, 76], [74, 43],
];

export default function Hero() {
  return (
    <section className={`container ${styles.hero}`}>
      <div>
        <h1>Trading as a business</h1>
        <p>Plan your position size and risk before each trade. Track your results in the journal.</p>
        <nav aria-label="Trading calculators">
          <Link to="/leverage-calculator">
            <span>Leverage calculator<small>Futures · Position size and margin</small></span>
          </Link>
          <Link to="/calculator">
            <span>Forex &amp; indices calculator<small>Forex and commodities · Lot size and pip value</small></span>
          </Link>
        </nav>
      </div>
      <svg viewBox="0 0 540 340" aria-hidden="true">
        <defs>
          <pattern id="grid" width="60" height="48" patternUnits="userSpaceOnUse">
            <path d="M60 0H0V48" fill="none" stroke="var(--control)" />
          </pattern>
          <radialGradient id="edge"><stop offset="45%" stopColor="white" /><stop offset="100%" stopColor="white" stopOpacity="0" /></radialGradient>
          <mask id="fade"><rect width="540" height="340" fill="url(#edge)" /></mask>
        </defs>
        <rect width="540" height="340" fill="url(#grid)" mask="url(#fade)" />
        <path d="M8 296 Q126 286 189 232 T327 186 T532 94" fill="none" stroke="var(--muted)" strokeWidth="2" strokeDasharray="5 6" opacity=".5" />
        {candles.map(([open, close], i) => (
          <g key={i} transform={`translate(${30 + i * 30},${Math.min(open, close)})`}
            color={open > close ? 'var(--link)' : 'var(--danger)'}>
            <path d={`M0 -${10 + i % 3 * 6} V${Math.abs(close - open) + 12 + i % 4 * 3}`} stroke="currentColor" strokeWidth="2" />
            <rect x="-8" width="16" height={Math.abs(close - open)} rx="3" fill="currentColor" />
          </g>
        ))}
      </svg>
    </section>
  );
}
