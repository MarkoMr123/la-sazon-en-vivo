// =============================================================
// Constantes compartidas por todo el backend
// =============================================================

// Roles permitidos en el sistema
const ROLES = Object.freeze({
  MOZO: 'mozo',
  COCINERO: 'cocinero',
});

// Estados por los que pasa un pedido (y cada plato del pedido)
const ESTADOS = Object.freeze({
  PENDIENTE: 'Pendiente',              // el mozo lo envió, la cocina aún no lo acepta
  EN_PREPARACION: 'En Preparación',    // la cocina lo aceptó y está trabajando
  LISTO: 'Listo para Servir',          // terminado, el mozo debe recogerlo
  ENTREGADO: 'Entregado',              // el mozo ya lo llevó a la mesa
});

// Nombres de los eventos de Socket.IO (así cliente y servidor usan los mismos textos)
const EVENTOS = Object.freeze({
  // Cliente -> Servidor
  CREAR_PEDIDO: 'pedido:crear',
  ACEPTAR_PEDIDO: 'pedido:aceptar',
  PLATO_LISTO: 'plato:listo',
  PEDIDO_LISTO: 'pedido:listo',
  ENTREGAR_PEDIDO: 'pedido:entregar',
  // Servidor -> Cliente
  PEDIDOS_INICIALES: 'pedidos:iniciales',
  PEDIDO_NUEVO: 'pedido:nuevo',
  PEDIDO_ACTUALIZADO: 'pedido:actualizado',
  NOTIFICACION: 'notificacion',
  PERSONAL_CONECTADO: 'personal:conectado',
});

// Nombres de las "salas" (rooms) de Socket.IO
const SALAS = Object.freeze({
  COCINA: 'cocina',
  mozo: (idMozo) => `mozo:${idMozo}`,
});

const TOTAL_MESAS = Number(process.env.TOTAL_MESAS) || 12;
const MAX_CANTIDAD_POR_PLATO = 20;
const MAX_PLATOS_POR_PEDIDO = 30;

module.exports = {
  ROLES,
  ESTADOS,
  EVENTOS,
  SALAS,
  TOTAL_MESAS,
  MAX_CANTIDAD_POR_PLATO,
  MAX_PLATOS_POR_PEDIDO,
};
