import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import Layout, { CustomerRoute } from './components/Layout';
import { EmptyState } from './components/ui';
import AuthPage from './pages/AuthPage';
import Catalog from './pages/Catalog';
import ProductDetail from './pages/ProductDetail';
import Cart from './pages/Cart';
import { Orders, OrderDetail, CheckoutSuccess } from './pages/Orders';
function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname, search]);
  return null;
}
export default function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <ScrollToTop />
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Navigate to="/catalog" replace />} />
            <Route path="catalog" element={<Catalog />} />
            <Route path="products/:id" element={<ProductDetail />} />
            <Route path="login" element={<AuthPage />} />
            <Route path="register" element={<AuthPage register />} />
            <Route element={<CustomerRoute />}>
              <Route path="cart" element={<Cart />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderDetail />} />
              <Route path="checkout/success" element={<CheckoutSuccess />} />
            </Route>
            <Route
              path="*"
              element={
                <EmptyState title="Pagina nu a fost găsită">
                  Continuă explorarea din catalog.
                </EmptyState>
              }
            />
          </Route>
        </Routes>
      </CartProvider>
    </AuthProvider>
  );
}
