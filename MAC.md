# Sistema Integrado para macOS

Esta versión de escritorio abre la aplicación en una ventana de Electron y ejecuta su servidor local en segundo plano. El instalador está configurado para **Mac Intel (x64) con macOS 13 Ventura o posterior**, como el MacBook Pro de la imagen.

## Crear el instalador en el Mac

1. Instala Node.js 22.12 o posterior y Git.
2. Abre Terminal en la carpeta del proyecto y ejecuta:

   ```bash
   npm ci
   npm run dist:mac
   ```

3. Encontrarás `Sistema-Integrado-1.0.0-mac-intel.dmg` en la carpeta `release`. Abre el DMG y arrastra la aplicación a Aplicaciones.

Para probar la ventana sin crear el instalador, usa `npm run desktop:dev`.

La compilación local sin certificado de Apple no está firmada ni notarizada. macOS puede impedir su apertura; si confías en el archivo que has compilado, consulta Ajustes del Sistema > Privacidad y seguridad para autorizarlo. Para distribuir la aplicación a otras personas de forma normal se necesitan firma Developer ID y notarización de Apple.

## Datos y configuración

Los datos nuevos se guardan en `~/Library/Application Support/Sistema Integrado/`, fuera de la aplicación, para que una actualización no los borre. La instalación no importa automáticamente datos de otra instancia: conserva una copia de seguridad antes de migrar archivos. No copies bases de datos SQLite mientras la aplicación de origen esté abierta.

Las claves opcionales del servidor pueden configurarse en un archivo `.env` dentro de esa carpeta; consulta `.env.example` para conocer sus nombres. No compartas ese archivo. Algunas funciones requieren conexión a Internet, credenciales o programas externos. Las funciones específicas de montaje de Windows no se convierten automáticamente en montajes nativos de macOS. Por seguridad, el servidor de la versión de escritorio escucha solo en el propio Mac; el acceso desde otros dispositivos de la red no está habilitado.
