import { Link } from 'react-router-dom';
import styles from './styles/Footer.module.css';

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.row}`}>
        <Link to="/" className={styles.brand}><img src="/favicon.svg" width="26" height="26" alt="" />TraderCal</Link>
        <nav aria-label="Footer">
          <Link to="/leverage-calculator">Leverage</Link>
          <Link to="/calculator">Forex &amp; indices</Link>
          <Link to="/news">News</Link>
          <Link to="/contact">Feedback</Link>
        </nav>
        <small>&copy; {new Date().getFullYear()} TraderCal</small>
      </div>
    </footer>
  );
}
