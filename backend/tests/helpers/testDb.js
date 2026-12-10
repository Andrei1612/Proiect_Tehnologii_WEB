import {
  createSequelizeInstance,
  initDatabase,
} from '../../src/config/database.js';
import { initModels } from '../../src/models/index.js';

export async function createTestDatabase() {
  const sequelize = createSequelizeInstance({
    nodeEnv: 'test',
    storage: ':memory:',
    logging: false,
  });

  const db = initModels(sequelize);
  await initDatabase(sequelize, { force: true });

  return {
    ...db,
    async reset() {
      await initDatabase(sequelize, { force: true });
    },
    async close() {
      await sequelize.close();
    },
  };
}
