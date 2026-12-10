import { DataTypes } from 'sequelize';

export function defineOrderItemModel(sequelize) {
  return sequelize.define(
    'OrderItem',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      orderId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'Orders',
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
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      productTitleSnapshot: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      unitPriceCents: {
        type: DataTypes.INTEGER,
        allowNull: false,
        check: 'unitPriceCents > 0',
        validate: {
          isInt: true,
          min: 1,
        },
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
      tableName: 'OrderItems',
      timestamps: true,
      indexes: [{ fields: ['orderId'] }, { fields: ['productId'] }],
    }
  );
}
