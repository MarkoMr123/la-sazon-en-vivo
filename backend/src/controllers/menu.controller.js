// =============================================================
// Controlador de la carta (menú) y configuración de mesas
// =============================================================
const { obtenerDB } = require('../config/db');
const { TOTAL_MESAS } = require('../config/constantes');

// GET /api/menu  -> { totalMesas, platos: [...] }
async function obtenerMenu(req, res) {
  const platos = await obtenerDB()
    .collection('platos')
    .find({ disponible: true })
    .sort({ categoria: 1, nombre: 1 })
    .toArray();

  res.json({
    totalMesas: TOTAL_MESAS,
    platos: platos.map((p) => ({
      id: p._id.toString(),
      nombre: p.nombre,
      categoria: p.categoria,
      precio: p.precio,
      emoji: p.emoji,
    })),
  });
}

module.exports = { obtenerMenu };
