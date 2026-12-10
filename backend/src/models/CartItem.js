import { DataTypes } from 'sequelize';

export function defineCartItemModel(sequelize) {
  return sequelize.define(
    'CartItem',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      customerId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'Users',
          key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      productId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'Products',
          key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      quantity: {
        type: DataTypes.INTEGER,
        allowNull: false,
        check: 'quantity > 0',
        validate: {
          isInt: true,
          min: 1,
        },
      },
    },
    {
      tableName: 'CartItems',
      timestamps: true,
      indexes: [
        {
          unique: true,
          fields: ['customerId', 'productId'],
          name: 'cart_items_customer_product_unique',
        },
      ],
    }
  );
}
