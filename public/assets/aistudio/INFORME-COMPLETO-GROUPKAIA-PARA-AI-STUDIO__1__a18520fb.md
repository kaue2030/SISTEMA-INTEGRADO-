# INFORME MAESTRO DE GROUPKAIA
## Especificación funcional, arquitectura y plan de implementación para AI Studio

**Producto:** GroupKaia / Estudio Web Madrid  
**Versión de referencia del código:** 2.5  
**Objetivo del documento:** permitir que un equipo o asistente de desarrollo estudie, reproduzca, complete y verifique el sistema de principio a fin sin confundir el funcionamiento actual con las mejoras pendientes.

---

## 0. Instrucciones para AI Studio

1. Lee este informe completo y después examina el código fuente real. El código es la referencia para los detalles exactos; este informe explica intención, contratos y riesgos.
2. Trabaja sobre una copia. Nunca sobrescribas datos reales, credenciales ni archivos de clientes durante una prueba o migración.
3. Mantén la identidad visual KAIA y los flujos definidos por el usuario. No sustituyas funciones reales por botones de demostración, datos inventados o estados simulados.
4. Construye y prueba de extremo a extremo: frontend, backend, almacenamiento, gestión de errores, importación, archivos, adaptabilidad, seguridad y distribución.
5. Distingue en tus entregas lo implementado, lo probado y lo que aún depende de infraestructura o de decisiones del usuario.
6. Entrega código ejecutable, instrucciones de instalación, migración y respaldo, además de una lista de pruebas con sus resultados. No declares el sistema finalizado solo porque las páginas carguen.

### Archivos de referencia

- `GroupKaia-codigo-fuente.zip`: fuente compartido, páginas HTML, CSS, JavaScript, servidor Python, lanzadores y API PHP de hosting.
- `GroupKaia-para-Windows.zip`: distribución Windows con EXE, Python embebido y sistema.
- `GroupKaia-para-Mac.zip`: distribución macOS.
- `GroupKaia-sistema-wordpress.zip`: paquete para hosting con PHP.
- Este informe: alcance, auditoría, prioridades y criterios de aceptación.

**Importante:** el ZIP de fuente y los paquetes pueden contener datos de negocio y material privado. Compártelos únicamente en un entorno autorizado. Revisa y elimina claves, sesiones, credenciales y datos que no deban salir antes de subirlos a un servicio externo. El ZIP de código fuente no sustituye automáticamente la copia de seguridad de los documentos reales.

---

## 1. Visión del producto

GroupKaia es una herramienta interna para un estudio de diseño web. Conecta tres áreas:

- **A. Captación:** explorar negocios potenciales en Madrid, buscarlos en mapa y lista, revisar sus fichas y realizar seguimiento.
- **B. Venta y proyectos:** crear un presupuesto, convertirlo en proyecto y disponer de una carpeta documental por cliente.
- **C. Finanzas:** controlar cobros, costes de dominio y hosting, renovaciones y accesos de cada proyecto.

### 1.1 Flujo de negocio esperado

1. Consultar los negocios de la lista o del mapa.
2. Abrir una ficha y comprobar nombre, localización, teléfono, Instagram, web, observaciones y reseñas disponibles.
3. Contactar usando enlaces directos, verificar las hipótesis y actualizar el estado.
4. Abrir el presupuesto y rellenar datos del estudio y del cliente, servicios, precios, impuestos y condiciones.
5. Pulsar **Guardar**: registrar el presupuesto, crear o actualizar el proyecto, crear sus secciones y el registro financiero.
6. Archivar el documento de presupuesto en la sección correspondiente y permitir su consulta o impresión a PDF.
7. Subir y consultar archivos de marca, web, facturas y guías.
8. Controlar cobros y datos de dominio/hosting; desde finanzas entrar directamente en la carpeta del cliente.
9. Acceder desde ordenador y teléfono, con experiencia móvil adaptada.

### 1.2 Información de la base de prospección

El conjunto incluido contiene **583 registros** en el archivo de referencia. Son preselecciones, no hechos comerciales confirmados. Las advertencias deben mantenerse visibles:

- La ausencia de web se basa en lo observado en Maps y **no acredita que el negocio no tenga web** fuera de esa fuente.
- No se debe presentar a los negocios como contactados si no hay registro real.
- Las necesidades son hipótesis que deben validarse.
- La prioridad indica un orden de comprobación, no una evaluación definitiva.
- Las reseñas se muestran únicamente cuando existen; no inventar cifras.

---

## 2. Identidad visual y experiencia

