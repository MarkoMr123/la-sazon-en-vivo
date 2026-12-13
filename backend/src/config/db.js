// =============================================================
// Conexión a MongoDB usando el driver oficial (MongoClient)
// =============================================================
const { MongoClient } = require('mongodb');

let cliente = null; // instancia de MongoClient (una sola para toda la app)
let db = null;      // referencia a la base de datos seleccionada

/**
 * Abre la conexión con MongoDB y crea los índices necesarios.
 * Se llama una sola vez al iniciar el servidor.
 */
async function conectarDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Falta la variable de entorno MONGODB_URI (revise su archivo .env)');
  }

  cliente = new MongoClient(uri);
  await cliente.connect();
  db = cliente.db(process.env.DB_NAME || 'restaurante_rt');

  // Índices: evitan usuarios repetidos y aceleran las consultas de pedidos
  await db.collection('usuarios').createIndex({ usuario: 1 }, { unique: true });
  await db.collection('pedidos').createIndex({ estado: 1, creadoEn: 1 });
  await db.collection('pedidos').createIndex({ 'mozo.id': 1, creadoEn: -1 });

  console.log(`✅ MongoDB conectado (base de datos: ${db.databaseName})`);
  return db;
}

/** Devuelve la base de datos ya conectada. */
function obtenerDB() {
  if (!db) throw new Error('La base de datos aún no está conectada');
  return db;
}

/** Cierra la conexión (útil para scripts como el seed). */
async function cerrarDB() {
  if (cliente) await cliente.close();
  cliente = null;
  db = null;
}

module.exports = { conectarDB, obtenerDB, cerrarDB };
