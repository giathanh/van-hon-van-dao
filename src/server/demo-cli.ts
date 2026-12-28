import { pool } from './db.js';
import { manageDemo } from './demo.js';

const action = process.argv[2];
if (!process.env.DATABASE_URL || process.env.NODE_ENV === 'production') throw new Error('A non-production DATABASE_URL is required');
if (action !== 'reset' && action !== 'revoke' && action !== 'grant') throw new Error('Expected reset, revoke or grant');
try {
  await manageDemo(action);
  console.log('Demo account:', action);
} finally {
  await pool.end();
}