### 2.1 Sistema visual

- Diseño minimalista, oscuro y profesional, propio de KAIA; no copiar el contenido temático de imágenes de referencia ajenas.
- Paleta: fondo `#08080A`, superficie `#18181B`, panel `#111114`, borde `#232329`, gris `#8C8C96`, plata `#E6E6EC`, blanco `#FAFAFC`.
- Estados semánticos cuando proceda: verde `#43c983`, rojo `#f26d6d`, azul de selección/GPS `#4c9ffe`.
- Tipografía Geist con alternativas de sistema. Se pidió un tamaño visual de texto pequeño; revisar CSS real y legibilidad antes de modificarlo.
- No usar emojis en la interfaz. Iconos lineales; símbolos funcionales como ✓, ✕, → y ↗ cuando sean apropiados.
- Logo propio incluido en `img/logo-kaia.png`, también usado en el icono Windows. No cambiarlo por una marca ficticia.

### 2.2 Navegación y adaptabilidad

- Escritorio: barra lateral común, plegable y persistente.
- Móvil: estructura dedicada, no una mera superposición de CSS sobre el escritorio; tarjetas/mosaico y barra inferior fija.
- La activación es automática por ancho de pantalla. Los cambios móviles no deben alterar la vista de escritorio.
- No permitir desbordamientos horizontales en tarjetas, tablas, visor, formulario o botones. Asegurar áreas táctiles y contraste suficientes.
- Mantener el contenido accesible mediante teclado, etiquetas, nombres accesibles y estados de carga/error.

---

## 3. Arquitectura actual: mapa de archivos

El paquete de referencia es principalmente HTML/CSS/JavaScript sin framework. La aplicación local usa Python y la distribución para hosting usa PHP. Las implementaciones no deben suponerse idénticas sin probarlas.

```text
sistema/
  index.html              Inicio / resumen
  mapa.html               Mapa, filtros, fichas y contacto
  clientes.html           Clientes activos y carpetas
  presupuesto.html        Formulario, cálculo y documento de presupuesto
  finanzas.html           Cobros, gastos y detalle por cliente
  gestion.html            Gestión, importación y respaldo local
  guia.html               Consulta/descarga del PDF de referencia
  soporte.html            Soporte
  ajustes.html            Perfil, preferencias, vinculación y versión
  admin.html              Panel de administración y datos de prueba
  visor.html              Visor de documentos/archivos
  login.html              Código heredado: no es el flujo activo
  estilos.css             Estilos generales escritorio
  movil.css               Estilos y adaptaciones móviles
  app.js                  Navegación y componentes compartidos
  servidor.py             Servidor HTTP y API local Python
  datos/clientes.json     Negocios potenciales
  datos/activos.json      Proyectos / carpetas
  datos/finanzas.json     Registros financieros
  datos/presupuestos/     Fichas JSON de presupuestos (se crea al usar)
  datos/archivos/         Archivos por cliente y sección (se crea al usar)
  img/                    Logo y recursos visuales
  docs/                   PDF de prospección del usuario
  lib/                    Dependencias incluidas según distribución
windows/                  Lanzador C, recurso/icono, Python y scripts
mac/                      Lanzador de la app y script de parada
wordpress-extra/          api.php y guía adicional
```

El servidor Python sirve archivos y API mediante `ThreadingHTTPServer`. El paquete de hosting usa `api.php`, con reglas de Apache `.htaccess` para redirigir `/api/...`; no es un plugin de WordPress. El despliegue requiere verificar que su servidor y sus reglas sean compatibles.

### 3.1 Fuente de verdad y persistencia: situación real

**Servidor / archivos JSON:** clientes potenciales importados, proyectos, finanzas iniciales, fichas y archivos subidos.  
**Almacenamiento local del navegador:** entre otros, estados de prospección `gk_estados`, cambios de cobro `gk_pagos`, perfil `gk_perfil`, nombre `gk_estudio`, barra lateral `gk_sb_mini`, borrador `fichaPresupuestoDraft_v2` y contador `quoteCounter`.

**Consecuencia crítica:** los cambios guardados solo en `localStorage` no se sincronizan automáticamente entre móvil, ordenador, navegadores, puertos ni instalaciones. Un respaldo solo de `datos/` no contiene esos cambios. Para una implementación completa multidispositivo, migrar esos datos al backend con una estrategia de importación de los valores locales existentes y gestión de conflictos. No anunciar sincronización completa hasta probarla.

---

## 4. Módulos y requisitos punto por punto

### 4.1 Inicio

