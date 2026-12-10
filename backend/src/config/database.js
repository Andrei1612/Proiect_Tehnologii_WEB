import fs from 'node:fs';
import path from 'node:path';
import { Sequelize } from 'sequelize';
import { env } from './env.js';

function runSqlitePragma(connection, pragmaSql) {
  return new Promise((resolve, reject) => {
    connection.run(pragmaSql, (err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

export function createSequelizeInstance(options = {}) {
  const isTest = (options.nodeEnv || env.nodeEnv) === 'test';
  const storage =
    options.storage ?? (isTest ? env.databaseTestStorage : env.databaseStorage);

  if (storage && storage !== ':memory:') {
    fs.mkdirSync(path.dirname(storage), { recursive: true });
  }

  const sequelize = new Sequelize({
    dialect: 'sqlite',
    storage,
    logging: options.logging ?? (env.dbLogging ? console.log : false),
    pool: {
      max: 1,
      min: 1,
      idle: 30000,
    },
    define: {
      freezeTableName: false,
      timestamps: true,
    },
  });

  const queryGenerator = sequelize.getQueryInterface().queryGenerator;
  const originalAttributesToSQL =
    queryGenerator.attributesToSQL.bind(queryGenerator);
  queryGenerator.attributesToSQL = (attributes, opts) => {
    const result = originalAttributesToSQL(attributes, opts);
    for (const name of Object.keys(attributes)) {
      const attr = attributes[name];
      if (
        attr &&
        typeof attr === 'object' &&
        typeof attr.check === 'string' &&
        attr.check.trim()
      ) {
        const fieldName = attr.field || name;
        if (typeof result[fieldName] === 'string') {
          result[fieldName] = `${result[fieldName]} CHECK (${attr.check})`;
        }
      }
    }
    return result;
  };

  sequelize.addHook('afterConnect', async (connection) => {
    await runSqlitePragma(connection, 'PRAGMA foreign_keys = ON;');
    await runSqlitePragma(connection, 'PRAGMA busy_timeout = 5000;');
  });

  return sequelize;
}

export const sequelize = createSequelizeInstance();

export async function configureDatabasePragmas(sequelizeInstance = sequelize) {
  await sequelizeInstance.query('PRAGMA foreign_keys = ON;');
  await sequelizeInstance.query('PRAGMA busy_timeout = 5000;');

  const storage = sequelizeInstance.options.storage;
  if (storage && storage !== ':memory:') {
    await sequelizeInstance.query('PRAGMA journal_mode = WAL;');
  }
}

export async function initDatabase(
  sequelizeInstance = sequelize,
  { force = false } = {}
) {
  await sequelizeInstance.authenticate();
  await configureDatabasePragmas(sequelizeInstance);
  if (force) {
    await sequelizeInstance.query('PRAGMA foreign_keys = OFF;');
  }
  try {
    await sequelizeInstance.sync({ force });
  } finally {
    await sequelizeInstance.query('PRAGMA foreign_keys = ON;');
  }
  return sequelizeInstance;
}
