const { Pool } = require('pg');

const pool = new Pool({
  connectionString: 'postgresql://postgres:13812002@localhost:5432/ecommerce'
});

pool.query("UPDATE users SET role='ADMIN' WHERE id=2", (err, res) => {
  if (err) {
    console.error('Error:', err.message);
  } else {
    console.log('User 2 promoted to ADMIN');
  }
  pool.end();
});