- Mostrar un resumen de las tres áreas, con datos reales y estados vacíos claros.
- Navegar a mapa, presupuestos, clientes, finanzas y demás secciones.
- Leer los datos actuales y, en la versión heredada, combinar con overrides de `localStorage`.
- No incluir proyectos, cobros o indicadores ficticios como datos reales.
- El código incluye fechas fijas de ejemplo: sustituirlas por la fecha real con zona horaria adecuada y probar límites de mes/año.

### 4.2 Mapa y prospección

- Mapa centrado en Madrid con las coordenadas reales del conjunto de clientes y sin puntos de interés ajenos en la vista solicitada.
- Buscar y filtrar por los campos existentes; lista y mapa deben representar los mismos registros.
- Ficha: nombre, dirección/localización, teléfono, Instagram, situación de web, observación, reseñas si existen y estado.
- Dirección y teléfono deben ser accionables; los enlaces externos deben ir directamente a su destino. Mostrar un mensaje claro cuando el dato falte.
- Desde la ficha, acceso al flujo de presupuesto con la información disponible.
- GPS solo con permiso del usuario; explicar las restricciones de contexto seguro HTTPS, navegador y permisos. Ofrecer posición manual si falla. Una IP proporciona solo ubicación aproximada, no GPS preciso.
- Móvil: mapa a pantalla completa y fluido; marcadores desde el nivel de zoom adecuado (referencia: zoom ≥ 12); ficha al tocar y lista/desplegable accesible.
- La implementación existente usa mosaicos Google y servicios externos de geolocalización aproximada. Su disponibilidad, términos de uso, privacidad, cuotas y configuración deben revisarse. Preferir una solución cartográfica autorizada y documentada; no prometer que un estilo elimine todos los POI en cualquier circunstancia.

### 4.3 Gestión e importador

- Aceptar JSON con una lista raíz o las claves `clientes`, `registros` o `negocios`; soportar formato KAIA de origen y formato normalizado de la app.
- El formato KAIA usa, entre otros, `nombre_local`, `localizacion`, `resenas_google`, `observaciones`, `web`, `instagram`, `fuentes` y `prioridad.codigo`.
- Detectar coincidencias por URL de Maps, teléfono normalizado o nombre + zona normalizados. Mantener el ID de un registro existente y actualizar solo los campos permitidos que contienen datos.
- Mostrar cuántos registros se leyeron, crearon, actualizaron y cuántos no cambiaron.
- Los IDs actuales se generan como `K0001`, etc. Evitar colisiones durante importaciones concurrentes.
- **Limitación de la heurística:** mismo teléfono o mismo nombre y zona pueden ser negocios diferentes; presentar coincidencias dudosas para revisión y no afirmar que jamás existirán duplicados en todos los casos.
- La implementación actual escribe al importar. Si se quiere análisis antes de guardar, añadir vista previa sin mutación y confirmación explícita.
- Permitir exportar/importar la copia de datos apropiada e incluir estados y pagos locales mientras sigan existiendo.

### 4.4 Presupuestos

- Mantener íntegra la funcionalidad del formulario. Permitir rellenar datos del estudio con el perfil guardado y cargar datos del cliente cuando proceda.
- Incluir líneas de servicios, cantidades, precios, impuestos, totales y condiciones según el formulario real. Los cálculos financieros deben usar reglas de redondeo explícitas.
- Una única acción principal **Guardar** crea/actualiza proyecto y finanzas; puede existir una acción separada **Descargar PDF**.
- Documento visual con distribución tipo factura adaptada a KAIA: cabecera, datos, tabla de conceptos, columna de totales a la derecha de pagos/términos en escritorio e impresión, total destacado y firma.
- Mostrar fechas como `DD/MM/AAAA` y almacenar en formato estándar. Probar impresión/PDF con formatos y saltos de página reales.
- La implementación actual guarda ficha JSON y archiva un HTML autónomo con logo incrustado en la carpeta Presupuesto. La salida PDF se obtiene mediante el flujo de impresión/descarga; no confundir el HTML archivado con un PDF físico guardado en servidor.
- Garantizar que un fallo en el archivado no aparezca como éxito completo: actualmente el frontend puede absorber errores del archivo. Añadir transacción o estado parcial visible y recuperación/reintento.
- Sustituir numeración local por numeración única persistida en servidor, para evitar colisiones entre dispositivos.

### 4.5 Clientes y carpetas

