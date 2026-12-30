import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ErrorNotice, Icon, Loading } from '../components/ui';

export default function AuthPage({ register = false }) {
  const { user, loading, signIn } = useAuth();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const from = location.state?.from;
  const destination =
    typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    !/^\/(login|register)(\/|\?|$)/.test(from)
      ? from
      : '/catalog';
  if (loading) return <Loading text="Se verifică sesiunea…" />;
  if (user) return <Navigate to={destination} replace />;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(null);
    try {
      await signIn(register ? 'register' : 'login', form);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-layout" key={register ? 'register' : 'login'}>
      <aside className="auth-story">
        <span className="eyebrow">Bine ai venit în piața.</span>
        <h1>
          Tot ce cauți.
          <br />
          <em>Mai aproape.</em>
        </h1>
        <p>
          Descoperă produse de la mai mulți vânzători și urmărește fiecare
          comandă, de la primul click până la livrare.
        </p>
        <div className="story-art">
          <Icon name="bag" />
          <span>
            O lume de
            <br />
            posibilități.
          </span>
        </div>
        <span className="story-note">Alegeri inspirate, în fiecare zi.</span>
      </aside>
      <section className="auth-form">
        <p className="eyebrow">Contul tău</p>
        <h2>{register ? 'Hai să ne cunoaștem.' : 'Bine ai revenit.'}</h2>
        <p className="muted">
          {register
            ? 'Creează un cont și începe să explorezi.'
            : 'Intră în cont pentru a continua descoperirile.'}
        </p>
        <ErrorNotice error={error} />
        <form onSubmit={submit} key={register ? 'register' : 'login'}>
          {register && (
            <label>
              Nume
              <input
                name="name"
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
                placeholder="Numele tău"
              />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={255}
              placeholder="tu@exemplu.ro"
            />
          </label>
          <label>
            Parolă
            <input
              name="password"
              type="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              required
              minLength={register ? 8 : 1}
              maxLength={128}
              placeholder={register ? 'Minimum 8 caractere' : 'Parola ta'}
            />
          </label>
          {register && (
            <fieldset className="role-picker">
              <legend>Cum vrei să folosești piața?</legend>
              <label>
                <input
                  type="radio"
                  name="role"
                  value="CUSTOMER"
                  defaultChecked
                />
                <span>
                  <strong>Client</strong>
                  <small>Descoperă și comandă</small>
                </span>
              </label>
              <label>
                <input type="radio" name="role" value="SELLER" />
                <span>
                  <strong>Vânzător</strong>
                  <small>Publică produse</small>
                </span>
              </label>
            </fieldset>
          )}
          <button className="button full" disabled={busy}>
            {busy
              ? 'Se procesează…'
              : register
                ? 'Creează contul'
                : 'Intră în cont'}
            <Icon name="arrow" />
          </button>
        </form>
        <p className="auth-switch">
          {register ? 'Ai deja un cont?' : 'Ești nou aici?'}{' '}
          <Link
            to={register ? '/login' : '/register'}
            state={location.state}
            onClick={() => setError(null)}
          >
            {register ? 'Autentifică-te' : 'Creează un cont'}
          </Link>
        </p>
        <div className="auth-footnote">
          <Icon name="check" />
          Datele contului tău sunt protejate.
        </div>
      </section>
    </div>
  );
}
