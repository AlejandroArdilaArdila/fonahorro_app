const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

async function setup() {
    // Conexión sin base de datos para poder crearla
    const conn = await mysql.createConnection({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        port: process.env.DB_PORT,
        multipleStatements: true
    });

    const sql = fs.readFileSync(path.join(__dirname, 'database.sql'), 'utf8');

    console.log('Ejecutando script de base de datos...');
    try {
        await conn.query(sql);
        console.log('✓ Base de datos creada correctamente.');
        console.log('✓ Tablas: usuarios, parametros, parametros_ahorro, lineas_credito, creditos, aportes');
        console.log('✓ Datos iniciales insertados.');
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            console.log('⚠ Algunos datos iniciales ya existían (ignorado).');
        } else {
            throw err;
        }
    } finally {
        await conn.end();
    }
}

setup().catch(err => {
    console.error('Error al configurar la BD:', err.message);
    process.exit(1);
});