- Lista de proyectos reales con estado vacío cuando no haya ninguno.
- Cada proyecto contiene secciones: **Presupuesto; Logo y estudio de marca; Web; Factura; Observaciones; Guía de edición**.
- Subir archivos reales con nombre, tamaño, fecha y ruta o identificador seguro; la referencia limita el contenido a 25 MB por archivo.
- Subir dos veces el mismo nombre en la misma sección reemplaza la entrada existente en la referencia; indicar al usuario cuándo se va a sobrescribir. Evitar sustituir documentos en silencio.
- Visor integrado para tipos admitidos, descarga segura y tratamiento claro de tipos no compatibles. Probar PDF, imágenes y HTML sin ejecutar contenido no fiable con privilegios de la aplicación.
- Navegación directa a la carpeta mediante `clientes.html?cliente=<id>`.
- Eliminar, renombrar y versionar archivos solo si se implementan y prueban; no fingir que existen esas funciones.

### 4.6 Finanzas

- Crear un registro financiero por proyecto, enlazado por `cliente_id`.
- Reparto de referencia sobre el total: 40 % firma, 40 % diseño aprobado y 20 % publicación, inicialmente pendientes. Ejemplo: 1.000 € → 400 + 400 + 200 €.
- Los importes se actualizan al modificar el presupuesto solo si todos los pagos figuran pendientes en el registro del servidor. En el código actual, marcar pagado se guarda en `gk_pagos` del navegador; por tanto, puede no afectar a esta comprobación en servidor. Corregir antes de usarlo como contabilidad fiable.
- Registrar de forma persistente dominio, proveedor, coste, compra/renovación; hosting, proveedor, plan, coste y renovación; estado y fecha de cada cobro.
- Mostrar resúmenes reales, pendientes, costes y renovaciones, y acceso directo a carpeta por cliente.
- En la referencia existen estructuras y vistas para dominio, hosting y accesos, pero no debe suponerse que toda la edición esté implementada o que las contraseñas estén cifradas. Completar formularios, API, validación y persistencia; verificarlo con pruebas.
- **Accesos sensibles:** preferir un gestor de contraseñas con enlaces o implementar almacenamiento cifrado real con control de acceso y gestión segura de claves. Nunca presentar campos en JSON o `localStorage` como cifrados si no lo están.

### 4.7 Guía, informes y visor

- La guía debe abrir el PDF real aportado por el usuario, no una guía inventada. El archivo de referencia es `docs/KAIA_Prospeccion_Comunidad_Madrid_2026-11-25.pdf`.
- Permitir lectura y descarga cuando corresponda. Si se requiere sustituir o añadir PDFs desde la interfaz, implementar y probar la carga y selección; la presencia de un PDF incluido no demuestra que la carga de guías esté terminada.
- El visor obtiene el recurso y presenta el contenido compatible; revisar su aislamiento y dependencias de red, especialmente PDF.js y marcos embebidos.

### 4.8 Ajustes y administración

- Configurar perfil del estudio, preferencias de interfaz y acceso a información de versión.
- Vinculación móvil: mostrar URL accesible en la misma red y QR; probar desde un teléfono real, firewall y configuración de red. La IP mostrada por una máquina de vista previa puede no ser accesible desde el móvil.
- Panel de datos de prueba: acción `cargar` agrega registros identificados `_test`; `quitar` elimina exclusivamente esos registros. Nunca borrar registros reales por nombre o por ID supuesto.
- Resumen administrativo: contar clientes, proyectos, finanzas y archivos reales. Mostrar errores en vez de convertir silenciosamente datos corruptos en contadores cero.

---

## 5. Modelo de datos y contratos de referencia

Los ejemplos siguientes ilustran estructuras; los datos reales están en los archivos. La migración debe conservar IDs y enlaces.

### 5.1 Cliente potencial

```json
{
  "id": "K0001", "nombre": "Negocio de ejemplo",
  "direccion": "Dirección de ejemplo, Madrid", "zona": "Madrid",
  "area": "Madrid capital", "sector": "Peluquerías y barberías",
  "sector_corto": "Peluquería", "lat": 40.45, "lng": -3.70,
  "telefono": null, "instagram": null, "web": false,
  "web_detalle": "Sin confirmar fuera de Maps",
  "observacion": "Necesidad a validar", "pregunta": "Pregunta de diagnóstico",
  "resenas": {"puntuacion": 4.9, "total": null},
  "prioridad": "A", "maps": null, "estado": "sin_contactar", "nuevo": true
}
```

### 5.2 Proyecto / carpeta

