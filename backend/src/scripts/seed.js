// =============================================================
// Script manual:  npm run seed
// Borra usuarios, platos y pedidos y vuelve a cargar los datos de
// prueba. Útil para dejar la base limpia antes de una demostración.
// =============================================================
require('dotenv').config({ quiet: true });
const { conectarDB, cerrarDB } = require('../config/db');
const { cargarDatosIniciales } = require('../data/datosIniciales');

(async () => {
  try {
    const db = await conectarDB();
    await db.collection('usuarios').deleteMany({});
    await db.collection('platos').deleteMany({});
    await db.collection('pedidos').deleteMany({});
    await db.collection('contadores').deleteMany({});
    await cargarDatosIniciales(db);
    console.log('🌱 Base de datos reiniciada correctamente');
  } catch (error) {
    console.error('❌ Error al ejecutar el seed:', error.message);
    process.exitCode = 1;
  } finally {
    await cerrarDB();
  }
})();
