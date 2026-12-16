import Cryogenesis from "./components/cryogenesis";
import React from "react";
import { Routes, Route } from "react-router-dom";
import Navbar from "./components/navbar";
import Hero from "./components/hero";
import Contact from "./components/contact";
import Footer from "./components/footer";
import ForexCalculator from "./components/forexCalculator";
import LeverageCalculator from "./components/leverageCalculator";
import News from "./components/news";
import Journal from "./components/journal";
import Login from "./components/login";
import Register from "./components/register";
import ProtectedRoute from "./components/protectedRoute";

const Home: React.FC = () => (
  <>
    <Hero />
  </>
);

const App: React.FC = () => {
  const [session, setSession] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    const controller = new AbortController();
    let timer: number | undefined;
    fetch('/api/auth/login', { cache: 'no-store', signal: controller.signal })
      .then(response => response.json())
      .then(({ expiresAt }) => {
        if (controller.signal.aborted) return;
        const remaining = expiresAt - Date.now();
        setSession(remaining > 0);
        if (remaining > 0) timer = window.setTimeout(() => setSession(false), remaining);
      })
      .catch(() => { if (!controller.signal.aborted) setSession(false); });
    const changed = (e: StorageEvent) => {
      if (e.key === 'session-change') window.location.reload();
    };
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('storage', changed);
    window.addEventListener('pageshow', restored);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('storage', changed);
      window.removeEventListener('pageshow', restored);
    };
  }, []);
  return (
    <div className="app">
      <Navbar isLoggedIn={session === true} />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/leverage-calculator" element={<LeverageCalculator />} />
          <Route path="/calculator" element={<ForexCalculator />} />
          <Route path="/news" element={<News />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/cryogenesis" element={<ProtectedRoute session={session}><Cryogenesis /></ProtectedRoute>} />
          <Route path="/journal" element={<ProtectedRoute session={session}><Journal /></ProtectedRoute>} />
          <Route path="/contact" element={<Contact />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
};

export default App;