```json
{
  "id": "cli-001", "nombre": "Cliente de ejemplo", "zona": "Madrid",
  "sector": "Servicios", "descripcion": "Proyecto web",
  "presupuesto": {"num": "P-2026-001", "fecha": "2026-11-25", "total": 1000, "objetivo": "Web"},
  "carpeta": {
    "Presupuesto": {"icono": "", "desc": "Ficha de presupuesto", "archivos": []},
    "Logo y estudio de marca": {"icono": "", "desc": "Material de marca", "archivos": []},
    "Web": {"icono": "", "desc": "Proyecto web", "archivos": []},
    "Factura": {"icono": "", "desc": "Facturas", "archivos": []},
    "Observaciones": {"icono": "", "desc": "Notas", "archivos": []},
    "Guía de edición": {"icono": "", "desc": "Guía", "archivos": []}
  }
}
```

En la versión actual los metadatos de un archivo se guardan como una lista `[nombre, tamaño, fecha, ruta]`; algunas entradas antiguas de ficha pueden tener tres elementos. Una migración debe admitir ambas variantes.

### 5.3 Registro financiero

```json
{
  "cliente_id": "cli-001", "nombre": "Cliente de ejemplo",
  "dominio_nombre": "pendiente de registrar",
  "dominio": {"proveedor": "—", "coste_anual": 0, "compra": "2026-11-25", "renovacion": "2027-11-25"},
  "hosting": {"proveedor": "—", "plan": "pendiente", "coste_anual": 0, "renovacion": "2027-11-25"},
  "pagos": [
    {"concepto": "40% firma", "importe": 400, "fecha": null, "estado": "pendiente"},
    {"concepto": "40% diseño aprobado", "importe": 400, "fecha": null, "estado": "pendiente"},
    {"concepto": "20% publicación", "importe": 200, "fecha": null, "estado": "pendiente"}
  ],
  "accesos": {}
}
```

### 5.4 Relaciones y reglas importantes

- Potencial → proyecto: la referencia localiza el potencial por nombre normalizado; nombres repetidos pueden asociar al negocio incorrecto. Sustituir por ID explícito.
- Proyecto → finanzas: relación por `cliente_id`.
- Proyecto → archivos: sección y metadatos dentro de la carpeta; contenido en almacenamiento.
- La versión actual actualiza proyectos por nombre normalizado, lo que puede fusionar clientes distintos. Introducir IDs persistentes y confirmación de coincidencias.
- La ficha de presupuesto se guarda por número en `datos/presupuestos/`; evitar que dos clientes con el mismo número sobrescriban documentos.
- El guardado actual escribe varios archivos JSON separados sin una transacción global. Usar base de datos y transacciones o mecanismos de escritura atómica y bloqueo para evitar pérdidas con `ThreadingHTTPServer` y concurrencia.

---

## 6. API de referencia

Contratos de Python actual; contrastar la implementación PHP antes de asumir equivalencia. Todos los POST reciben JSON. Errores del servidor Python suelen devolver `400` con `{"error":"..."}`.

| Método y ruta | Propósito | Entrada principal / salida |
|---|---|---|
| GET `/api/yo` | Identidad actual | En versión sin login devuelve `usuario=root`, `rol=root`; no demuestra autenticación. |
| GET `/api/red` | URLs detectadas | Devuelve `urls` y `puerto`; confirmar compatibilidad real en PHP/hosting. |
| POST `/api/importar` | Importar potenciales | Lista o `{clientes:[...]}` / `{registros:[...]}` / `{negocios:[...]}` → recuentos y listas resumidas. |
| POST `/api/proyecto` | Crear/actualizar proyecto | `{cliente, sector, objetivo, numpres, fecha, total, ficha}` → `{id,nombre,actualizado,potencial_id}`. |
| POST `/api/archivo` | Subir o reemplazar archivo | `{cliente_id,seccion,nombre,contenido}` con contenido base64/Data URL → metadatos. Máximo decodificado: 25 MB. |
| POST `/api/testdata` | Datos de prueba | `{accion:"cargar"}` o `{accion:"quitar"}`. |
| POST `/api/resumen-datos` | Contadores | `{}` → conteos y `prueba_activa`. |
| POST `/api/usuarios` | Administración heredada | No equivale a protección activa: revisar antes de reutilizar. |
| POST `/api/login`, `/api/logout`, `/api/cerrar-sesiones` | Funciones heredadas | El flujo normal no exige login; no asumir que los datos están protegidos. |

