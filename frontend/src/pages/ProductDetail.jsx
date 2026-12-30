import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useResource } from '../hooks/useResource';
import {
  ErrorNotice,
  Icon,
  Loading,
  money,
  ProductArt,
} from '../components/ui';
export default function ProductDetail() {
  const { id } = useParams();
  const resource = useResource(`/products/${encodeURIComponent(id)}`, {
    auth: false,
  });
  if (resource.loading) return <Loading />;
  if (resource.error)
    return <ErrorNotice error={resource.error} retry={resource.reload} />;
  return <Product key={id} product={resource.data.product} />;
}
function Product({ product }) {
  const { user } = useAuth();
  const { refresh } = useCart();
  const location = useLocation();
  const [quantity, setQuantity] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [added, setAdded] = useState(false);
  async function add(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setAdded(false);
    try {
      await api('/cart/items', {
        method: 'POST',
        body: { productId: product.id, quantity: Number(quantity) },
      });
      await refresh();
      setAdded(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <nav className="breadcrumbs" aria-label="Locație">
        <Link to="/catalog">Catalog</Link>
        <span>/</span>
        <span>{product.category?.name}</span>
      </nav>
      <div className="product-detail">
        <ProductArt product={product} large />
        <section className="product-info">
          <p className="eyebrow">{product.category?.name}</p>
          <h1>{product.title}</h1>
          <p className="muted">
            Vândut de <strong>{product.seller?.name}</strong>
          </p>
          <p className="detail-price">{money(product.priceCents)}</p>
          <span
            className={`stock-label ${product.stock && product.isActive ? '' : 'sold-out'}`}
          >
            {!product.isActive
              ? 'Produs indisponibil'
              : product.stock
                ? `● În stoc · ${product.stock} bucăți disponibile`
                : '○ Stoc epuizat'}
          </span>
          <p className="product-description">{product.description}</p>
          <ErrorNotice error={error} />
          {added && (
            <div className="notice success-notice" role="status">
              Produsul a fost adăugat în coș.{' '}
              <Link to="/cart">Vezi coșul →</Link>
            </div>
          )}
          {product.isActive &&
            product.stock > 0 &&
            (!user ? (
              <Link
                className="button"
                to="/login"
                state={{ from: location.pathname }}
              >
                Intră în cont pentru a comanda
                <Icon name="arrow" />
              </Link>
            ) : user.role === 'CUSTOMER' ? (
              <form className="add-form" onSubmit={add}>
                <label>
                  Cantitate
                  <input
                    type="number"
                    min="1"
                    max={Math.min(product.stock, 1000)}
                    step="1"
                    required
                    value={quantity}
                    onChange={(event) => {
                      setQuantity(event.target.value);
                      setAdded(false);
                    }}
                  />
                </label>
                <button className="button" disabled={busy}>
                  {busy ? 'Se adaugă…' : 'Adaugă în coș'}
                  <Icon name="bag" />
                </button>
              </form>
            ) : (
              <div className="notice">
                Pentru a comanda ai nevoie de un cont de client.
              </div>
            ))}
          <div className="detail-assurance">
            <Icon name="box" />
            <p>
              <strong>Comanda ta, pas cu pas.</strong>
              <br />
              Urmărește confirmarea, pregătirea și livrarea din cont.
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
