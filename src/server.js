const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config();
const app = express();

app.use(cors({
    origin: [
        'https://fondo.waplicaciones.co',
        'http://localhost',
        'http://127.0.0.1'
    ],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.options('*', cors());
app.use(express.json());

// Servir frontend estático
app.use(express.static(path.join(__dirname, '..', 'public')));

// Rutas
const authRoutes = require('./routes/auth');
app.use('/api/auth', authRoutes);

const usuariosRoutes = require('./routes/usuarios');
app.use('/api/usuarios', usuariosRoutes);

const parametrosRoutes = require('./routes/parametros');
app.use('/api/parametros', parametrosRoutes);

const parametrosAhorroRoutes = require('./routes/parametrosAhorro');
app.use('/api/parametros-ahorro', parametrosAhorroRoutes);

const lineasCreditoRoutes = require('./routes/lineasCredito');
app.use('/api/lineas-credito', lineasCreditoRoutes);

const creditosRoutes = require('./routes/creditos');
app.use('/api/creditos', creditosRoutes);

const aportesRoutes = require('./routes/aportes');
app.use('/api/aportes', aportesRoutes);

const reportesRoutes = require('./routes/reportes');
app.use('/api/reportes', reportesRoutes);

const plantillasRoutes = require('./routes/plantillas');
app.use('/api/plantillas', plantillasRoutes);

const eventosRoutes = require('./routes/eventos');
app.use('/api/eventos', eventosRoutes);

const postulacionesRoutes = require('./routes/postulaciones');
app.use('/api/postulaciones', postulacionesRoutes);

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`Fondo API corriendo en puerto ${PORT}`);
});

module.exports = app;
