import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import AuthHero from '../components/AuthHero.jsx';
import Message from '../components/Message.jsx';

const TRIES_BEFORE_HELP = 3;

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [failedTries, setFailedTries] = useState(0);
  const successText = location.state && location.state.message ? location.state.message : '';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorText, setErrorText] = useState('');
  const [sending, setSending] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(formEvent) {
    formEvent.preventDefault();
    setErrorText('');
    setSending(true);
    try {
      await login(email, password);
      navigate('/');
    } catch (error) {
      if (error.data && error.data.needsVerification) {
        navigate('/verify-email', { state: { email: error.data.email } });
        return;
      }
      if (error.status === 401) {
        setFailedTries(failedTries + 1);
      }
      setErrorText(error.message);
      setSending(false);
    }
  }

  return (
    <div className="auth-screen">
      <AuthHero />
      <section className="auth-page">
        <div className="card">
          <h1>Log in</h1>
          <p className="page-intro">Welcome back to Campus Events.</p>
          <Message type="success" text={errorText ? '' : successText} />
          <Message type="error" text={errorText} />
          <form onSubmit={handleSubmit} className="form">
            <label>
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </label>
            <label>
              Password
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            </label>
            {failedTries >= TRIES_BEFORE_HELP ? (
              <Link className="forgot-link" to="/forgot-password" state={{ email: email }}>Forgot your password?</Link>
            ) : null}
            <button type="submit" disabled={sending}>{sending ? 'Logging in...' : 'Log in'}</button>
          </form>
        </div>
        <p className="auth-switch">
          No account yet? <Link to="/register">Create one</Link>
        </p>
      </section>
    </div>
  );
}
