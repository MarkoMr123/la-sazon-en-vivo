// =============================================================
// Interfaz del MOZO: toma de pedidos y seguimiento en tiempo real
// =============================================================
const sesion = exigirRol('mozo');

// ---------- Estado de la pantalla ----------
let platos = [];                 // carta que viene de la API
let mesaSeleccionada = null;     // número de mesa elegido
const carrito = new Map();       // platoId -> cantidad
const pedidos = new Map();       // pedidoId -> pedido (mis pedidos)

// ---------- Referencias al HTML ----------
const contMesas = document.getElementById('mesas');
const contCarta = document.getElementById('carta');
const listaResumen = document.getElementById('listaResumen');
const txtMesa = document.getElementById('mesaSeleccionada');
const txtTotal = document.getElementById('totalPedido');
const txtObservacion = document.getElementById('observacion');
const btnEnviar = document.getElementById('btnEnviar');
const listaPedidos = document.getElementById('listaPedidos');
const chkOcultarEntregados = document.getElementById('ocultarEntregados');

let socket = null;
if (sesion) iniciar();

async function iniciar() {
  prepararEncabezado(sesion.usuario);

  // 1) Cargar mesas y carta por HTTP (datos que casi no cambian)
  try {
    const menu = await llamarApi('/menu');
    platos = menu.platos;
    pintarMesas(menu.totalMesas);
    pintarCarta();
  } catch (error) {
    contCarta.innerHTML = `<p class="mensaje-error">${escaparHTML(error.message)}</p>`;
  }

  // 2) Abrir la conexión en tiempo real
  socket = conectarTiempoReal(sesion.token);
  escucharEventos();

  btnEnviar.addEventListener('click', enviarPedido);
  chkOcultarEntregados.addEventListener('change', pintarPedidos);
  listaPedidos.addEventListener('click', manejarClicPedido);
}

// =============================================================
// Eventos que llegan del servidor
// =============================================================
function escucharEventos() {
  // Al conectar (o reconectar) el servidor envía mis pedidos del turno
  socket.on('pedidos:iniciales', (lista) => {
    pedidos.clear();
    lista.forEach((p) => pedidos.set(p.id, p));
    pintarPedidos();
  });

  // Cambió el estado de uno de mis pedidos (la cocina lo aceptó, un plato está listo, etc.)
  socket.on('pedido:actualizado', (pedido) => {
    pedidos.set(pedido.id, pedido);
    pintarPedidos(pedido.id);
  });

  // Notificación dirigida SOLO a mí (el mozo que tomó el pedido)
  socket.on('notificacion', ({ tipo, mensaje }) => {
    mostrarAviso(mensaje, tipo === 'listo' ? 'exito' : 'info', tipo === 'listo' ? 9000 : 5000);
    if (tipo === 'listo') reproducirSonido(1046);
  });

  socket.on('personal:conectado', ({ cocineros }) => {
    document.getElementById('personalConectado').textContent =
      cocineros > 0 ? `👨‍🍳 Cocina conectada (${cocineros})` : '⚠️ Cocina sin conectar';
  });
}

// =============================================================
// Toma del pedido
// =============================================================
function pintarMesas(totalMesas) {
  contMesas.innerHTML = '';
  for (let numero = 1; numero <= totalMesas; numero++) {
    const boton = document.createElement('button');
    boton.className = 'mesa';
    boton.textContent = numero;
    boton.title = `Mesa ${numero}`;
    boton.addEventListener('click', () => seleccionarMesa(numero));
    contMesas.appendChild(boton);
  }
}

function seleccionarMesa(numero) {
  mesaSeleccionada = numero;
  contMesas.querySelectorAll('.mesa').forEach((b) =>
    b.classList.toggle('mesa--activa', Number(b.textContent) === numero)
  );
  actualizarResumen();
}

function pintarCarta() {
  // Agrupar platos por categoría (Entradas, Fondos, Bebidas, Postres)
  const porCategoria = platos.reduce((grupos, plato) => {
    (grupos[plato.categoria] ||= []).push(plato);
    return grupos;
  }, {});

  contCarta.innerHTML = Object.entries(porCategoria)
    .map(([categoria, lista]) => `
      <h3 class="carta__categoria">${escaparHTML(categoria)}</h3>
      <div class="carta__grilla">
        ${lista.map((p) => `
          <div class="plato" data-id="${p.id}">
            <span class="plato__emoji">${p.emoji}</span>
            <div class="plato__info">
              <span class="plato__nombre">${escaparHTML(p.nombre)}</span>
              <span class="plato__precio">${formatearSoles(p.precio)}</span>
            </div>
            <div class="contador">
              <button class="contador__boton" data-accion="restar" aria-label="Quitar">−</button>
              <span class="contador__valor">0</span>
              <button class="contador__boton" data-accion="sumar" aria-label="Agregar">+</button>
            </div>
          </div>`).join('')}
      </div>`)
    .join('');

  // Un solo listener para todos los botones + y − (delegación de eventos)
  contCarta.addEventListener('click', (evento) => {
    const boton = evento.target.closest('.contador__boton');
    if (!boton) return;
    const idPlato = boton.closest('.plato').dataset.id;
    cambiarCantidad(idPlato, boton.dataset.accion === 'sumar' ? 1 : -1);
  });
}

