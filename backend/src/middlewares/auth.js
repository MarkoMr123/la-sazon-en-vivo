// =============================================================
// Autenticación con JWT: se usa tanto en las rutas HTTP como en
// el "handshake" (conexión inicial) de Socket.IO.
// =============================================================
const jwt = require('jsonwebtoken');

const DURACION_TOKEN = '8h'; // un turno de trabajo

function obtenerSecreto() {
  const secreto = process.env.JWT_SECRET;
  if (!secreto) throw new Error('Falta la variable de entorno JWT_SECRET');
  return secreto;
}

/** Crea un token con los datos mínimos del usuario. */
function generarToken(usuario) {
  return jwt.sign(
    { id: usuario._id.toString(), nombre: usuario.nombre, rol: usuario.rol },
    obtenerSecreto(),
    { expiresIn: DURACION_TOKEN }
  );
}

/** Verifica un token y devuelve sus datos (lanza error si no es válido). */
function verificarToken(token) {
  return jwt.verify(token, obtenerSecreto());
}

/** Middleware de Express: exige "Authorization: Bearer <token>". */
function requiereAutenticacion(req, res, next) {
  const encabezado = req.headers.authorization || '';
  const [tipo, token] = encabezado.split(' ');

  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ mensaje: 'Debe iniciar sesión' });
  }
  try {
    req.usuario = verificarToken(token);
    next();
  } catch {
    return res.status(401).json({ mensaje: 'Sesión expirada o inválida' });
  }
}

/** Middleware de Socket.IO: rechaza conexiones sin un token válido. */
function autenticarSocket(socket, next) {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('NO_AUTORIZADO'));
  try {
    socket.data.usuario = verificarToken(token); // { id, nombre, rol }
    next();
  } catch {
    next(new Error('NO_AUTORIZADO'));
  }
}

module.exports = { generarToken, requiereAutenticacion, autenticarSocket };