Lectura de datos y documentos en la referencia: GET a archivos como `datos/clientes.json`, `datos/activos.json`, `datos/finanzas.json` y rutas de archivos. En una implantación segura deben servirse mediante controles de autorización en vez de exponer la carpeta de datos directamente.

---

## 7. Aplicaciones y despliegue

### 7.1 Windows

- Distribución actual: `GroupKaia.exe` x64, `python/` embebido, `lanzador.py`, `sistema/`, script de parada, diagnóstico y guía.
- El lanzador copia/actualiza el sistema en `%USERPROFILE%\GroupKaia`; conserva `datos/` si ya existe.
- Puertos candidatos: 8777, 8787 y 8899. Intenta localizar Chrome, Edge o Brave por registro y rutas conocidas y abrir en modo `--app`.
- Registro: `%USERPROFILE%\GroupKaia\lanzador.log`; diagnóstico mediante el `.bat` incluido.
- **Limitación real:** si no encuentra un motor, el código actual avisa y abre un navegador normal. Esto contradice el requisito del usuario de ventana de app siempre. Cambiarlo: no abrir navegador normal; mostrar un error útil o incorporar un contenedor de aplicación propio, por ejemplo WebView2, validando instalación y licencia. Una ventana `--app` es un navegador en modo aplicación, no una app nativa independiente.
- La comprobación de un puerto vivo solo consulta `/api/yo`; endurecerla con una identidad verificable del servicio y evitar terminar procesos ajenos por PID obsoleto.
- Comprobar en Windows real: primera instalación, actualización preservando datos, puertos ocupados, antivirus/SmartScreen, ausencia de motor, permisos, parada y reapertura. La integridad de un ZIP o la cabecera MZ no demuestra que el EXE abra en un ordenador del usuario.

### 7.2 macOS

- `GroupKaia.app` incluye lanzador y recursos; usa copia local en `~/GroupKaia` y pretende preservar datos en actualizaciones.
- El modo aplicación depende de un navegador compatible. Verificar el comportamiento y, si se exige app propia sin dependencia de navegador, usar un contenedor macOS adecuado.
- Verificar permisos ejecutables, Gatekeeper, firma/notarización si corresponde, versión compatible de macOS, servidor, actualizaciones y datos preservados en Mac real.

### 7.3 Hosting compatible con WordPress

- Es una aplicación PHP independiente, no un plugin de WordPress. Extraer los archivos en la raíz de un subdominio privado. Verificar PHP, escritura, `mod_rewrite` o reglas equivalentes Nginx y límites de subida.
- **Seguridad obligatoria:** HTTPS y protección real de acceso en la capa de hosting o de aplicación antes de publicar. Un subdominio oculto **no** es protección; la recomendación contraria de una guía antigua es incorrecta.
- Verificar que datos, archivos y copias privadas no puedan descargarse sin autorización. Realizar pruebas de acceso no autenticado, no solo comprobar que la página cargue.
- Probar los flujos en el hosting real. Un ZIP íntegro o una búsqueda de cadenas en PHP no verifica que PHP, reescrituras, permisos o API funcionen.

### 7.4 Acceso desde teléfono

- En red local: teléfono y ordenador en la misma red, servicio en marcha, firewall permitido y dirección accesible. El servidor de referencia escucha en `0.0.0.0`; por tanto, no es privado frente a otros equipos de esa red.
- En Internet: HTTPS y control de acceso auténtico. La funcionalidad GPS requiere contexto seguro y permiso.
- Vincular por URL/QR conecta a una instancia; por sí solo no sincroniza datos locales del navegador entre dispositivos.

---

## 8. Seguridad, privacidad y fiabilidad: trabajo imprescindible

La referencia **tiene el login desactivado a petición del usuario**. No añadir un login obligatorio sin acordarlo, pero tampoco publicar datos privados sin protección: proponer contraseña de directorio, VPN, acceso restringido o autenticación y obtener una decisión antes del despliegue público.

1. Aislar datos, documentos y credenciales del directorio público; impedir lectura directa y listado.
2. Añadir autorización para cada operación y archivo, protección CSRF y controles frente a fuerza bruta donde haya sesión.
3. Proteger el servicio local en redes compartidas: por defecto localhost o acceso LAN explícito con protección.
4. Sanitizar entradas, nombres y rutas; restringir contenido HTML subido, evitar ejecución, XSS y traversal. No confiar en el MIME declarado.
5. Gestionar secretos fuera del código y de las copias distribuidas. No reutilizar contraseñas de prueba ni exponer claves heredadas.
6. Añadir copias automáticas, cifradas cuando corresponda, y una prueba real de restauración. Incluir archivos y datos persistidos; exportar los datos de `localStorage` antes de migrarlos.
7. Usar escrituras atómicas/transacciones, bloqueo concurrente, validaciones, control de versiones de esquema y registros sin datos sensibles.
8. Revisar licencias, términos de mapas y privacidad de servicios externos; mostrar aviso si se envía la IP a terceros.
9. Mantener versiones y dependencias con inventario, actualizaciones y comprobación de integridad.

