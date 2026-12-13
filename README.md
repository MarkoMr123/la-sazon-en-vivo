# 🍲 La Sazón en Vivo — Gestión de Pedidos en Tiempo Real

Evaluación Integral · Programación Web II · ISIL 2026-20

Aplicación web para un restaurante donde los **mozos** envían pedidos a la **cocina** y la cocina avisa cuando cada plato está listo, todo **en tiempo real con Socket.IO** (WebSockets), con usuarios y pedidos guardados en **MongoDB**.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Backend | Node.js 18+, Express 5, Socket.IO 4 |
| Base de datos | MongoDB (local o MongoDB Atlas) con el driver oficial `mongodb` |
| Seguridad | Contraseñas con `bcryptjs`, sesiones con JWT (`jsonwebtoken`) |
| Frontend | HTML5, CSS3 y JavaScript (sin frameworks) + cliente de Socket.IO |

## Estructura de carpetas

```
integral-.../
├── README.md
├── render.yaml                 ← configuración para desplegar en Render
├── backend/
│   ├── package.json
│   ├── .env.example            ← plantilla de variables de entorno
│   └── src/
│       ├── server.js           ← punto de entrada (Express + Socket.IO)
│       ├── config/             ← conexión a MongoDB y constantes
│       ├── controllers/        ← login/registro y carta
│       ├── routes/             ← rutas REST (/api/...)
│       ├── middlewares/        ← autenticación JWT (HTTP y sockets)
│       ├── services/           ← lógica de negocio de pedidos
│       ├── sockets/            ← eventos en tiempo real
│       ├── data/               ← usuarios de prueba y carta inicial
│       └── scripts/seed.js     ← reinicia la base de datos
└── frontend/
    ├── index.html              ← login y registro
    ├── mozo.html               ← interfaz del mozo
    ├── cocina.html             ← dashboard de la cocina
    ├── css/styles.css
    └── js/ (comun.js, login.js, mozo.js, cocina.js)
```

El backend sirve también los archivos del frontend, por eso **se ejecuta un solo servidor** y no hay problemas de CORS.

## Cómo ejecutar en local

**Requisitos:** Node.js 18 o superior y MongoDB (instalado localmente o una cuenta gratuita de MongoDB Atlas).

```bash
# 1. Entrar a la carpeta del backend
cd backend

# 2. Instalar dependencias
npm install

# 3. Crear el archivo .env a partir de la plantilla
#    (Windows: copy .env.example .env   |   Mac/Linux: cp .env.example .env)
#    y editar MONGODB_URI y JWT_SECRET

# 4. Iniciar el servidor
npm start
```

Abrir **http://localhost:3000**

La primera vez que arranca, el servidor crea automáticamente los usuarios de prueba y la carta:

| Usuario | Contraseña | Rol |
|---|---|---|
| `mozo1` | `123456` | Mozo (Carlos) |
| `mozo2` | `123456` | Mozo (Lucía) |
| `cocinero1` | `123456` | Cocinero |

También se pueden crear usuarios nuevos desde la pestaña **Registrarse**, eligiendo el rol.

Para dejar la base de datos limpia antes de una demostración: `npm run seed`

### Probar el tiempo real

1. Abra una ventana normal e ingrese como `cocinero1`.
2. Abra una ventana de incógnito (u otro navegador) e ingrese como `mozo1`.
3. Como mozo: elija una mesa, agregue platos y pulse **Enviar a cocina** → el pedido aparece al instante en la cocina.
4. Como cocinero: **Aceptar / Preparar** → el mozo ve el estado "En Preparación".
5. Marque un plato como **Listo** → el mozo recibe una notificación con sonido.
6. Cuando todo está listo, el mozo pulsa **Marcar entregado** y el pedido sale del tablero de cocina.

> Se usa `sessionStorage`, por eso cada pestaña puede tener una sesión distinta.

## Despliegue en la nube (Render + MongoDB Atlas)

1. **MongoDB Atlas:** crear un cluster gratuito (M0) → *Database Access*: crear un usuario y contraseña → *Network Access*: permitir `0.0.0.0/0` → *Connect → Drivers*: copiar la cadena `mongodb+srv://...`.
2. Subir esta carpeta a un repositorio de **GitHub** (el `.gitignore` ya excluye `node_modules` y `.env`).
3. En **render.com** → *New → Web Service* → conectar el repositorio y configurar:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Environment Variables:** `MONGODB_URI` (la de Atlas), `JWT_SECRET` (una clave larga), `DB_NAME=restaurante_rt`, `TOTAL_MESAS=12`
   - (Alternativa: *New → Blueprint* y Render lee el archivo `render.yaml`).
4. Al terminar, Render entrega una URL `https://<nombre>.onrender.com`. Socket.IO funciona en Render sin configuración extra.

> En el plan gratuito, Render "duerme" el servicio tras 15 minutos sin uso; la primera visita puede tardar ~50 segundos en despertar.

## Eventos de Socket.IO

| Evento | Dirección | Quién | Descripción |
|---|---|---|---|
| `pedidos:iniciales` | servidor → cliente | ambos | Lista de pedidos al conectarse |
| `pedido:crear` | cliente → servidor | mozo | Envía un pedido nuevo (con *ack*) |
| `pedido:nuevo` | servidor → sala `cocina` | cocina | Llega un pedido nuevo |
| `pedido:aceptar` | cliente → servidor | cocinero | Pasa el pedido a "En Preparación" |
| `plato:listo` | cliente → servidor | cocinero | Marca un plato como listo |
| `pedido:listo` | cliente → servidor | cocinero | Marca todo el pedido como listo |
| `pedido:actualizado` | servidor → cocina + mozo dueño | ambos | Cambió el estado de un pedido |
| `notificacion` | servidor → sala `mozo:<id>` | mozo | Aviso solo al mozo que tomó el pedido |
| `pedido:entregar` | cliente → servidor | mozo | El mozo entregó el pedido en la mesa |
| `personal:conectado` | servidor → todos | ambos | Cuántos mozos y cocineros están en línea |
