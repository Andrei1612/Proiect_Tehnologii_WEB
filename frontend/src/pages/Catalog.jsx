import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useResource } from '../hooks/useResource';
import { useAuth } from '../context/AuthContext';
import {
  EmptyState,
  ErrorNotice,
  Icon,
  Loading,
  money,
  Pagination,
  ProductArt,
} from '../components/ui';

export function ronToCents(value) {
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.replace(',', '.').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}
export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const [filterError, setFilterError] = useState(null);
  const categories = useResource('/categories', { auth: false });
  const query = new URLSearchParams(params);
  query.set('limit', '12');
  const products = useResource(`/products?${query}`, { auth: false });
  function change(values) {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    if (!Object.hasOwn(values, 'page')) next.delete('page');
    setParams(next);
    setFilterError(null);
  }
  function filter(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    for (const field of ['minPrice', 'maxPrice']) {
      if (values[field]) {
        const cents = ronToCents(values[field]);
        if (cents === null) {
          setFilterError(
            new Error('Introdu prețuri pozitive, cu maximum două zecimale.'),
          );
          return;
        }
        values[field] = String(cents);
      }
    }
    if (
      values.minPrice &&
      values.maxPrice &&
      Number(values.minPrice) > Number(values.maxPrice)
    ) {
      setFilterError(
        new Error(
          'Prețul minim trebuie să fie mai mic sau egal cu prețul maxim.',
        ),
      );
      return;
    }
    change(values);
  }
  const centsToInput = (name) =>
    params.has(name) ? String(Number(params.get(name)) / 100) : '';
  return (
    <>
      <section className="catalog-hero">
        <div className="hero-copy">
          <span className="eyebrow">
            Magazine diferite. Descoperiri pe măsură.
          </span>
          <h1>
            Lucruri bune.
            <br />
            <em>Alegeri ale tale.</em>
          </h1>
          <p>
            De la micile bucurii la următoarea idee mare.
            <br />
            Găsește-le pe toate într-un singur loc.
          </p>
          <a className="hero-link" href="#products">
            Explorează colecția
            <Icon name="arrow" />
          </a>
        </div>
        <div className="hero-art" aria-hidden="true">
          <span className="orbit orbit-one" />
          <span className="orbit orbit-two" />
          <div className="hero-bag">
            <Icon name="bag" />
            <span>piața.</span>
          </div>
          <span className="hero-tag">
            Ales de tine.
            <br />
            Pregătit de noi.
          </span>
          <span className="hero-spark">✳</span>
        </div>
      </section>
      {user && user.role !== 'CUSTOMER' && (
        <div className="notice">
          Ești autentificat ca{' '}
          {user.role === 'SELLER' ? 'vânzător' : 'administrator'}. Catalogul
          este disponibil pentru explorare; coșul și comenzile personale sunt
          rezervate conturilor de client.
        </div>
      )}
      <div className="catalog-heading" id="products">
        <div>
          <p className="eyebrow">Găsește-ți următoarea descoperire</p>
          <h2>
            Explorează catalogul<span className="heading-dot">.</span>
          </h2>
        </div>
        <span className="muted">
          {products.data
            ? `${products.data.meta.total} produse`
            : 'Colecția piața'}
        </span>
      </div>
      <div className="catalog-layout">
        <aside className="filters">
          <form onSubmit={filter} key={params.toString()}>
            <div className="filter-title">
              <h3>Filtrează</h3>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setParams({});
                  setFilterError(null);
                }}
              >
                Resetează
              </button>
            </div>
            <label>
              Caută un produs
              <div className="search-input">
                <Icon name="search" />
                <input
                  name="search"
                  defaultValue={params.get('search') || ''}
                  placeholder="Ce îți dorești?"
                  maxLength={200}
                />
              </div>
            </label>
            <label>
              Categorie
              <select
                key={categories.data?.data.length || 0}
                name="categoryId"
                defaultValue={params.get('categoryId') || ''}
              >
                <option value="">Toate categoriile</option>
                {categories.data?.data.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            {categories.error && (
              <ErrorNotice error={categories.error} retry={categories.reload} />
            )}
            <fieldset className="price-range">
              <legend>Preț (lei)</legend>
              <label>
                <span className="sr-only">Preț minim</span>
                <input
                  name="minPrice"
                  inputMode="decimal"
                  placeholder="De la"
                  defaultValue={centsToInput('minPrice')}
                />
              </label>
              <span>—</span>
              <label>
                <span className="sr-only">Preț maxim</span>
                <input
                  name="maxPrice"
                  inputMode="decimal"
                  placeholder="Până la"
                  defaultValue={centsToInput('maxPrice')}
                />
              </label>
            </fieldset>
            <label>
              Disponibilitate
              <select name="inStock" defaultValue={params.get('inStock') || ''}>
                <option value="">Toate produsele</option>
                <option value="true">În stoc</option>
                <option value="false">Stoc epuizat</option>
              </select>
            </label>
            <button className="button full">
              Aplică filtrele
              <Icon name="arrow" />
            </button>
          </form>
          <div className="filter-note">
            <Icon name="check" />
            <div>
              <strong>Mai multe opțiuni, simplu.</strong>
              <p>
                Compară produse de la vânzători diferiți, în același catalog.
              </p>
            </div>
          </div>
        </aside>
        <section className="catalog-results" aria-label="Produse">
          <div className="results-toolbar">
            <span>
              {products.data
                ? `${products.data.data.length} din ${products.data.meta.total} rezultate`
                : 'Se caută produse…'}
            </span>
            <label>
              Sortează după
              <select
                value={`${params.get('sortBy') || 'createdAt'}:${params.get('sortOrder') || 'desc'}`}
                onChange={(event) => {
                  const [sortBy, sortOrder] = event.target.value.split(':');
                  change({ sortBy, sortOrder });
                }}
              >
                <option value="createdAt:desc">Cele mai noi</option>
                <option value="priceCents:asc">Preț crescător</option>
                <option value="priceCents:desc">Preț descrescător</option>
                <option value="title:asc">Nume A–Z</option>
                <option value="title:desc">Nume Z–A</option>
              </select>
            </label>
          </div>
          <ErrorNotice error={filterError} />
          <ErrorNotice error={products.error} retry={products.reload} />
          {products.loading && (
            <Loading text="Căutăm următoarea ta descoperire…" />
          )}
          {products.data?.data.length === 0 && (
            <EmptyState
              title="Nicio potrivire deocamdată."
              action="/catalog"
              label="Vezi toate produsele"
            >
              Încearcă altă căutare sau filtre mai largi.
            </EmptyState>
          )}
          <div className="product-grid">
            {products.data?.data.map((product) => (
              <Link
                className="product-card"
                key={product.id}
                to={`/products/${product.id}`}
              >
                <ProductArt product={product} />
                <div className="product-card-body">
                  <span
                    className={`stock-label ${product.stock ? '' : 'sold-out'}`}
                  >
                    {product.stock ? '● În stoc' : '○ Stoc epuizat'}
                  </span>
                  <h3>{product.title}</h3>
                  <p className="seller-name">{product.seller?.name}</p>
                  <div className="product-card-bottom">
                    <strong>{money(product.priceCents)}</strong>
                    <span className="card-arrow">
                      <Icon name="arrow" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          <Pagination
            meta={products.data?.meta}
            onPage={(page) => change({ page: String(page) })}
          />
        </section>
      </div>
    </>
  );
}
