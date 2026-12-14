# Historial de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones según [SemVer](https://semver.org/lang/es/).

## [Sin publicar]

### Añadido
- Ajustes propios por título: ajuste de página, doble página, portada sola, ancho de la tira, recorte y fondo se pueden guardar solo para una serie («Ajustes propios para este título» en el lector).
- Saltar capítulos filtrados: al pasar de capítulo, el lector respeta los filtros de la lista (sin leer, descargados, con marcador). Se puede desactivar en Más → Lector.
- Distribuciones de zonas de toque: Lados, En L, Tipo Kindle y Bordes, con guía visual.
- Recortar bordes: quita los márgenes blancos o negros de las páginas escaneadas. En webtoon solo los laterales. Se activa en el lector o en Más → Lector.
- Instalador para Windows (`tools/build-installer.ps1`, Inno Setup): sin administrador, accesos en Inicio y escritorio, desinstalación desde Aplicaciones sin borrar la biblioteca.

## [0.3.0] - 2026-12-14

El proyecto se llamaba «Yomu-Mihon». Pasa a llamarse **Hondana** (本棚, «estantería») para no usar la marca de Mihon ni chocar con otros lectores llamados «Yomu».

### Añadido
- Respaldos `.tachibk`: crear en una carpeta elegida, restaurar desde un archivo o desde la lista, respaldos automáticos configurables y copia previa antes de restaurar. Compatible con el formato de Mihon.
- Exportar capítulos o series completas a CBZ con `ComicInfo.xml`, en la carpeta que elijas.
- Portada propia por título, incluida en los respaldos.
- Importar una carpeta de capítulos como una sola serie.
- Botón «Abrir verificación» para fuentes con Cloudflare (navegador integrado del motor).
- Precarga del capítulo siguiente y controles del lector que se ocultan solos.
- Filtros de biblioteca de tres estados, actualizar por categoría, ocultar capítulos repetidos.
- Cola de descargas reordenable y opción «Borrar al terminar de leer».
- Una sola instancia por carpeta de datos. La ventana recuerda tamaño, posición y monitor.
- Datos en `%LOCALAPPDATA%\Hondana\datos`, modo portable con una carpeta `datos` junto al programa y la biblioteca se recuerda aunque se mueva la carpeta.
- Aviso si falta la carpeta de datos. Logo e icono propios.

### Cambiado
- Biblioteca, novedades, historial y descargas se leen por bloques (bibliotecas grandes).
- La fuente local responde al instante mientras no cambien las carpetas y escribe `cover.jpg` por serie.
- Selector de carpetas moderno de Windows.

### Corregido
- Carátulas que fallaban al recargarse desde la caché del motor.
- La categoría «Default» ya no se duplica al restaurar.
- Recargar la página tras restaurar conserva la sección abierta.

## [0.2.0] - 2026-12-14

### Añadido
- Interfaz de escritorio con Biblioteca, Novedades, Historial, Explorar, Descargas y Más.
- Lector con cinco modos, atajos de teclado, marcadores y progreso por capítulo.
- Ajustes de actualización del motor.

## [0.1.0] - 2026-11-24

### Añadido
- Primera versión: ventana WinForms con WebView2, puente local en Python y Suwayomi Server empaquetado.

[0.3.0]: ../../compare/v0.2.0...v0.3.0
[0.2.0]: ../../compare/v0.1.0...v0.2.0
[0.1.0]: ../../releases/tag/v0.1.0
