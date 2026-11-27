import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Spinner } from './components/Bits';
import { BottomNav, LocalModeBanner } from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import Home from './pages/Home';

const Play = lazy(() => import('./pages/Play'));
const Results = lazy(() => import('./pages/Results'));
const LeaderboardPage = lazy(() => import('./pages/Leaderboard'));
const ProfilePage = lazy(() => import('./pages/Profile'));
const HowToPlay = lazy(() => import('./pages/HowToPlay'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  const location = useLocation();
  return (
    <>
      <LocalModeBanner />
      <ScrollToTop />
      <ErrorBoundary>
      <Suspense fallback={<Spinner />}>
        <div key={location.pathname} className="animate-fadein">
        <Routes location={location}>
          <Route path="/" element={<Home />} />
          <Route path="/play" element={<Play />} />
          <Route path="/results" element={<Results />} />
          <Route path="/results/:date" element={<Results />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/how-to-play" element={<HowToPlay />} />
          {/* Freeplay is intentionally not routable until it ships. */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </div>
      </Suspense>
      </ErrorBoundary>
      <BottomNav />
    </>
  );
}
