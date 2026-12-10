import { DataTypes } from 'sequelize';
import { EXTERNAL_ERROR_TYPE_VALUES } from './constants.js';
import { sqlInList } from './helpers.js';

export function defineExternalCallLogModel(sequelize) {
  return sequelize.define(
    'ExternalCallLog',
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
      idempotencyKey: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      attemptNumber: {
        type: DataTypes.INTEGER,
        allowNull: false,
        check: 'attemptNumber > 0',
        validate: {
          isInt: true,
          min: 1,
        },
      },
      httpStatus: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      errorType: {
        type: DataTypes.STRING,
        allowNull: true,
        check: `errorType IS NULL OR errorType IN (${sqlInList(EXTERNAL_ERROR_TYPE_VALUES)})`,
        validate: {
          isIn: [EXTERNAL_ERROR_TYPE_VALUES],
        },
      },
      latencyMs: {
        type: DataTypes.INTEGER,
        allowNull: false,
        check: 'latencyMs >= 0',
        validate: {
          isInt: true,
          min: 0,
        },
      },
    },
    {
      tableName: 'ExternalCallLogs',
      timestamps: true,
      updatedAt: false,
      indexes: [{ fields: ['orderId'] }],
    }
  );
}
