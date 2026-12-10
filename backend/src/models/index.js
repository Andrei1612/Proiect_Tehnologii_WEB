import { sequelize, initDatabase } from '../config/database.js';
import { defineUserModel } from './User.js';
import { defineCategoryModel } from './Category.js';
import { defineProductModel } from './Product.js';
import { defineCartItemModel } from './CartItem.js';
import { defineOrderModel } from './Order.js';
import { defineOrderItemModel } from './OrderItem.js';
import { defineOrderStateTransitionModel } from './OrderStateTransition.js';
import { defineExternalCallbackLogModel } from './ExternalCallbackLog.js';
import { defineExternalCallLogModel } from './ExternalCallLog.js';

export function initModels(sequelizeInstance = sequelize) {
  const User = defineUserModel(sequelizeInstance);
  const Category = defineCategoryModel(sequelizeInstance);
  const Product = defineProductModel(sequelizeInstance);
  const CartItem = defineCartItemModel(sequelizeInstance);
  const Order = defineOrderModel(sequelizeInstance);
  const OrderItem = defineOrderItemModel(sequelizeInstance);
  const OrderStateTransition = defineOrderStateTransitionModel(sequelizeInstance);
  const ExternalCallbackLog = defineExternalCallbackLogModel(sequelizeInstance);
  const ExternalCallLog = defineExternalCallLogModel(sequelizeInstance);

  // User <-> Product (Seller)
  User.hasMany(Product, { foreignKey: 'sellerId', as: 'products' });
  Product.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });

  // Category <-> Product
  Category.hasMany(Product, { foreignKey: 'categoryId', as: 'products' });
  Product.belongsTo(Category, { foreignKey: 'categoryId', as: 'category' });

  // User & Product <-> CartItem
  User.hasMany(CartItem, {
    foreignKey: 'customerId',
    as: 'cartItems',
    onDelete: 'CASCADE',
  });
  CartItem.belongsTo(User, { foreignKey: 'customerId', as: 'customer' });

  Product.hasMany(CartItem, {
    foreignKey: 'productId',
    as: 'cartItems',
    onDelete: 'CASCADE',
  });
  CartItem.belongsTo(Product, { foreignKey: 'productId', as: 'product' });

  // User <-> Order (Customer & Seller)
  User.hasMany(Order, { foreignKey: 'customerId', as: 'customerOrders' });
  Order.belongsTo(User, { foreignKey: 'customerId', as: 'customer' });

  User.hasMany(Order, { foreignKey: 'sellerId', as: 'sellerOrders' });
  Order.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });

  // Order & Product <-> OrderItem
  Order.hasMany(OrderItem, {
    foreignKey: 'orderId',
    as: 'items',
    onDelete: 'CASCADE',
  });
  OrderItem.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

  Product.hasMany(OrderItem, { foreignKey: 'productId', as: 'orderItems' });
  OrderItem.belongsTo(Product, { foreignKey: 'productId', as: 'product' });

  // Order & User <-> OrderStateTransition (STA audit)
  Order.hasMany(OrderStateTransition, {
    foreignKey: 'orderId',
    as: 'transitions',
    onDelete: 'CASCADE',
  });
  OrderStateTransition.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

  User.hasMany(OrderStateTransition, {
    foreignKey: 'actorId',
    as: 'triggeredTransitions',
  });
  OrderStateTransition.belongsTo(User, { foreignKey: 'actorId', as: 'actor' });

  // Order <-> ExternalCallbackLog & ExternalCallLog (EXT audit)
  Order.hasMany(ExternalCallbackLog, {
    foreignKey: 'orderId',
    as: 'externalCallbackLogs',
    onDelete: 'CASCADE',
  });
  ExternalCallbackLog.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

  Order.hasMany(ExternalCallLog, {
    foreignKey: 'orderId',
    as: 'externalCallLogs',
    onDelete: 'CASCADE',
  });
  ExternalCallLog.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

  return {
    sequelize: sequelizeInstance,
    User,
    Category,
    Product,
    CartItem,
    Order,
    OrderItem,
    OrderStateTransition,
    ExternalCallbackLog,
    ExternalCallLog,
  };
}

export const models = initModels(sequelize);

export const {
  User,
  Category,
  Product,
  CartItem,
  Order,
  OrderItem,
  OrderStateTransition,
  ExternalCallbackLog,
  ExternalCallLog,
} = models;

export { sequelize, initDatabase };
export * from './constants.js';
