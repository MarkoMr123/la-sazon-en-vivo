// =============================================================
// Rutas HTTP (REST) de la aplicación
// =============================================================
const { Router } = require('express');
const { iniciarSesion, registrarUsuario } = require('../controllers/auth.controller');
const { obtenerMenu } = require('../controllers/menu.controller');
const { requiereAutenticacion } = require('../middlewares/auth');

const router = Router();

// Autenticación (públicas)
router.post('/auth/login', iniciarSesion);
router.post('/auth/registro', registrarUsuario);

// Carta del restaurante (requiere sesión iniciada)
router.get('/menu', requiereAutenticacion, obtenerMenu);

// Para comprobar que el servidor está vivo (útil en Render/Railway)
router.get('/salud', (req, res) => res.json({ estado: 'ok', hora: new Date().toISOString() }));

module.exports = router;
