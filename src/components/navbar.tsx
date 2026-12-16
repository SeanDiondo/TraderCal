import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import styles from './styles/navbar.module.css';

const Navbar = ({ isLoggedIn }: { isLoggedIn: boolean }) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const toggleTheme = () => {
    const theme = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try { localStorage.setItem('tradercal-theme', theme); } catch { /* Session only */ }
  };

  useEffect(() => {
    const handleClickOutside = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) setIsMobileMenuOpen(false);
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isDropdownOpen) {
          dropdownRef.current?.querySelector('button')?.focus();
          setIsDropdownOpen(false);
          return;
        }
        if (isMobileMenuOpen) menuButton.current?.focus();
        setIsMobileMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isDropdownOpen, isMobileMenuOpen]);

  const closeMenus = () => {
    setIsDropdownOpen(false);
    setIsMobileMenuOpen(false);
  };

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/auth/login', { method: 'DELETE' });
      if (!response.ok) throw Error();
    } catch {
      window.alert('Sign out failed. Check your connection and retry.');
      return;
    }
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistration('/cryogenesis')
        .then(worker=>worker?.pushManager.getSubscription())
        .then(sub=>sub?.unsubscribe()).catch(()=>undefined);
    }
    localStorage.setItem('session-change', String(Date.now()));
    window.location.replace('/');
  };

  return (
    <header ref={header} className={styles.header}
      onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) closeMenus(); }}>
      <div className={`container ${styles.row}`}>
        <Link to="/" className={styles.logo} aria-label="TraderCal home" onClick={closeMenus}>
          <img src="/favicon.svg" alt="" />
          <span>TraderCal</span>
        </Link>

        <button className={styles.theme} type="button" onClick={toggleTheme}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={dark ? 'Light mode' : 'Dark mode'}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {dark ? <><circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></>
              : <path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z" />}
          </svg>
        </button>
        <button
          type="button" ref={menuButton}
          className={styles.hamburger}
          onClick={() => { setIsDropdownOpen(false); setIsMobileMenuOpen(open => !open); }}
          aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isMobileMenuOpen}
          aria-controls="primary-navigation"
        >
          <span className={`${styles.hamburgerLine} ${isMobileMenuOpen ? styles.hamburgerLineOpen : ''}`} />
          <span className={`${styles.hamburgerLine} ${isMobileMenuOpen ? styles.hamburgerLineOpen : ''}`} />
          <span className={`${styles.hamburgerLine} ${isMobileMenuOpen ? styles.hamburgerLineOpen : ''}`} />
        </button>

        <nav
          id="primary-navigation"
          className={`${styles.nav} ${isMobileMenuOpen ? styles.navOpen : ''}`}
          aria-label="Primary navigation"
        >
          <NavLink to="/" onClick={closeMenus}>Home</NavLink>
          <div className={styles.dropdown} ref={dropdownRef}>
            <button
              type="button"
              className={styles.dropdownToggle}
              data-active={pathname.endsWith('calculator')}
              onClick={() => setIsDropdownOpen(open => !open)}
              aria-expanded={isDropdownOpen}
              aria-controls="calculator-menu"
            >
              Calculator
              <span className={`${styles.arrow} ${isDropdownOpen ? styles.arrowOpen : ''}`} aria-hidden="true" />
            </button>
            <div
              id="calculator-menu"
              className={`${styles.dropdownMenu} ${isDropdownOpen ? styles.dropdownMenuOpen : ''}`}
            >
              <NavLink to="/leverage-calculator" onClick={closeMenus}>Leverage Calculator</NavLink>
              <NavLink to="/calculator" onClick={closeMenus}>Forex/Indices Calculator</NavLink>
            </div>
          </div>
          <NavLink to="/news" onClick={closeMenus}>News</NavLink>
          {isLoggedIn && <NavLink to="/cryogenesis" onClick={closeMenus}>Cryogenesis</NavLink>}
          {isLoggedIn && <NavLink to="/journal" onClick={closeMenus}>Journal</NavLink>}
          <NavLink to="/contact" onClick={closeMenus}>Feedback</NavLink>
          {isLoggedIn ? (
            <button type="button" onClick={handleLogout} className={styles.logoutButton}>Logout</button>
          ) : (
            <>
              <NavLink to="/login" className={styles.authLink} onClick={closeMenus}>Login</NavLink>
              <NavLink to="/register" className={styles.authLink} onClick={closeMenus}>Register</NavLink>
            </>
          )}
        </nav>
      </div>
    </header>
  );
};

export default Navbar;