---

## 9. Limitaciones conocidas y correcciones prioritarias

| Prioridad | Hallazgo | Acción requerida |
|---|---|---|
| Crítica | Sin autenticación activa y servidor local accesible en red | Restringir el acceso antes de usar con información sensible; acordar método con usuario. |
| Crítica | Estados y pagos en `localStorage` | Persistencia central y migración; comprobar coherencia entre dispositivos. |
| Crítica | Pagos locales no actualizan estado financiero del servidor | Guardar cobros y fechas en backend y protegerlos al recalcular presupuestos. |
| Alta | Windows usa navegador normal como alternativa | Eliminar fallback y cumplir el requisito de ventana de app; probar en Windows real. |
| Alta | Archivado puede fallar sin reflejarlo correctamente | Comprobar respuesta y presentar estado parcial/reintento, o usar transacción. |
| Alta | Identificación de proyectos por nombre | IDs explícitos; gestionar homónimos y duplicados. |
| Alta | Concurrencia y escritura de JSON sin transacción integral | Base de datos o bloqueo y escrituras atómicas; respaldos. |
| Alta | Fechas fijas y numeración local | Reloj real, zona horaria y numeración central única. |
| Alta | Datos de dominio/hosting y credenciales no verificados como editables y cifrados | Completar persistencia y controles; usar gestor seguro. |
| Media | Diferencias entre Python y PHP, y dependencias cartográficas externas | Pruebas de paridad y revisión de términos y fallos. |
| Media | Respaldo incompleto si se copia solo `datos/` | Migrar/exportar también datos del navegador y verificar restauración. |

**Rectificación de la auditoría anterior:** decir «todo funciona» fue demasiado concluyente. Se comprobaron respuestas HTTP, sintaxis JavaScript, algunos flujos de API y la integridad de paquetes, pero eso no equivale a pruebas completas en navegador, en Windows/Mac reales o en hosting PHP. Tampoco demuestra que todos los datos se sincronicen o estén protegidos.

---

## 10. Plan de implementación recomendado

### Fase 0 — Preparación

- Obtener aprobación sobre destino de despliegue, necesidades de acceso sin login y protección externa.
- Inventariar el código real y dependencias; ejecutar en copia aislada.
- Hacer respaldo y comparar esquema de datos de las tres distribuciones.
- Preparar un entorno de pruebas con datos ficticios inequívocamente marcados.

### Fase 1 — Base y datos

- Definir esquema, IDs estables, validación, migración desde JSON y `localStorage`.
- Implementar API persistente, transacciones y recuperación ante fallos.
- Aplicar permisos apropiados y pruebas de acceso.

### Fase 2 — Captación

- Reproducir interfaz de mapa, lista, filtros, ficha y enlaces.
- Crear importación con vista previa, deduplicación, revisión de ambigüedades y resumen.
- Persistir estados en backend; comprobar acceso desde dos dispositivos.

### Fase 3 — Presupuestos y proyectos

- Mantener el formulario existente y el diseño de documento.
- Generar identificadores y numeración únicos del servidor.
- Crear presupuesto/proyecto/finanzas de forma consistente; archivar documento con comprobación de errores.
- Habilitar PDF e impresión bien maquetados y probar recuperación del borrador.

### Fase 4 — Documentos y finanzas

- Subidas reales con controles, visor seguro, descargas y gestión de errores.
- Persistir pagos, dominio, hosting, renovaciones y gastos.
- Incorporar tratamiento seguro de accesos y flujo a carpeta del cliente.

### Fase 5 — Móvil, distribución y despliegue

- Validar diseños dedicados y mapa fluido en móviles reales; GPS con permiso y modo manual.
- Entregar app Windows con ventana propia sin fallback a navegador normal; Mac con comportamiento acordado.
- Desplegar en hosting protegido y probar HTTPS, archivos, APIs, QR y permisos.

### Fase 6 — Verificación final y entrega

- Ejecutar el checklist siguiente en datos de prueba aislados, registrar pruebas y errores.
- Probar respaldo, restauración y actualización con datos ya existentes.
- Entregar código, builds, dependencias, instrucciones, pruebas y limitaciones pendientes. Solo marcar completado lo que esté probado.

