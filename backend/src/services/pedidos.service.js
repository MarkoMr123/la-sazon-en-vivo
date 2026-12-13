// =============================================================
// Lógica de negocio de los pedidos (acceso a MongoDB).
// El archivo de sockets solo recibe eventos y llama a estas
// funciones; así la lógica queda separada de la comunicación.
// =============================================================
const { ObjectId } = require('mongodb');
const { obtenerDB } = require('../config/db');
const {
  ESTADOS,
  TOTAL_MESAS,
  MAX_CANTIDAD_POR_PLATO,
  MAX_PLATOS_POR_PEDIDO,
} = require('../config/constantes');

/** Error "esperado" cuyo mensaje se puede mostrar al usuario. */
class ErrorDeNegocio extends Error {}

const coleccionPedidos = () => obtenerDB().collection('pedidos');

/** Convierte un texto en ObjectId o lanza un error claro. */
function aObjectId(id, descripcion = 'identificador') {
  if (typeof id !== 'string' || !ObjectId.isValid(id)) {
    throw new ErrorDeNegocio(`El ${descripcion} no es válido`);
  }
  return new ObjectId(id);
}

/** Genera números correlativos (#1, #2, #3...) para que la cocina los identifique fácil. */
async function siguienteNumeroPedido() {
  const contador = await obtenerDB()
    .collection('contadores')
    .findOneAndUpdate(
      { _id: 'pedidos' },
      { $inc: { valor: 1 } },
      { upsert: true, returnDocument: 'after' }
    );
  return contador.valor;
}

/**
 * Calcula el estado general del pedido a partir del estado de sus platos:
 *  - todos listos            -> Listo para Servir
 *  - alguno empezado/listo   -> En Preparación
 *  - ninguno empezado        -> Pendiente
 */
function calcularEstadoPedido(items) {
  if (items.every((item) => item.estado === ESTADOS.LISTO)) return ESTADOS.LISTO;
  if (items.some((item) => item.estado !== ESTADOS.PENDIENTE)) return ESTADOS.EN_PREPARACION;
  return ESTADOS.PENDIENTE;
}

/** Da formato al documento de Mongo para enviarlo al navegador. */
function aFormatoCliente(pedido) {
  const { _id, ...resto } = pedido;
  return { id: _id.toString(), ...resto };
}

// -------------------------------------------------------------
// Crear pedido (lo hace el mozo)
// -------------------------------------------------------------
async function crearPedido({ mesa, items, observacion }, mozo) {
  // 1) Validar mesa
  const numeroMesa = Number(mesa);
  if (!Number.isInteger(numeroMesa) || numeroMesa < 1 || numeroMesa > TOTAL_MESAS) {
    throw new ErrorDeNegocio(`Seleccione una mesa entre 1 y ${TOTAL_MESAS}`);
  }

  // 2) Validar la lista de platos
  if (!Array.isArray(items) || items.length === 0) {
    throw new ErrorDeNegocio('Agregue al menos un plato al pedido');
  }
  if (items.length > MAX_PLATOS_POR_PEDIDO) {
    throw new ErrorDeNegocio('El pedido tiene demasiados platos');
  }

  // 3) Buscar los platos en la BD: el precio y el nombre los tomamos del
  //    servidor, NUNCA del navegador (así nadie puede alterar precios).
  const ids = items.map((item) => aObjectId(item.platoId, 'plato'));
  const platosBD = await obtenerDB()
    .collection('platos')
    .find({ _id: { $in: ids }, disponible: true })
    .toArray();
  const platosPorId = new Map(platosBD.map((p) => [p._id.toString(), p]));

  const itemsPedido = items.map((item) => {
    const plato = platosPorId.get(item.platoId);
    const cantidad = Number(item.cantidad);
    if (!plato) throw new ErrorDeNegocio('Uno de los platos ya no está disponible');
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD_POR_PLATO) {
      throw new ErrorDeNegocio(`La cantidad de "${plato.nombre}" debe estar entre 1 y ${MAX_CANTIDAD_POR_PLATO}`);
    }
    return {
      platoId: plato._id.toString(),
      nombre: plato.nombre,
      emoji: plato.emoji,
      precio: plato.precio,
      cantidad,
      estado: ESTADOS.PENDIENTE,
    };
  });

  const ahora = new Date();
  const pedido = {
    numero: await siguienteNumeroPedido(),
    mesa: numeroMesa,
    mozo: { id: mozo.id, nombre: mozo.nombre },
    items: itemsPedido,
    observacion: String(observacion || '').trim().slice(0, 150),
    total: itemsPedido.reduce((suma, i) => suma + i.precio * i.cantidad, 0),
    estado: ESTADOS.PENDIENTE,
    creadoEn: ahora,
    actualizadoEn: ahora,
  };

  const { insertedId } = await coleccionPedidos().insertOne(pedido);
  pedido._id = insertedId;
  return aFormatoCliente(pedido);
}

