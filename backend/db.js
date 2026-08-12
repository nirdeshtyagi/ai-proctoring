const mysql = require("mysql2/promise");
require("dotenv").config();

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,

  ssl: {
    rejectUnauthorized: false,
  },

  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

async function setupDatabase() {
  try {
    const connection = await pool.getConnection();

    console.log("✅ Aiven MySQL connected successfully");

    await connection.query(`
      CREATE TABLE IF NOT EXISTS proctoring_events (
        id INT AUTO_INCREMENT PRIMARY KEY,
        session_id VARCHAR(100) NOT NULL,
        event_type VARCHAR(50) NOT NULL,
        message VARCHAR(255) NOT NULL,
        severity VARCHAR(20) NOT NULL,
        face_count INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log("✅ proctoring_events table is ready");

    connection.release();
  } catch (error) {
    console.error(
      "❌ Database setup failed:",
      error.message
    );
  }
}

setupDatabase();

module.exports = pool;