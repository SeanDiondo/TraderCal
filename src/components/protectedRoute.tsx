import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';

export default function ProtectedRoute({ session, children }: {
  session: boolean | null;
  children: ReactNode;
}) {
  if (session === null) return <p className="container" role="status">Checking session…</p>;
  return session ? children : <Navigate to="/login" replace />;
}
