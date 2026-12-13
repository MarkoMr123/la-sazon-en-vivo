// =============================================================
// Datos iniciales: usuarios de prueba y carta del restaurante.
// Se insertan automáticamente la primera vez que arranca el
// servidor (si las colecciones están vacías).
// =============================================================
const bcrypt = require('bcryptjs');
const { ROLES } = require('../config/constantes');

const CLAVE_DEMO = '123456';

const USUARIOS_DEMO = [
  { nombre: 'Carlos Mozo', usuario: 'mozo1', rol: ROLES.MOZO },
  { nombre: 'Lucía Mozo', usuario: 'mozo2', rol: ROLES.MOZO },
  { nombre: 'Chef Ramírez', usuario: 'cocinero1', rol: ROLES.COCINERO },
];

const PLATOS = [
  { nombre: 'Hamburguesa clásica', categoria: 'Fondos', precio: 22.0, emoji: '🍔' },
  { nombre: 'Lomo saltado', categoria: 'Fondos', precio: 32.0, emoji: '🥩' },
  { nombre: 'Ají de gallina', categoria: 'Fondos', precio: 26.0, emoji: '🍛' },
  { nombre: 'Pollo a la brasa (1/4)', categoria: 'Fondos', precio: 24.0, emoji: '🍗' },
  { nombre: 'Ceviche de pescado', categoria: 'Entradas', precio: 28.0, emoji: '🐟' },
  { nombre: 'Ensalada César', categoria: 'Entradas', precio: 18.0, emoji: '🥗' },
  { nombre: 'Papa a la huancaína', categoria: 'Entradas', precio: 14.0, emoji: '🥔' },
  { nombre: 'Chicha morada (jarra)', categoria: 'Bebidas', precio: 12.0, emoji: '🍹' },
  { nombre: 'Refresco', categoria: 'Bebidas', precio: 6.0, emoji: '🥤' },
  { nombre: 'Limonada', categoria: 'Bebidas', precio: 8.0, emoji: '🍋' },
  { nombre: 'Suspiro limeño', categoria: 'Postres', precio: 12.0, emoji: '🍮' },
  { nombre: 'Picarones', categoria: 'Postres', precio: 10.0, emoji: '🍩' },
];

/**
 * Inserta usuarios y platos solo si las colecciones están vacías.
 * Así no se duplican datos cada vez que se reinicia el servidor.
 */
async function cargarDatosIniciales(db) {
  const usuarios = db.collection('usuarios');
  const platos = db.collection('platos');

  if ((await usuarios.countDocuments()) === 0) {
    const passwordHash = await bcrypt.hash(CLAVE_DEMO, 10);
    await usuarios.insertMany(
      USUARIOS_DEMO.map((u) => ({ ...u, passwordHash, creadoEn: new Date() }))
    );
    console.log(`👤 Usuarios de prueba creados (clave: ${CLAVE_DEMO})`);
  }

  if ((await platos.countDocuments()) === 0) {
    await platos.insertMany(PLATOS.map((p) => ({ ...p, disponible: true })));
    console.log(`🍽️  Carta cargada con ${PLATOS.length} platos`);
  }
}

module.exports = { cargarDatosIniciales, USUARIOS_DEMO, PLATOS, CLAVE_DEMO };
