import { useRef, useState } from 'react';
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { api, requestKey } from '../api/client';
import { useCart } from '../context/CartContext';
import { useResource } from '../hooks/useResource';
import {
  date,
  EmptyState,
  ErrorNotice,
  Icon,
  Loading,
  money,
  Pagination,
  StatusBadge,
  statuses,
} from '../components/ui';

export function Orders() {
  const [params, setParams] = useSearchParams();
  const query = new URLSearchParams({
    page: params.get('page') || '1',
    limit: '10',
  });
  if (params.get('status')) query.set('status', params.get('status'));
  const resource = useResource(`/orders?${query}`);
  return (
    <>
      <div className="page-heading">
        <p className="eyebrow">Fiecare alegere are o poveste</p>
        <h1>
          Comenzile mele<span className="heading-dot">.</span>
        </h1>
        <p className="muted">
          Urmărește comenzile, de la confirmare până la ușa ta.
        </p>
      </div>
      <div className="orders-toolbar">
        <label>
          Starea comenzii
          <select
            value={params.get('status') || ''}
            onChange={(event) =>
              setParams(
                event.target.value ? { status: event.target.value } : {},
              )
            }
          >
            <option value="">Toate comenzile</option>
            {Object.entries(statuses).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <button className="text-button" onClick={resource.reload}>
          Reîmprospătează
        </button>
      </div>
      <ErrorNotice error={resource.error} retry={resource.reload} />
      {resource.loading && <Loading />}
      {resource.data?.data.length === 0 && (
        <EmptyState title="Nicio comandă de afișat.">
          {params.has('status')
            ? 'Selectează altă stare pentru a vedea celelalte comenzi.'
            : 'Prima ta descoperire este la un pas. Explorează catalogul și alege ce îți place.'}
        </EmptyState>
      )}
      <div className="order-list">
        {resource.data?.data.map((order) => (
          <article className="order-card" key={order.id}>
            <div className="order-card-top">
              <div>
                <Link to={`/orders/${order.id}`}>
                  <h2>Comanda #{order.id}</h2>
                </Link>
                <span className="muted small">{date(order.createdAt)}</span>
              </div>
              <StatusBadge status={order.status} />
            </div>
            <div className="order-card-bottom">
              <div>
                <p>{order.seller?.name}</p>
                <span className="muted small">
                  {order.items.length} tipuri de produse ·{' '}
                  {order.items.reduce((sum, item) => sum + item.quantity, 0)}{' '}
                  bucăți
                </span>
              </div>
              <strong>{money(order.totalCents)}</strong>
              <Link className="button secondary" to={`/orders/${order.id}`}>
                Vezi comanda
                <Icon name="arrow" />
              </Link>
            </div>
          </article>
        ))}
      </div>
      <Pagination
        meta={resource.data?.meta}
        onPage={(page) => {
          const next = new URLSearchParams(params);
          next.set('page', String(page));
          setParams(next);
        }}
      />
    </>
  );
}

export function OrderDetail() {
  const { id } = useParams();
  const resource = useResource(`/orders/${encodeURIComponent(id)}`);
  const { refresh } = useCart();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const cancelKeys = useRef(new Map());
  async function cancel() {
    if (busy) return;
    setBusy(true);
    setError(null);
    if (!cancelKeys.current.has(id)) cancelKeys.current.set(id, requestKey());
    try {
      await api(`/orders/${encodeURIComponent(id)}/transition`, {
        method: 'POST',
        headers: { 'Idempotency-Key': cancelKeys.current.get(id) },
        body: { toState: 'CANCELLED', reason: 'Anulată de client din cont' },
      });
      setConfirm(false);
      resource.reload();
      await refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  if (resource.loading) return <Loading />;
  if (resource.error)
    return <ErrorNotice error={resource.error} retry={resource.reload} />;
  const order = resource.data.order;
  const cancellable = ['CREATED', 'CONFIRMED'].includes(order.status);
  return (
    <>
      <nav className="breadcrumbs" aria-label="Locație">
        <Link to="/orders">Comenzile mele</Link>
        <span>/</span>
        <span>Comanda #{order.id}</span>
      </nav>
      <div className="order-detail-heading">
        <div className="page-heading">
          <p className="eyebrow">Plasată la {date(order.createdAt)}</p>
          <h1>Comanda #{order.id}</h1>
        </div>
        <StatusBadge status={order.status} />
      </div>
      <ErrorNotice error={error} />
      <div className="checkout-layout">
        <div>
          <section className="panel">
            <div className="section-bar">
              <h2>Produsele comandate</h2>
              <span className="muted small">{order.seller?.name}</span>
            </div>
            {order.items.map((item) => (
              <div className="order-item" key={item.id}>
                <div>
                  <Link to={`/products/${item.productId}`}>
                    <strong>{item.productTitleSnapshot}</strong>
                  </Link>
                  <p className="muted small">
                    {item.quantity} × {money(item.unitPriceCents)}
                  </p>
                </div>
                <strong>{money(item.quantity * item.unitPriceCents)}</strong>
              </div>
            ))}
            <div className="summary-total">
              <span>Total</span>
              <strong>{money(order.totalCents)}</strong>
            </div>
          </section>
          <section className="panel timeline-panel">
            <div className="section-bar">
              <h2>Parcursul comenzii</h2>
              <button className="text-button" onClick={resource.reload}>
                Reîmprospătează
              </button>
            </div>
            <ol className="timeline">
              {order.transitions.map((transition) => (
                <li key={transition.id}>
                  <span
                    className={`timeline-dot ${transition.toState === 'CANCELLED' ? 'cancelled' : ''}`}
                  />
                  <div>
                    <strong>{statuses[transition.toState]}</strong>
                    <time dateTime={transition.createdAt}>
                      {date(transition.createdAt)}
                    </time>
                    <p>
                      {
                        {
                          CUSTOMER: 'Client',
                          SELLER: 'Vânzător',
                          ADMIN: 'Administrator',
                          EXTERNAL_SYSTEM: 'Curier',
                        }[transition.actorRole]
                      }
                    </p>
                    {transition.reason && (
                      <small className="muted">{transition.reason}</small>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside className="order-sidebar">
          <section className="panel">
            <p className="eyebrow">Destinația descoperirilor tale</p>
            <h2>Adresă de livrare</h2>
            <p className="address">{order.shippingAddress}</p>
            <p className="muted small">Vândut de {order.seller?.name}</p>
          </section>
          {cancellable && (
            <section className="panel cancel-panel">
              <h2>Te-ai răzgândit?</h2>
              <p className="muted small">
                Poți anula comanda cât timp nu a fost împachetată.
              </p>
              {confirm ? (
                <div role="group" aria-label="Confirmă anularea">
                  <p>Sigur vrei să anulezi comanda #{order.id}?</p>
                  <button
                    className="button danger-button full"
                    disabled={busy}
                    onClick={cancel}
                  >
                    {busy ? 'Se anulează…' : 'Da, anulează comanda'}
                  </button>
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => setConfirm(false)}
                  >
                    Păstrează comanda
                  </button>
                </div>
              ) : (
                <button
                  className="button secondary full"
                  onClick={() => setConfirm(true)}
                >
                  Anulează comanda
                </button>
              )}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

export function CheckoutSuccess() {
  const { state } = useLocation();
  const orders = state?.orders;
  return (
    <section className="checkout-success">
      <span className="success-icon">
        <Icon name="check" />
      </span>
      <p className="eyebrow">Un pas mai aproape</p>
      <h1>Comanda ta a fost plasată.</h1>
      <p className="muted">
        Vânzătorii se ocupă de următorul pas. Poți urmări pregătirea și livrarea
        din contul tău.
      </p>
      {orders?.length > 1 && (
        <p>
          Selecția ta a fost împărțită în {orders.length} comenzi, câte una
          pentru fiecare vânzător.
        </p>
      )}
      <div className="success-orders">
        {orders?.map((order) => (
          <Link key={order.id} to={`/orders/${order.id}`}>
            <span>Comanda #{order.id}</span>
            <strong>{money(order.totalCents)}</strong>
            <Icon name="arrow" />
          </Link>
        ))}
      </div>
      <Link className="button" to="/orders">
        Vezi comenzile mele
        <Icon name="arrow" />
      </Link>
      <Link className="text-button" to="/catalog">
        Continuă explorarea
      </Link>
    </section>
  );
}
