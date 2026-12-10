import { DataTypes } from 'sequelize';

export function defineProductModel(sequelize) {
  return sequelize.define(
    'Product',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      sellerId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'Users',
          key: 'id',
        },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      categoryId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: 'Categories',
          key: 'id',
        },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      title: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      priceCents: {
        type: DataTypes.INTEGER,
        allowNull: false,
        check: 'priceCents > 0',
        validate: {
          isInt: true,
          min: 1,
        },
      },
      stock: {
        type: DataTypes.INTEGER,
        allowNull: false,
        check: 'stock >= 0',
        validate: {
          isInt: true,
          min: 0,
        },
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
    },
    {
      tableName: 'Products',
      timestamps: true,
      indexes: [
        { fields: ['categoryId'] },
        { fields: ['sellerId'] },
        { fields: ['priceCents'] },
        { fields: ['isActive'] },
      ],
    }
  );
}
