import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
const CartContext = createContext(null);
export function CartProvider({ children }) {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    if (user?.role !== 'CUSTOMER') {
      setCount(0);
      return;
    }
    try {
      const cart = await api('/cart');
      if (current === generation.current) setCount(cart.summary.totalQuantity);
    } catch {
      if (current === generation.current) setCount(0);
    }
  }, [user?.id, user?.role]);
  useEffect(() => {
    setCount(0);
    refresh();
    return () => {
      ++generation.current;
    };
  }, [refresh]);
  return (
    <CartContext.Provider value={{ count, refresh }}>
      {children}
    </CartContext.Provider>
  );
}
export const useCart = () => useContext(CartContext);
