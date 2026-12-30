import { Link } from 'react-router-dom';
export const money = (cents) =>
  new Intl.NumberFormat('ro-RO', { style: 'currency', currency: 'RON' }).format(
    cents / 100,
  );
export const date = (value) =>
  new Intl.DateTimeFormat('ro-RO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
export const statuses = {
  CREATED: 'Plasată',
  CONFIRMED: 'Confirmată',
  PACKED: 'Împachetată',
  SHIPPED: 'Expediată',
  DELIVERED: 'Livrată',
  CANCELLED: 'Anulată',
};
const paths = {
  bag: (
    <>
      <path d="M5 7h14l1 14H4L5 7Z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </>
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  box: <path d="m12 3 9 5-9 5-9-5 9-5ZM3 8v9l9 5 9-5V8M12 13v9M7 5.8l9 5" />,
  check: <path d="m5 12 4 4L19 6" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
};
export function Icon({ name, ...props }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name] || paths.box}
    </svg>
  );
}
export function ProductArt({ product, large = false }) {
  return (
    <div
      className={`product-art art-${(product.categoryId || 1) % 5} ${large ? 'large' : ''}`}
      aria-hidden="true"
    >
      <span className="art-category">
        {product.category?.name || 'Colecția marketplace'}
      </span>
      <span className="art-object">
        <Icon name={product.categoryId % 2 ? 'box' : 'bag'} />
      </span>
      <span className="art-number">{String(product.id).padStart(4, '0')}</span>
    </div>
  );
}
export function StatusBadge({ status }) {
  return (
    <span className={`status status-${status}`}>
      {statuses[status] || status}
    </span>
  );
}
export function Loading({ text = 'Se încarcă…' }) {
  return (
    <div className="loading" role="status">
      <span className="spinner" />
      {text}
    </div>
  );
}
const messages = {
  INVALID_CREDENTIALS: 'Adresa de email sau parola este incorectă.',
  EMAIL_ALREADY_EXISTS: 'Există deja un cont cu această adresă de email.',
  INSUFFICIENT_STOCK:
    'Stoc insuficient. Verifică disponibilitatea produselor și actualizează cantitățile.',
  PRODUCT_UNAVAILABLE: 'Un produs nu mai este disponibil. Actualizează coșul.',
  EMPTY_CART: 'Coșul este gol. Adaugă un produs înainte de checkout.',
  FORBIDDEN_RESOURCE: 'Nu ai acces la această resursă.',
  PRODUCT_NOT_FOUND: 'Produsul căutat nu există sau nu mai este disponibil.',
  ORDER_NOT_FOUND: 'Comanda căutată nu există.',
  INVALID_STATE_TRANSITION: 'Starea comenzii s-a schimbat. Reîncarcă pagina.',
  ALREADY_IN_STATE: 'Comanda se află deja în această stare. Reîncarcă pagina.',
  TOKEN_EXPIRED: 'Sesiunea a expirat. Autentifică-te din nou.',
  UNAUTHORIZED: 'Autentifică-te pentru a continua.',
};
export function ErrorNotice({ error, retry }) {
  if (!error) return null;
  return (
    <div className="notice error-notice" role="alert">
      <strong>
        {messages[error.code] || error.message || 'A apărut o eroare.'}
      </strong>
      {error.details?.length > 0 && (
        <ul>
          {error.details.map((item, index) => (
            <li key={index}>
              {item.field ? `${item.field}: ` : ''}
              {item.message ||
                (item.productTitle ? `${item.productTitle} — ` : '') +
                  (item.availableStock !== undefined
                    ? `Stoc disponibil: ${item.availableStock}`
                    : 'Verifică datele introduse.')}
            </li>
          ))}
        </ul>
      )}
      {retry && (
        <button className="text-button" onClick={retry}>
          Încearcă din nou
        </button>
      )}
    </div>
  );
}
export function EmptyState({
  title,
  children,
  action = '/catalog',
  label = 'Explorează catalogul',
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name="bag" />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
      <Link className="button" to={action}>
        {label}
        <Icon name="arrow" />
      </Link>
    </div>
  );
}
export function Pagination({ meta, onPage }) {
  if (!meta || meta.totalPages < 2) return null;
  return (
    <nav className="pagination" aria-label="Paginare">
      <button
        className="button secondary"
        disabled={meta.page <= 1}
        onClick={() => onPage(meta.page - 1)}
      >
        Înapoi
      </button>
      <span>
        Pagina {meta.page} din {meta.totalPages}
      </span>
      <button
        className="button secondary"
        disabled={meta.page >= meta.totalPages}
        onClick={() => onPage(meta.page + 1)}
      >
        Înainte
      </button>
    </nav>
  );
}
