// =============================================================
// Interfaz del COCINERO: dashboard de pedidos en tiempo real
// =============================================================
const sesion = exigirRol('cocinero');

const pedidos = new Map(); // pedidoId -> pedido activo (no entregado)

// Cada estado se dibuja en su propia columna del tablero
const COLUMNAS = {
  [ESTADOS.PENDIENTE]: { lista: 'colPendiente', cuenta: 'cuentaPendiente' },
  [ESTADOS.EN_PREPARACION]: { lista: 'colPreparacion', cuenta: 'cuentaPreparacion' },
  [ESTADOS.LISTO]: { lista: 'colListo', cuenta: 'cuentaListo' },
};

let socket = null;
const idsNuevos = new Set(); // para animar los pedidos recién llegados

if (sesion) iniciar();

function iniciar() {
  prepararEncabezado(sesion.usuario);
  socket = conectarTiempoReal(sesion.token);
  escucharEventos();

  // Un solo listener para todos los botones del tablero
  document.querySelector('.tablero').addEventListener('click', manejarClic);

  // Refresca los "hace X min" cada 30 segundos
  setInterval(pintarTablero, 30000);
}

// =============================================================
// Eventos que llegan del servidor
// =============================================================
function escucharEventos() {
  socket.on('pedidos:iniciales', (lista) => {
    pedidos.clear();
    lista.forEach((p) => pedidos.set(p.id, p));
    pintarTablero();
  });

  // ¡Llegó un pedido nuevo de un mozo! (aparece sin recargar la página)
  socket.on('pedido:nuevo', (pedido) => {
    pedidos.set(pedido.id, pedido);
    idsNuevos.add(pedido.id);
    pintarTablero();
    reproducirSonido(660);
    mostrarAviso(`🆕 Pedido #${pedido.numero} · Mesa ${pedido.mesa} (${pedido.mozo.nombre})`, 'info');
  });

  // Un pedido cambió (lo cambió otro cocinero o el mozo lo entregó)
  socket.on('pedido:actualizado', (pedido) => {
    if (pedido.estado === ESTADOS.ENTREGADO) pedidos.delete(pedido.id); // sale del tablero
    else pedidos.set(pedido.id, pedido);
    pintarTablero();
  });

  socket.on('personal:conectado', ({ mozos }) => {
    document.getElementById('personalConectado').textContent = `🧑‍💼 Mozos conectados: ${mozos}`;
  });
}

// =============================================================
// Dibujo del tablero
// =============================================================
function pintarTablero() {
  for (const [estado, { lista, cuenta }] of Object.entries(COLUMNAS)) {
    const delEstado = [...pedidos.values()]
      .filter((p) => p.estado === estado)
      .sort((a, b) => new Date(a.creadoEn) - new Date(b.creadoEn)); // el más antiguo primero

    document.getElementById(cuenta).textContent = delEstado.length;
    document.getElementById(lista).innerHTML = delEstado.length
      ? delEstado.map(tarjetaPedido).join('')
      : '<p class="vacio">Sin pedidos</p>';
  }
  idsNuevos.clear(); // la animación de "recién llegado" se muestra solo una vez
}

function tarjetaPedido(p) {
  const minutos = minutosDesde(p.creadoEn);
  const demorado = minutos >= 20 && p.estado !== ESTADOS.LISTO;

  return `
    <article class="comanda ${idsNuevos.has(p.id) ? 'comanda--nueva' : ''} ${demorado ? 'comanda--demorada' : ''}">
      <header class="comanda__cabecera">
        <span class="comanda__mesa">Mesa ${p.mesa}</span>
        <span class="comanda__numero">#${p.numero}</span>
      </header>
      <p class="comanda__meta">🧑‍💼 ${escaparHTML(p.mozo.nombre)} · ${formatearHora(p.creadoEn)} · hace ${minutos} min</p>
      <ul class="comanda__items">
        ${p.items.map((item, indice) => `
          <li class="${item.estado === ESTADOS.LISTO ? 'item--listo' : ''}">
            <span class="comanda__cantidad">${item.cantidad}×</span>
            <span class="comanda__plato">${item.emoji} ${escaparHTML(item.nombre)}</span>
            ${item.estado === ESTADOS.LISTO
              ? '<span class="estado estado--mini estado--listo">Listo</span>'
              : p.estado === ESTADOS.EN_PREPARACION
                ? `<button class="boton boton--mini" data-accion="plato-listo" data-id="${p.id}" data-indice="${indice}">Listo</button>`
                : ''}
          </li>`).join('')}
      </ul>
      ${p.observacion ? `<p class="comanda__obs">📝 ${escaparHTML(p.observacion)}</p>` : ''}
      <footer class="comanda__acciones">
        ${p.estado === ESTADOS.PENDIENTE
          ? `<button class="boton boton--primario" data-accion="aceptar" data-id="${p.id}">Aceptar / Preparar 🔥</button>` : ''}
        ${p.estado === ESTADOS.EN_PREPARACION
          ? `<button class="boton boton--exito" data-accion="todo-listo" data-id="${p.id}">Todo listo para servir ✅</button>` : ''}
        ${p.estado === ESTADOS.LISTO
          ? '<span class="comanda__espera">Esperando que el mozo lo recoja…</span>' : ''}
      </footer>
    </article>`;
}

// =============================================================
// Acciones del cocinero
// =============================================================
const ACCIONES = {
  'aceptar': (d) => emitirConRespuesta(socket, 'pedido:aceptar', { pedidoId: d.id }),
  'plato-listo': (d) => emitirConRespuesta(socket, 'plato:listo', { pedidoId: d.id, indice: Number(d.indice) }),
  'todo-listo': (d) => emitirConRespuesta(socket, 'pedido:listo', { pedidoId: d.id }),
};

async function manejarClic(evento) {
  const boton = evento.target.closest('[data-accion]');
  if (!boton) return;

  boton.disabled = true;
  try {
    // El tablero se actualiza cuando llega "pedido:actualizado" desde el servidor,
    // así todos los cocineros conectados ven exactamente lo mismo.
    await ACCIONES[boton.dataset.accion](boton.dataset);
  } catch (error) {
    mostrarAviso(error.message, 'error');
    boton.disabled = false;
  }
}
