import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-5xl font-bold text-primary">404</p>
      <p className="text-ink-muted">This page doesn't exist.</p>
      <Link to="/dashboard" className="btn-primary">Go to dashboard</Link>
    </div>
  );
}
