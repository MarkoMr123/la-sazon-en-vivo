// =============================================================
// Funciones compartidas por las tres páginas (login, mozo, cocina)
// =============================================================

const CLAVE_SESION = 'restaurante_sesion';

// Mismos estados que usa el backend (src/config/constantes.js)
const ESTADOS = Object.freeze({
  PENDIENTE: 'Pendiente',
  EN_PREPARACION: 'En Preparación',
  LISTO: 'Listo para Servir',
  ENTREGADO: 'Entregado',
});

// ---------------- Sesión ----------------

function guardarSesion(token, usuario) {
  sessionStorage.setItem(CLAVE_SESION, JSON.stringify({ token, usuario }));
}

function obtenerSesion() {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE_SESION));
  } catch {
    return null;
  }
}

function cerrarSesion() {
  sessionStorage.removeItem(CLAVE_SESION);
  window.location.href = 'index.html';
}

/** Protege una página: si no hay sesión o el rol no coincide, vuelve al login. */
function exigirRol(rolEsperado) {
  const sesion = obtenerSesion();
  if (!sesion || sesion.usuario.rol !== rolEsperado) {
    window.location.href = 'index.html';
    return null;
  }
  return sesion;
}

/** Página a la que debe ir cada rol después de iniciar sesión. */
function paginaPorRol(rol) {
  return rol === 'cocinero' ? 'cocina.html' : 'mozo.html';
}

// ---------------- API REST ----------------

/** fetch con JSON y token incluido. Lanza un Error con el mensaje del servidor. */
async function llamarApi(ruta, { metodo = 'GET', cuerpo } = {}) {
  const sesion = obtenerSesion();
  const respuesta = await fetch(`/api${ruta}`, {
    method: metodo,
    headers: {
      'Content-Type': 'application/json',
      ...(sesion ? { Authorization: `Bearer ${sesion.token}` } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });

  const datos = await respuesta.json().catch(() => ({}));
  if (respuesta.status === 401 && sesion) cerrarSesion(); // token vencido
  if (!respuesta.ok) throw new Error(datos.mensaje || 'Ocurrió un error inesperado');
  return datos;
}

// ---------------- Socket.IO ----------------

/**
 * Abre la conexión en tiempo real enviando el token en el handshake
 * y mantiene actualizado el indicador "En línea / Desconectado".
 */
function conectarTiempoReal(token) {
  const socket = io({ auth: { token } }); // io() viene de /socket.io/socket.io.js
  const indicador = document.getElementById('estadoConexion');

  const pintar = (conectado, texto) => {
    if (!indicador) return;
    indicador.classList.toggle('conexion--ok', conectado);
    indicador.textContent = texto;
  };

  socket.on('connect', () => pintar(true, 'En línea'));
  socket.on('disconnect', () => pintar(false, 'Reconectando…'));
  socket.on('connect_error', (error) => {
    if (error.message === 'NO_AUTORIZADO') cerrarSesion();
    pintar(false, 'Sin conexión');
  });

  return socket;
}

/** Emite un evento y espera la respuesta (acknowledgement) del servidor como Promesa. */
function emitirConRespuesta(socket, evento, datos) {
  return new Promise((resolve, reject) => {
    socket.timeout(8000).emit(evento, datos, (errorTiempo, respuesta) => {
      if (errorTiempo) return reject(new Error('El servidor no respondió, intente de nuevo'));
      if (!respuesta.ok) return reject(new Error(respuesta.mensaje));
      resolve(respuesta);
    });
  });
}

// ---------------- Interfaz ----------------

/** Evita inyección de HTML al pintar textos que vienen de usuarios. */
function escaparHTML(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function formatearHora(fechaISO) {
  return new Date(fechaISO).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
}

function formatearSoles(monto) {
  return `S/ ${Number(monto).toFixed(2)}`;
}

function minutosDesde(fechaISO) {
  return Math.max(0, Math.floor((Date.now() - new Date(fechaISO)) / 60000));
}

/** Clase CSS según el estado (para los colores de las etiquetas). */
function claseEstado(estado) {
  return {
    [ESTADOS.PENDIENTE]: 'estado--pendiente',
    [ESTADOS.EN_PREPARACION]: 'estado--preparacion',
    [ESTADOS.LISTO]: 'estado--listo',
    [ESTADOS.ENTREGADO]: 'estado--entregado',
  }[estado] || '';
}

/** Muestra un aviso flotante (toast) en la esquina de la pantalla. */
function mostrarAviso(mensaje, tipo = 'info', duracionMs = 5000) {
  let contenedor = document.getElementById('avisos');
  if (!contenedor) {
    contenedor = document.createElement('div');
    contenedor.id = 'avisos';
    contenedor.className = 'avisos';
    contenedor.setAttribute('aria-live', 'polite');
    document.body.appendChild(contenedor);
  }
  const aviso = document.createElement('div');
  aviso.className = `aviso aviso--${tipo}`;
  aviso.textContent = mensaje;
  aviso.addEventListener('click', () => aviso.remove());
  contenedor.prepend(aviso);
  setTimeout(() => aviso.classList.add('aviso--saliendo'), duracionMs);
  setTimeout(() => aviso.remove(), duracionMs + 400);
}

/** Pequeño sonido "ding" con Web Audio (sin archivos de audio externos). */
function reproducirSonido(frecuencia = 880) {
  try {
    const contexto = new (window.AudioContext || window.webkitAudioContext)();
    const oscilador = contexto.createOscillator();
    const volumen = contexto.createGain();
    oscilador.frequency.value = frecuencia;
    volumen.gain.setValueAtTime(0.15, contexto.currentTime);
    volumen.gain.exponentialRampToValueAtTime(0.001, contexto.currentTime + 0.5);
    oscilador.connect(volumen).connect(contexto.destination);
    oscilador.start();
    oscilador.stop(contexto.currentTime + 0.5);
  } catch {
    /* el navegador puede bloquear el audio hasta que el usuario interactúe */
  }
}

/** Rellena el encabezado común (nombre de usuario y botón salir). */
function prepararEncabezado(usuario) {
  document.getElementById('nombreUsuario').textContent = usuario.nombre;
  document.getElementById('btnSalir').addEventListener('click', cerrarSesion);
}
