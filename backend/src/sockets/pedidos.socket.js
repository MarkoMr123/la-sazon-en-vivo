// =============================================================
// Comunicación en tiempo real con Socket.IO
//
// Salas (rooms):
//   - "cocina"        -> todos los cocineros conectados
//   - "mozo:<id>"     -> cada mozo tiene su propia sala (puede tener
//                        varias pestañas o dispositivos abiertos)
//
// Flujo:
//   Mozo  --pedido:crear-->  Servidor  --pedido:nuevo-->  Cocina
//   Cocina --plato:listo-->  Servidor  --notificacion--> Mozo que tomó el pedido
// =============================================================
const { autenticarSocket } = require('../middlewares/auth');
const { ROLES, EVENTOS, SALAS, ESTADOS } = require('../config/constantes');
const servicio = require('../services/pedidos.service');

/**
 * Envuelve un manejador de evento para:
 *  1) permitirlo solo a un rol (un mozo no puede marcar platos listos, etc.)
 *  2) capturar errores y responder al cliente mediante el "acknowledgement" (callback)
 */
function soloParaRol(socket, rolPermitido, manejador) {
  return async (datos, responder) => {
    const responderSeguro = typeof responder === 'function' ? responder : () => {};
    try {
      if (socket.data.usuario.rol !== rolPermitido) {
        throw new servicio.ErrorDeNegocio('No tiene permiso para realizar esta acción');
      }
      const resultado = await manejador(datos || {});
      responderSeguro({ ok: true, ...resultado });
    } catch (error) {
      const esperado = error instanceof servicio.ErrorDeNegocio;
      if (!esperado) console.error('Error en socket:', error);
      responderSeguro({ ok: false, mensaje: esperado ? error.message : 'Error interno del servidor' });
    }
  };
}

/** Cuenta cuántas personas de cada rol están conectadas y avisa a todos. */
async function emitirPersonalConectado(io) {
  const sockets = await io.fetchSockets();
  const conectados = { mozos: new Set(), cocineros: new Set() };
  for (const s of sockets) {
    const { id, rol } = s.data.usuario;
    (rol === ROLES.MOZO ? conectados.mozos : conectados.cocineros).add(id);
  }
  io.emit(EVENTOS.PERSONAL_CONECTADO, {
    mozos: conectados.mozos.size,
    cocineros: conectados.cocineros.size,
  });
}

function configurarSockets(io) {
  // Ningún socket se conecta sin token válido
  io.use(autenticarSocket);

  io.on('connection', async (socket) => {
    const usuario = socket.data.usuario; // { id, nombre, rol }
    console.log(`🔌 Conectado: ${usuario.nombre} (${usuario.rol}) - socket ${socket.id}`);

    /** Envía el pedido actualizado a la cocina y al mozo dueño del pedido. */
    const difundirActualizacion = (pedido) => {
      io.to(SALAS.COCINA).to(SALAS.mozo(pedido.mozo.id)).emit(EVENTOS.PEDIDO_ACTUALIZADO, pedido);
    };

    /** Envía una notificación solo al mozo que tomó el pedido. */
    const notificarMozo = (pedido, tipo, mensaje) => {
      io.to(SALAS.mozo(pedido.mozo.id)).emit(EVENTOS.NOTIFICACION, {
        tipo,
        mensaje,
        pedidoId: pedido.id,
        mesa: pedido.mesa,
        hora: new Date().toISOString(),
      });
    };

    // ---------- Unirse a la sala según el rol y enviar el estado inicial ----------
    try {
      if (usuario.rol === ROLES.COCINERO) {
        socket.join(SALAS.COCINA);
        socket.emit(EVENTOS.PEDIDOS_INICIALES, await servicio.listarPedidosActivos());
      } else {
        socket.join(SALAS.mozo(usuario.id));
        socket.emit(EVENTOS.PEDIDOS_INICIALES, await servicio.listarPedidosDelMozo(usuario.id));
      }
      await emitirPersonalConectado(io);
    } catch (error) {
      console.error('Error al preparar la conexión:', error);
    }

    // ================= Eventos del MOZO =================

    socket.on(
      EVENTOS.CREAR_PEDIDO,
      soloParaRol(socket, ROLES.MOZO, async (datos) => {
        const pedido = await servicio.crearPedido(datos, usuario);
        // La cocina recibe el pedido al instante (sin recargar la página)
        io.to(SALAS.COCINA).emit(EVENTOS.PEDIDO_NUEVO, pedido);
        // Las demás pestañas del mismo mozo también se actualizan
        socket.to(SALAS.mozo(usuario.id)).emit(EVENTOS.PEDIDO_ACTUALIZADO, pedido);
        return { pedido };
      })
    );

    socket.on(
      EVENTOS.ENTREGAR_PEDIDO,
      soloParaRol(socket, ROLES.MOZO, async ({ pedidoId }) => {
        const pedido = await servicio.entregarPedido(pedidoId, usuario.id);
        difundirActualizacion(pedido);
        return { pedido };
      })
    );

    // ================= Eventos del COCINERO =================

    socket.on(
      EVENTOS.ACEPTAR_PEDIDO,
      soloParaRol(socket, ROLES.COCINERO, async ({ pedidoId }) => {
        const pedido = await servicio.aceptarPedido(pedidoId);
        difundirActualizacion(pedido);
        notificarMozo(pedido, 'info', `👨‍🍳 Cocina aceptó el pedido #${pedido.numero} (Mesa ${pedido.mesa}). Está en preparación.`);
        return { pedido };
      })
    );

    socket.on(
      EVENTOS.PLATO_LISTO,
      soloParaRol(socket, ROLES.COCINERO, async ({ pedidoId, indice }) => {
        const { pedido, plato } = await servicio.marcarPlatoListo(pedidoId, indice);
        difundirActualizacion(pedido);

        if (pedido.estado === ESTADOS.LISTO) {
          notificarMozo(pedido, 'listo', `✅ ¡Pedido #${pedido.numero} completo! Mesa ${pedido.mesa}: todo está listo para servir.`);
        } else {
          notificarMozo(pedido, 'listo', `🍽️ Mesa ${pedido.mesa}: ${plato.cantidad} × ${plato.nombre} listo para servir.`);
        }
        return { pedido };
      })
    );

    socket.on(
      EVENTOS.PEDIDO_LISTO,
      soloParaRol(socket, ROLES.COCINERO, async ({ pedidoId }) => {
        const pedido = await servicio.marcarPedidoListo(pedidoId);
        difundirActualizacion(pedido);
        notificarMozo(pedido, 'listo', `✅ ¡Pedido #${pedido.numero} completo! Mesa ${pedido.mesa}: todo está listo para servir.`);
        return { pedido };
      })
    );

    // ================= Desconexión =================
    socket.on('disconnect', async (motivo) => {
      console.log(`❎ Desconectado: ${usuario.nombre} (${motivo})`);
      await emitirPersonalConectado(io).catch(() => {});
    });
  });
}

module.exports = { configurarSockets };
