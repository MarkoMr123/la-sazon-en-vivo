// =============================================================
// Punto de entrada del servidor
//  - Express sirve la API REST y los archivos del frontend
//  - Socket.IO comparte el MISMO servidor HTTP para el tiempo real
// =============================================================
require('dotenv').config({ quiet: true });

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const { conectarDB, obtenerDB } = require('./config/db');
const { cargarDatosIniciales } = require('./data/datosIniciales');
const apiRoutes = require('./routes/api.routes');
const { configurarSockets } = require('./sockets/pedidos.socket');

const PUERTO = process.env.PORT || 3000;
const CARPETA_FRONTEND = path.join(__dirname, '..', '..', 'frontend');

const app = express();
const servidorHttp = http.createServer(app); // Socket.IO necesita el servidor HTTP "puro"
const io = new Server(servidorHttp);         // mismo origen que el frontend: no requiere CORS

// ---------- Middlewares ----------
app.use(express.json({ limit: '20kb' }));
app.use(express.static(CARPETA_FRONTEND)); // index.html, mozo.html, cocina.html, css, js

// ---------- Rutas ----------
app.use('/api', apiRoutes);

// Cualquier otra ruta /api que no exista
app.use('/api', (req, res) => res.status(404).json({ mensaje: 'Ruta no encontrada' }));

// Manejador de errores general (Express 5 captura también los errores de funciones async)
app.use((error, req, res, next) => {
  console.error('Error no controlado:', error);
  res.status(500).json({ mensaje: 'Error interno del servidor' });
});

// ---------- Tiempo real ----------
configurarSockets(io);

// ---------- Arranque ----------
async function iniciar() {
  try {
    await conectarDB();
    await cargarDatosIniciales(obtenerDB());
    servidorHttp.listen(PUERTO, () => {
      console.log(`🚀 Servidor escuchando en http://localhost:${PUERTO}`);
    });
  } catch (error) {
    console.error('❌ No se pudo iniciar el servidor:', error.message);
    process.exit(1);
  }
}

iniciar();
