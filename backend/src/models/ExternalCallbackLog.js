import { DataTypes } from 'sequelize';
import { CALLBACK_OUTCOME_VALUES } from './constants.js';
import { sqlInList } from './helpers.js';

export function defineExternalCallbackLogModel(sequelize) {
  return sequelize.define(
    'ExternalCallbackLog',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      eventId: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: {
          notEmpty: true,
        },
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
      eventType: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      payloadJson: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      outcome: {
        type: DataTypes.STRING,
        allowNull: false,
        check: `outcome IN (${sqlInList(CALLBACK_OUTCOME_VALUES)})`,
        validate: {
          isIn: [CALLBACK_OUTCOME_VALUES],
        },
      },
      processedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      tableName: 'ExternalCallbackLogs',
      timestamps: false,
      indexes: [{ fields: ['orderId'] }],
    }
  );
}
