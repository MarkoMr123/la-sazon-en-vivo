// =============================================================
// Página de inicio de sesión y registro
// =============================================================

// Si ya hay sesión, ir directo a la pantalla de su rol
const sesionActual = obtenerSesion();
if (sesionActual) window.location.href = paginaPorRol(sesionActual.usuario.rol);

const formIngresar = document.getElementById('formIngresar');
const formRegistrar = document.getElementById('formRegistrar');
const mensajeError = document.getElementById('mensajeError');

// ---------- Cambiar entre pestañas "Ingresar" y "Registrarse" ----------
document.querySelectorAll('.pestana').forEach((boton) => {
  boton.addEventListener('click', () => {
    document.querySelectorAll('.pestana').forEach((b) => b.classList.remove('pestana--activa'));
    boton.classList.add('pestana--activa');
    const esIngresar = boton.dataset.pestana === 'ingresar';
    formIngresar.classList.toggle('oculto', !esIngresar);
    formRegistrar.classList.toggle('oculto', esIngresar);
    mensajeError.textContent = '';
  });
});

/** Envía un formulario a la API y, si todo sale bien, redirige según el rol. */
async function enviarFormulario(formulario, ruta) {
  const boton = formulario.querySelector('button[type="submit"]');
  const datos = Object.fromEntries(new FormData(formulario));
  mensajeError.textContent = '';
  boton.disabled = true;

  try {
    const { token, usuario } = await llamarApi(ruta, { metodo: 'POST', cuerpo: datos });
    guardarSesion(token, usuario);
    window.location.href = paginaPorRol(usuario.rol);
  } catch (error) {
    mensajeError.textContent = error.message;
  } finally {
    boton.disabled = false;
  }
}

formIngresar.addEventListener('submit', (e) => {
  e.preventDefault();
  enviarFormulario(formIngresar, '/auth/login');
});

formRegistrar.addEventListener('submit', (e) => {
  e.preventDefault();
  enviarFormulario(formRegistrar, '/auth/registro');
});
