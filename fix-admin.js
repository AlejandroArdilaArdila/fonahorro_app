const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config();

async function fix() {
    const conn = await mysql.createConnection({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        port: process.env.DB_PORT
    });
    const hash = await bcrypt.hash('Admin123*', 10);
    await conn.query('UPDATE usuarios SET password = ? WHERE documento = ?', [hash, '0000000000']);
    console.log('Password del admin actualizado. Credenciales: documento=0000000000 / password=Admin123*');
    await conn.end();
}
fix().catch(console.error);
