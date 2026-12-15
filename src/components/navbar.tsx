import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import styles from './styles/navbar.module.css';

const Navbar: React.FC = () => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(() => Boolean(localStorage.getItem('token')));
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsDropdownOpen(false);
        setIsMobileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const closeMenus = () => {
    setIsDropdownOpen(false);
    setIsMobileMenuOpen(false);
  };

  const handleLogout = () => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistration('/cryogenesis')
        .then(worker=>worker?.pushManager.getSubscription())
        .then(sub=>sub?.unsubscribe()).catch(()=>undefined);
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setIsLoggedIn(false);
    closeMenus();
    navigate('/');
  };

  return (
    <header className={styles.header}>
      <div className={`container ${styles.row}`}>
        <Link to="/" className={styles.logo} aria-label="TraderCal home" onClick={closeMenus}>
          <img src="/logo.png" alt="" />
          <span>TraderCal</span>
        </Link>

        <button
          type="button"
          className={styles.hamburger}
          onClick={() => setIsMobileMenuOpen(open => !open)}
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
          <Link to="/" onClick={closeMenus}>Home</Link>
          <div className={styles.dropdown} ref={dropdownRef}>
            <button
              type="button"
              className={styles.dropdownToggle}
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
              <Link to="/leverage-calculator" onClick={closeMenus}>Leverage Calculator</Link>
              <Link to="/calculator" onClick={closeMenus}>Forex/Indices Calculator</Link>
            </div>
          </div>
          <Link to="/news" onClick={closeMenus}>News</Link>
          {isLoggedIn && <Link to="/cryogenesis" onClick={closeMenus}>Cryogenesis</Link>}
          {isLoggedIn && <Link to="/journal" onClick={closeMenus}>Journal</Link>}
          <Link to="/contact" onClick={closeMenus}>Feedback</Link>
          {isLoggedIn ? (
            <button type="button" onClick={handleLogout} className={styles.logoutButton}>Logout</button>
          ) : (
            <>
              <Link to="/login" className={styles.authLink} onClick={closeMenus}>Login</Link>
              <Link to="/register" className={styles.authLink} onClick={closeMenus}>Register</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
};

export default Navbar;
