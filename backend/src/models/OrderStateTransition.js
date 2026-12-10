import { DataTypes } from 'sequelize';
import { ORDER_STATUS_VALUES, ACTOR_ROLE_VALUES } from './constants.js';
import { sqlInList } from './helpers.js';

export function defineOrderStateTransitionModel(sequelize) {
  return sequelize.define(
    'OrderStateTransition',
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
      fromState: {
        type: DataTypes.STRING,
        allowNull: true,
        check: `fromState IS NULL OR fromState IN (${sqlInList(ORDER_STATUS_VALUES)})`,
        validate: {
          isIn: [ORDER_STATUS_VALUES],
        },
      },
      toState: {
        type: DataTypes.STRING,
        allowNull: false,
        check: `toState IN (${sqlInList(ORDER_STATUS_VALUES)})`,
        validate: {
          isIn: [ORDER_STATUS_VALUES],
        },
      },
      actorId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
          model: 'Users',
          key: 'id',
        },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      actorRole: {
        type: DataTypes.STRING,
        allowNull: false,
        check: `actorRole IN (${sqlInList(ACTOR_ROLE_VALUES)})`,
        validate: {
          isIn: [ACTOR_ROLE_VALUES],
        },
      },
      reason: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      requestKey: {
        type: DataTypes.STRING,
        allowNull: true,
      },
    },
    {
      tableName: 'OrderStateTransitions',
      timestamps: true,
      updatedAt: false,
      indexes: [
        { fields: ['orderId'] },
        { fields: ['orderId', 'requestKey'] },
      ],
    }
  );
}
