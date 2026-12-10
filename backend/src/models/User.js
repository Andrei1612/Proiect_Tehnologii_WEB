import { DataTypes } from 'sequelize';
import { USER_ROLES, USER_ROLE_VALUES } from './constants.js';
import { sqlInList } from './helpers.js';

export function defineUserModel(sequelize) {
  const User = sequelize.define(
    'User',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: {
          isEmail: true,
          notEmpty: true,
        },
      },
      passwordHash: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      role: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: USER_ROLES.CUSTOMER,
        check: `role IN (${sqlInList(USER_ROLE_VALUES)})`,
        validate: {
          isIn: [USER_ROLE_VALUES],
        },
      },
    },
    {
      tableName: 'Users',
      timestamps: true,
      defaultScope: {
        attributes: { exclude: ['passwordHash'] },
      },
      scopes: {
        withPassword: {
          attributes: { include: ['passwordHash'] },
        },
      },
    }
  );

  User.prototype.toJSON = function toSafeJSON() {
    const values = { ...this.get() };
    delete values.passwordHash;
    return values;
  };

  return User;
}
