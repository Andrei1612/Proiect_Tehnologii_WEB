import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { startTransition } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { EmptyState, ErrorNotice, Icon, Loading } from './ui';
export function CustomerRoute() {
  const { user, loading, error, restore } = useAuth();
  const location = useLocation();
  if (loading) return <Loading text="Se verifică sesiunea…" />;
  if (error) return <ErrorNotice error={error} retry={restore} />;
  if (!user)
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  if (user.role !== 'CUSTOMER')
    return (
      <EmptyState title="Această pagină este pentru clienți">
        Ești autentificat într-un cont de{' '}
        {user.role === 'SELLER' ? 'vânzător' : 'administrator'}. Poți explora
        catalogul sau te poți deconecta pentru a folosi un cont de client.
      </EmptyState>
    );
  return <Outlet key={user.id} />;
}
export default function Layout() {
  const { user, logout, loading } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  function leave() {
    // Keep the auth update and router navigation in the same transition.
    // Otherwise the old protected route can redirect to /login first.
    startTransition(() => {
      logout();
      navigate('/catalog', { replace: true });
    });
  }
  return (
    <>
      <a className="skip-link" href="#main">
        Sari la conținut
      </a>
      <div className="top-strip">
        <span>Mai multe magazine. Un singur loc.</span>
        <span>Descoperă · Alege · Comandă</span>
      </div>
      <header className="site-header">
        <div className="header-inner">
          <Link to="/catalog" className="brand" aria-label="Piața — catalog">
            <span className="brand-mark">p.</span>piața
            <span className="brand-dot">®</span>
          </Link>
          <nav className="main-nav" aria-label="Navigare principală">
            <NavLink to="/catalog">
              <Icon name="grid" />
              Catalog
            </NavLink>
            {user?.role === 'CUSTOMER' && (
              <NavLink to="/orders">
                <Icon name="box" />
                Comenzile mele
              </NavLink>
            )}
          </nav>
          <div className="account-nav">
            {user ? (
              <>
                <span className="account-name">
                  <Icon name="user" />
                  {user.name}
                </span>
                <button className="text-button logout" onClick={leave}>
                  Ieșire
                </button>
              </>
            ) : (
              !loading && (
                <Link
                  className="login-link"
                  to="/login"
                  state={{ from: location.pathname + location.search }}
                >
                  <Icon name="user" />
                  Intră în cont
                </Link>
              )
            )}
            {(!user || user.role === 'CUSTOMER') && (
              <NavLink
                to="/cart"
                className="cart-link"
                aria-label={`Coș, ${count} produse`}
              >
                <Icon name="bag" />
                <span>Coș</span>
                <span className="cart-count">{count}</span>
              </NavLink>
            )}
          </div>
        </div>
      </header>
      <main id="main" className="main-container">
        <Outlet />
      </main>
      <footer className="site-footer">
        <Link to="/catalog" className="brand">
          piața.
        </Link>
        <p>Un loc pentru toate descoperirile tale.</p>
        <span>Proiect educațional · Fără plăți reale</span>
      </footer>
    </>
  );
}
