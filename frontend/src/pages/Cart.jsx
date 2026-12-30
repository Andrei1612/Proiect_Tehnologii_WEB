import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, requestKey } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useResource } from '../hooks/useResource';
import {
  EmptyState,
  ErrorNotice,
  Icon,
  Loading,
  money,
} from '../components/ui';

function readAttempt(key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    return typeof saved?.key === 'string' && typeof saved?.address === 'string'
      ? saved
      : null;
  } catch {
    return null;
  }
}
function CartRow({ item, locked, onChange, onDraft }) {
  const [quantity, setQuantity] = useState(String(item.quantity));
  const product = item.product;
  const unavailable = !product?.isActive || product.stock < item.quantity;
  return (
    <article className="cart-row">
      <span
        className={`cart-art art-${(product?.categoryId || 1) % 5}`}
        aria-hidden="true"
      >
        <Icon name="box" />
      </span>
      <div className="cart-product">
        <Link to={`/products/${item.productId}`}>
          <h2>{product?.title || 'Produs indisponibil'}</h2>
        </Link>
        <p>{product?.seller?.name}</p>
        <small>{money(product?.priceCents || 0)} / bucată</small>
        {unavailable && (
          <span className="stock-warning">
            {!product?.isActive
              ? 'Produs indisponibil'
              : `Stoc disponibil: ${product.stock}`}
          </span>
        )}
      </div>
      <form
        className="quantity-form"
        onSubmit={(event) => {
          event.preventDefault();
          onChange('PATCH', item.productId, { quantity: Number(quantity) });
        }}
      >
        <label>
          <span className="sr-only">Cantitate pentru {product?.title}</span>
          <input
            aria-label={`Cantitate pentru ${product?.title}`}
            type="number"
            min="1"
            max={Math.min(product?.stock || 1000, 1000)}
            step="1"
            required
            value={quantity}
            disabled={locked}
            onChange={(event) => {
              setQuantity(event.target.value);
              onDraft(item.productId, event.target.value);
            }}
          />
        </label>
        <button
          className="text-button"
          disabled={locked || Number(quantity) === item.quantity}
        >
          Actualizează
        </button>
      </form>
      <div className="cart-line-total">
        <strong>{money(item.lineTotalCents)}</strong>
        <button
          className="text-button danger"
          disabled={locked}
          onClick={() => onChange('DELETE', item.productId)}
          aria-label={`Elimină ${product?.title}`}
        >
          Elimină
        </button>
      </div>
    </article>
  );
}
export default function Cart() {
  const { user } = useAuth();
  const { refresh } = useCart();
  const resource = useResource('/cart');
  const navigate = useNavigate();
  const storageKey = `marketplace.checkout.${user.id}`;
  const [attempt, setAttempt] = useState(() => readAttempt(storageKey));
  const [address, setAddress] = useState(
    () => readAttempt(storageKey)?.address || '',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [drafts, setDrafts] = useState({});
  async function mutate(method, productId, body) {
    if (busy || attempt) return;
    setBusy(true);
    setError(null);
    try {
      await api(productId ? `/cart/items/${productId}` : '/cart', {
        method,
        body,
      });
      setDrafts({});
      resource.reload();
      await refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  async function checkout(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const current = attempt || { key: requestKey(), address: address.trim() };
    try {
      // Save before sending. A retry after a lost response/reload uses the same key and payload.
      sessionStorage.setItem(storageKey, JSON.stringify(current));
      setAttempt(current);
      const result = await api('/orders/checkout', {
        method: 'POST',
        headers: { 'Idempotency-Key': current.key },
        body: { shippingAddress: current.address },
      });
      sessionStorage.removeItem(storageKey);
      setAttempt(null);
      await refresh();
      navigate('/checkout/success', {
        replace: true,
        state: { orders: result.orders },
      });
    } catch (err) {
      // An explicit client rejection did not commit this checkout; its data can be corrected.
      if (
        err.status >= 400 &&
        err.status < 500 &&
        err.status !== 408 &&
        err.status !== 429
      ) {
        sessionStorage.removeItem(storageKey);
        setAttempt(null);
        resource.reload();
      }
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  if (resource.loading) return <Loading text="Pregătim coșul tău…" />;
  if (resource.error)
    return <ErrorNotice error={resource.error} retry={resource.reload} />;
  const cart = resource.data;
  const hasUnavailable = cart.items.some(
    (item) => !item.product?.isActive || item.quantity > item.product.stock,
  );
  const hasDrafts = cart.items.some(
    (item) =>
      drafts[item.productId] !== undefined &&
      Number(drafts[item.productId]) !== item.quantity,
  );
  if (!cart.items.length && !attempt)
    return (
      <EmptyState title="Coșul tău așteaptă o descoperire.">
        Produsele care îți plac își găsesc locul aici. Începe cu o vizită în
        catalog.
      </EmptyState>
    );
  return (
    <>
      <div className="page-heading">
        <p className="eyebrow">Aproape ale tale</p>
        <h1>
          Coșul tău<span className="heading-dot">.</span>
        </h1>
        <p className="muted">
          {cart.summary.totalQuantity} produse, alese de tine.
        </p>
      </div>
      <ErrorNotice error={error} />
      {attempt && (
        <div className="notice" role="status">
          Confirmarea acestui checkout este în curs. Dacă răspunsul s-a pierdut,
          apasă „Verifică și reîncearcă”; păstrăm aceeași adresă și aceeași
          cerere pentru a evita comenzile duplicate.
        </div>
      )}
      <div className="checkout-layout">
        <section className="cart-items" aria-label="Produse în coș">
          <div className="section-bar">
            <h2>Selecția ta</h2>
            <button
              className="text-button"
              disabled={busy || Boolean(attempt)}
              onClick={() => mutate('DELETE')}
            >
              Golește coșul
            </button>
          </div>
          {cart.items.map((item) => (
            <CartRow
              key={`${item.id}:${item.quantity}:${item.product?.stock}`}
              item={item}
              locked={busy || Boolean(attempt)}
              onChange={mutate}
              onDraft={(productId, value) =>
                setDrafts((previous) => ({ ...previous, [productId]: value }))
              }
            />
          ))}
          <Link className="continue-link" to="/catalog">
            ← Continuă cumpărăturile
          </Link>
        </section>
        <aside className="checkout-summary">
          <h2>Sumar comandă</h2>
          <div className="summary-line">
            <span>Produse ({cart.summary.totalQuantity})</span>
            <strong>{money(cart.summary.subtotalCents)}</strong>
          </div>
          <div className="summary-line">
            <span>Plată</span>
            <span>Simulată</span>
          </div>
          <div className="summary-total">
            <span>Total produse</span>
            <strong>{money(cart.summary.subtotalCents)}</strong>
          </div>
          <p className="muted small">
            Produsele de la vânzători diferiți vor forma comenzi separate. Nu se
            efectuează plăți reale.
          </p>
          <form onSubmit={checkout}>
            <label>
              Adresă de livrare
              <textarea
                name="shippingAddress"
                autoComplete="street-address"
                required
                minLength={5}
                maxLength={500}
                rows="3"
                placeholder="Stradă, număr, localitate, județ…"
                value={address}
                readOnly={Boolean(attempt)}
                onChange={(event) => setAddress(event.target.value)}
              />
            </label>
            {hasUnavailable && !attempt && (
              <p className="stock-warning">
                Actualizează sau elimină produsele indisponibile înainte de
                checkout.
              </p>
            )}
            {hasDrafts && (
              <p className="stock-warning">
                Apasă „Actualizează” pentru a salva cantitățile înainte de
                checkout.
              </p>
            )}
            <button
              className="button full"
              disabled={
                busy ||
                (!attempt &&
                  (hasUnavailable || hasDrafts || !cart.items.length))
              }
            >
              {busy
                ? 'Se verifică…'
                : attempt
                  ? 'Verifică și reîncearcă'
                  : 'Plasează comanda'}
              <Icon name="arrow" />
            </button>
          </form>
          <p className="checkout-note">
            <Icon name="check" />
            Comenzi confirmate fără dubluri.
          </p>
        </aside>
      </div>
    </>
  );
}