// -------------------------------------------------------------
// Consultas
// -------------------------------------------------------------

/** Pedidos que la cocina todavía debe ver (no entregados). */
async function listarPedidosActivos() {
  const pedidos = await coleccionPedidos()
    .find({ estado: { $ne: ESTADOS.ENTREGADO } })
    .sort({ creadoEn: 1 })
    .toArray();
  return pedidos.map(aFormatoCliente);
}

/** Pedidos de un mozo en las últimas 12 horas (su turno). */
async function listarPedidosDelMozo(idMozo) {
  const desde = new Date(Date.now() - 12 * 60 * 60 * 1000);
  const pedidos = await coleccionPedidos()
    .find({ 'mozo.id': idMozo, creadoEn: { $gte: desde } })
    .sort({ creadoEn: -1 })
    .limit(50)
    .toArray();
  return pedidos.map(aFormatoCliente);
}

async function buscarPedido(idPedido) {
  const pedido = await coleccionPedidos().findOne({ _id: aObjectId(idPedido, 'pedido') });
  if (!pedido) throw new ErrorDeNegocio('El pedido no existe');
  return pedido;
}

/** Guarda los platos modificados, recalcula el estado y devuelve el pedido actualizado. */
async function guardarItems(pedido, items) {
  const estado = calcularEstadoPedido(items);
  const actualizadoEn = new Date();
  await coleccionPedidos().updateOne({ _id: pedido._id }, { $set: { items, estado, actualizadoEn } });
  return aFormatoCliente({ ...pedido, items, estado, actualizadoEn });
}

// -------------------------------------------------------------
// Cambios de estado (los hace el cocinero)
// -------------------------------------------------------------

/** "Aceptar": todos los platos pendientes pasan a En Preparación. */
async function aceptarPedido(idPedido) {
  const pedido = await buscarPedido(idPedido);
  if (pedido.estado !== ESTADOS.PENDIENTE) {
    throw new ErrorDeNegocio(`El pedido #${pedido.numero} ya fue aceptado`);
  }
  const items = pedido.items.map((item) => ({ ...item, estado: ESTADOS.EN_PREPARACION }));
  return guardarItems(pedido, items);
}

/** Marca UN plato del pedido como Listo para Servir. */
async function marcarPlatoListo(idPedido, indice) {
  const pedido = await buscarPedido(idPedido);
  const posicion = Number(indice);
  const item = pedido.items[posicion];

  if (!Number.isInteger(posicion) || !item) throw new ErrorDeNegocio('El plato indicado no existe');
  if (pedido.estado === ESTADOS.ENTREGADO) throw new ErrorDeNegocio('El pedido ya fue entregado');
  if (item.estado === ESTADOS.LISTO) throw new ErrorDeNegocio(`"${item.nombre}" ya estaba listo`);

  const items = pedido.items.map((it, i) => (i === posicion ? { ...it, estado: ESTADOS.LISTO } : it));
  return { pedido: await guardarItems(pedido, items), plato: items[posicion] };
}

/** Marca TODOS los platos del pedido como Listo para Servir. */
async function marcarPedidoListo(idPedido) {
  const pedido = await buscarPedido(idPedido);
  if (pedido.estado === ESTADOS.LISTO || pedido.estado === ESTADOS.ENTREGADO) {
    throw new ErrorDeNegocio(`El pedido #${pedido.numero} ya está listo`);
  }
  const items = pedido.items.map((item) => ({ ...item, estado: ESTADOS.LISTO }));
  return guardarItems(pedido, items);
}

// -------------------------------------------------------------
// Entregar (lo hace el mozo cuando lleva el pedido a la mesa)
// -------------------------------------------------------------
async function entregarPedido(idPedido, idMozo) {
  const pedido = await buscarPedido(idPedido);
  if (pedido.mozo.id !== idMozo) throw new ErrorDeNegocio('Solo puede entregar sus propios pedidos');
  if (pedido.estado !== ESTADOS.LISTO) throw new ErrorDeNegocio('El pedido aún no está listo para servir');

  const actualizadoEn = new Date();
  await coleccionPedidos().updateOne(
    { _id: pedido._id },
    { $set: { estado: ESTADOS.ENTREGADO, actualizadoEn } }
  );
  return aFormatoCliente({ ...pedido, estado: ESTADOS.ENTREGADO, actualizadoEn });
}

module.exports = {
  ErrorDeNegocio,
  calcularEstadoPedido,
  crearPedido,
  listarPedidosActivos,
  listarPedidosDelMozo,
  aceptarPedido,
  marcarPlatoListo,
  marcarPedidoListo,
  entregarPedido,
};