---

## 11. Checklist de aceptación integral

### Datos y flujo
- [ ] Arranque limpio: 583 potenciales de referencia, sin proyectos/finanzas ficticios, salvo que se importen datos reales existentes.
- [ ] El importador procesa formatos admitidos y muestra resumen correcto; reimportación no crea duplicados obvios; duplicados ambiguos se revisan.
- [ ] Un potencial real conserva su ID y su origen al crear presupuesto.
- [ ] Guardar un presupuesto crea proyecto, ficha y finanzas con tres pagos correctos; repetir no duplica.
- [ ] Un fallo de archivado se muestra y puede recuperarse sin dejar al usuario creyendo que todo salió bien.
- [ ] Guardar un cobro persiste en servidor, sobrevive a reinicios y aparece en otro dispositivo.
- [ ] Cambiar presupuesto después de un cobro no altera silenciosamente pagos ya registrados.
- [ ] Dos clientes con nombre igual y dos presupuestos simultáneos no se mezclan.
- [ ] Pago/dominio/hosting y fechas persisten y las renovaciones se calculan correctamente.
- [ ] Archivos se suben, consultan, descargan y reemplazan según la política; tamaño máximo y errores verificados.
- [ ] El PDF real de guía se visualiza o descarga; no se generan datos ficticios.
- [ ] Datos de prueba se eliminan exclusivamente por marca y la información real se conserva.

### UX y dispositivos
- [ ] Todas las páginas cargan sin errores funcionales de consola; navegación y enlaces reales funcionan.
- [ ] Escritorio sin cambios indeseados; móvil sin desbordamientos, con barra inferior fija y mapa fluido.
- [ ] Geolocalización permitida, denegada, no disponible y selección manual; comportamiento claro en HTTP/HTTPS.
- [ ] Vista previa/impresión de presupuesto y PDF revisadas visualmente en tamaños reales.
- [ ] Accesibilidad de teclado, lectores de pantalla, foco y mensajes de error.
- [ ] Mismo estado visible desde teléfono y ordenador una vez implantada la persistencia central.

### Seguridad y operación
- [ ] Pruebas no autenticadas no permiten acceder ni modificar datos en instalación privada protegida.
- [ ] No quedan secretos en código, archivos públicos ni registros.
- [ ] Ataques básicos de rutas, HTML subido, XSS, concurrencia y cargas superiores a 25 MB se rechazan correctamente.
- [ ] Restauración de una copia completa probada en entorno independiente.
- [ ] Windows: abrir, detener, reiniciar, actualizar, puerto ocupado y fallo de motor; nunca abrir navegador normal si ese requisito se mantiene.
- [ ] Mac: instalar, abrir, detener y actualizar preservando datos en máquina compatible.
- [ ] Hosting: probar PHP/reescrituras, permisos, HTTPS, aislamiento y flujo completo en el proveedor real.
- [ ] Registrar entorno, fecha, pasos y evidencias de cada prueba; documentar cualquier aspecto no probado.

---

## 12. Prompt de entrega para AI Studio

> Actúa como equipo senior de producto, diseño y desarrollo. Estudia el informe maestro y el ZIP de código fuente de GroupKaia. Analiza primero el estado real del código, la estructura de datos y las diferencias entre Python, PHP, Mac y Windows. Después implementa el sistema completo descrito en las secciones 1–10, conservando la identidad visual KAIA, los datos reales y la decisión de acceso sin login obligatorio, pero con una solución de protección adecuada y acordada para datos privados. Prioriza seguridad, persistencia entre dispositivos, presupuesto → proyecto → finanzas → archivos, importación sin duplicados y apps de escritorio con ventana propia. No inventes funcionalidades ni marques como verificadas las que no puedas probar. Entrega código completo ejecutable, migraciones, instrucciones por plataforma, estrategia de backups, pruebas automatizadas y manuales, resultados reales y limitaciones. No borres ni sobrescribas datos del usuario. Antes de cualquier despliegue público solicita confirmación del método de protección.

---

## 13. Definición de terminado

El sistema estará completo cuando el recorrido entero funcione con datos persistentes, sus permisos y archivos estén protegidos de acuerdo con la modalidad de acceso elegida, la interfaz se comporte correctamente en escritorio y móvil, las distribuciones se prueben en sus sistemas operativos reales, la copia de seguridad se pueda restaurar y cada punto del checklist tenga evidencia o una limitación explícitamente aceptada.
