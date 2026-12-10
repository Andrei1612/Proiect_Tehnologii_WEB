import { DataTypes } from 'sequelize';
import {
  ORDER_STATUSES,
  ORDER_STATUS_VALUES,
  EXTERNAL_SYNC_STATUSES,
  EXTERNAL_SYNC_STATUS_VALUES,
} from './constants.js';
import { sqlInList } from './helpers.js';

export function defineOrderModel(sequelize) {
  return sequelize.define(
    'Order',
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
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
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
      status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: ORDER_STATUSES.CREATED,
        check: `status IN (${sqlInList(ORDER_STATUS_VALUES)})`,
        validate: {
          isIn: [ORDER_STATUS_VALUES],
        },
      },
      totalCents: {
        type: DataTypes.INTEGER,
        allowNull: false,
        check: 'totalCents > 0',
        validate: {
          isInt: true,
          min: 1,
        },
      },
      shippingAddress: {
        type: DataTypes.TEXT,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      idempotencyKey: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true,
      },
      externalShipmentId: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true,
      },
      externalSyncStatus: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: EXTERNAL_SYNC_STATUSES.NOT_SENT,
        check: `externalSyncStatus IN (${sqlInList(EXTERNAL_SYNC_STATUS_VALUES)})`,
        validate: {
          isIn: [EXTERNAL_SYNC_STATUS_VALUES],
        },
      },
      externalAttempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        check: 'externalAttempts >= 0',
        validate: {
          isInt: true,
          min: 0,
        },
      },
      lastExternalError: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      stockRestored: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
    },
    {
      tableName: 'Orders',
      timestamps: true,
      indexes: [
        { fields: ['customerId'] },
        { fields: ['sellerId'] },
        { fields: ['status'] },
        { fields: ['createdAt'] },
      ],
    }
  );
}