function cambiarCantidad(idPlato, diferencia) {
  const nueva = Math.min(20, Math.max(0, (carrito.get(idPlato) || 0) + diferencia));
  nueva === 0 ? carrito.delete(idPlato) : carrito.set(idPlato, nueva);

  const tarjeta = contCarta.querySelector(`.plato[data-id="${idPlato}"]`);
  tarjeta.querySelector('.contador__valor').textContent = nueva;
  tarjeta.classList.toggle('plato--elegido', nueva > 0);
  actualizarResumen();
}

function actualizarResumen() {
  txtMesa.textContent = mesaSeleccionada ? `Mesa ${mesaSeleccionada}` : '—';

  let total = 0;
  const filas = [...carrito].map(([idPlato, cantidad]) => {
    const plato = platos.find((p) => p.id === idPlato);
    total += plato.precio * cantidad;
    return `<li><span>${cantidad} × ${plato.emoji} ${escaparHTML(plato.nombre)}</span>
                <span>${formatearSoles(plato.precio * cantidad)}</span></li>`;
  });

  listaResumen.innerHTML = filas.length ? filas.join('') : '<li class="vacio">Aún no agrega platos</li>';
  txtTotal.textContent = formatearSoles(total);
  btnEnviar.disabled = !mesaSeleccionada || carrito.size === 0;
}

async function enviarPedido() {
  btnEnviar.disabled = true;
  const datos = {
    mesa: mesaSeleccionada,
    items: [...carrito].map(([platoId, cantidad]) => ({ platoId, cantidad })),
    observacion: txtObservacion.value,
  };

  try {
    // Se envía por WebSocket y se espera la confirmación (ack) del servidor
    const { pedido } = await emitirConRespuesta(socket, 'pedido:crear', datos);
    pedidos.set(pedido.id, pedido);
    pintarPedidos(pedido.id);
    mostrarAviso(`📨 Pedido #${pedido.numero} (Mesa ${pedido.mesa}) enviado a cocina`, 'info');
    limpiarPedido();
  } catch (error) {
    mostrarAviso(error.message, 'error');
    btnEnviar.disabled = false;
  }
}

function limpiarPedido() {
  carrito.clear();
  mesaSeleccionada = null;
  txtObservacion.value = '';
  contMesas.querySelectorAll('.mesa').forEach((b) => b.classList.remove('mesa--activa'));
  contCarta.querySelectorAll('.plato').forEach((t) => {
    t.classList.remove('plato--elegido');
    t.querySelector('.contador__valor').textContent = '0';
  });
  actualizarResumen();
}

// =============================================================
// Mis pedidos (seguimiento de estados)
// =============================================================
function pintarPedidos(idResaltado) {
  const lista = [...pedidos.values()]
    .filter((p) => !(chkOcultarEntregados.checked && p.estado === ESTADOS.ENTREGADO))
    .sort((a, b) => new Date(b.creadoEn) - new Date(a.creadoEn));

  if (lista.length === 0) {
    listaPedidos.innerHTML = '<p class="vacio">No tiene pedidos pendientes.</p>';
    return;
  }

  listaPedidos.innerHTML = lista.map((p) => `
    <article class="pedido ${p.estado === ESTADOS.LISTO ? 'pedido--listo' : ''} ${p.id === idResaltado ? 'pedido--resaltado' : ''}">
      <header class="pedido__cabecera">
        <span class="pedido__mesa">Mesa ${p.mesa}</span>
        <span class="pedido__numero">#${p.numero} · ${formatearHora(p.creadoEn)}</span>
        <span class="estado ${claseEstado(p.estado)}">${p.estado}</span>
      </header>
      <ul class="pedido__items">
        ${p.items.map((i) => `
          <li>
            <span>${i.cantidad} × ${i.emoji} ${escaparHTML(i.nombre)}</span>
            <span class="estado estado--mini ${claseEstado(i.estado)}">${i.estado}</span>
          </li>`).join('')}
      </ul>
      ${p.observacion ? `<p class="pedido__obs">📝 ${escaparHTML(p.observacion)}</p>` : ''}
      <footer class="pedido__pie">
        <span>${formatearSoles(p.total)}</span>
        ${p.estado === ESTADOS.LISTO
          ? `<button class="boton boton--exito" data-entregar="${p.id}">Marcar entregado ✔</button>`
          : ''}
      </footer>
    </article>`).join('');
}

async function manejarClicPedido(evento) {
  const boton = evento.target.closest('[data-entregar]');
  if (!boton) return;
  boton.disabled = true;
  try {
    await emitirConRespuesta(socket, 'pedido:entregar', { pedidoId: boton.dataset.entregar });
  } catch (error) {
    mostrarAviso(error.message, 'error');
    boton.disabled = false;
  }
}
