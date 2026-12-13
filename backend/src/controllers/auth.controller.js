// =============================================================
// Controlador de autenticación: login y registro de usuarios
// =============================================================
const bcrypt = require('bcryptjs');
const { obtenerDB } = require('../config/db');
const { generarToken } = require('../middlewares/auth');
const { ROLES } = require('../config/constantes');

/** Datos del usuario que sí se pueden enviar al navegador (sin contraseña). */
function usuarioPublico(usuario) {
  return { id: usuario._id.toString(), nombre: usuario.nombre, usuario: usuario.usuario, rol: usuario.rol };
}

// POST /api/auth/login   body: { usuario, password }
async function iniciarSesion(req, res) {
  const usuario = String(req.body?.usuario || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!usuario || !password) {
    return res.status(400).json({ mensaje: 'Ingrese usuario y contraseña' });
  }

  const encontrado = await obtenerDB().collection('usuarios').findOne({ usuario });

  // Mismo mensaje si no existe o si la clave es incorrecta (no damos pistas)
  const claveCorrecta = encontrado && (await bcrypt.compare(password, encontrado.passwordHash));
  if (!claveCorrecta) {
    return res.status(401).json({ mensaje: 'Usuario o contraseña incorrectos' });
  }

  res.json({ token: generarToken(encontrado), usuario: usuarioPublico(encontrado) });
}

// POST /api/auth/registro   body: { nombre, usuario, password, rol }
async function registrarUsuario(req, res) {
  const nombre = String(req.body?.nombre || '').trim();
  const usuario = String(req.body?.usuario || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const rol = String(req.body?.rol || '');

  // Validaciones
  if (nombre.length < 3 || nombre.length > 50) {
    return res.status(400).json({ mensaje: 'El nombre debe tener entre 3 y 50 caracteres' });
  }
  if (!/^[a-z0-9._]{3,20}$/.test(usuario)) {
    return res.status(400).json({ mensaje: 'El usuario debe tener de 3 a 20 caracteres (letras, números, punto o guion bajo)' });
  }
  if (password.length < 6) {
    return res.status(400).json({ mensaje: 'La contraseña debe tener al menos 6 caracteres' });
  }
  if (!Object.values(ROLES).includes(rol)) {
    return res.status(400).json({ mensaje: 'El rol debe ser "mozo" o "cocinero"' });
  }

  const coleccion = obtenerDB().collection('usuarios');
  if (await coleccion.findOne({ usuario })) {
    return res.status(409).json({ mensaje: 'Ese nombre de usuario ya está registrado' });
  }

  const nuevo = {
    nombre,
    usuario,
    rol,
    passwordHash: await bcrypt.hash(password, 10), // nunca guardamos la clave en texto plano
    creadoEn: new Date(),
  };
  const { insertedId } = await coleccion.insertOne(nuevo);
  nuevo._id = insertedId;

  res.status(201).json({ token: generarToken(nuevo), usuario: usuarioPublico(nuevo) });
}

module.exports = { iniciarSesion, registrarUsuario };
