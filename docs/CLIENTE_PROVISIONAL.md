# Yomu-Mihon · Cliente provisional

Abre `YomuMihon.exe` en la carpeta `Final`. El programa arranca Suwayomi y lo cierra al salir. Está preparado para Windows 10 x64 con WebView2.

## Leer

- **Abrir capítulo de muestra** abre «La estación de lluvia», un capítulo original de tres páginas.
- **Importar un capítulo** acepta CBZ y ZIP con páginas válidas. Se verifica el formato y la decodificación antes de guardar. El nombre del archivo se usa como título. El importador conserva cualquier título existente.
- **Extensiones en línea** permite cargar el catálogo de Keiyoushi e instalar una extensión elegida. Selecciona la fuente en **Fuente**.
- Al elegir una fuente, se abre su catálogo con carátulas y títulos. Usa **Anterior** y **Siguiente** para recorrer sus páginas. Al seleccionar una obra puedes consultar sus capítulos. El lector se abre cuando eliges un capítulo.
- **Descargar capítulo** solicita a Suwayomi guardar las páginas para después. Cuando figure **Disponible sin conexión**, vuelve a abrirlo desde **Descargas**.
- En **Modo**, elige **Manga** para avanzar con la flecha izquierda, **Cómic** para avanzar con la flecha derecha o **Webtoon** para leer el capítulo de forma continua. En Webtoon puedes desplazarte con la rueda, las flechas arriba y abajo o Re Pág y Av Pág.
- Usa **−** y **+** para cambiar el zoom del 50 % al 300 %. El botón del porcentaje vuelve al 100 %. En Manga y Cómic, **Ajuste** permite llenar el ancho o mostrar la página completa. En Webtoon, las imágenes largas mantienen su ancho y se recorren de arriba abajo.

La instalación de extensiones, la búsqueda en fuentes remotas y la descarga necesitan Internet. Los capítulos importados y descargados se abren desde el disco. Cada extensión tiene su propia compatibilidad con Suwayomi y su fuente.

Al cerrar, el cliente deja de aceptar solicitudes, permite hasta tres segundos para cerrar las que estén en curso y pide a Suwayomi su apagado normal. Una descarga en curso puede quedar pendiente o requerir reintento al volver a abrir. El cliente no cancela la cola ni elimina capítulos completos. Si se pierde la conexión con el motor, vuelve a abrir la aplicación para recuperar la sesión.

## Datos y dependencias

La entrega guarda los datos del usuario en `work/datos-cliente`. Incluye Suwayomi v2.4.2373 con Zulu OpenJDK 25.0.5.1 y Python 3.14.4. La ventana se compiló con .NET Framework y usa WebView2 SDK 1.0.4370.26 con el runtime del equipo. El código vive en `work/codigo/desktop`.

## Prueba con una fuente en línea

En Windows 10 x64, Suwayomi instaló Pepper&Carrot desde Keiyoushi y abrió «The Potion of Flight», de David Revoy y colaboradores (CC BY 4.0). Descargó las seis páginas y, tras reiniciar con la salida de Suwayomi bloqueada para esa prueba, las sirvió desde Descargas con los mismos SHA-256. Para repetir el recorrido, instala Pepper&Carrot, elige su fuente y pulsa **Explorar fuente**.

El catálogo se comprobó por separado con xkcd. Esa extensión devolvió títulos y capítulos, pero su conversión de imagen requiere una API de Android ausente en esta versión del motor.

Licencia y créditos de Pepper&Carrot: https://www.peppercarrot.com/en/documentation/120_License_best_practices.html

## Emperor Scan y el visor web

Suwayomi usa Chromium Embedded Framework (JCEF) para extensiones que necesitan una vista web al resolver páginas. Emperor Scan necesita este componente para ciertos capítulos. Al habilitarlo, Suwayomi obtiene su versión compatible de JetBrains Runtime si falta en el perfil local.

- [Soporte WebView de Suwayomi](https://github.com/Suwayomi/Suwayomi-Server/tree/v2.4.2373#webview-support-gnulinux)
- [JetBrains Runtime del motor](https://github.com/JetBrains/JetBrainsRuntime/releases/tag/jbr-release-25.0.4b508.27)

El arranque en Windows usa el lanzador Java incluido, compilado desde `desktop/YomuEngine.java`. Este permite cerrar Suwayomi y el visor web mediante el canal que mantiene abierto el cliente.
