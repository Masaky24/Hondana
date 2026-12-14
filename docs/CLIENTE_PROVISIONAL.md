# Yomu-Mihon · Cliente provisional v0.2

Abre `YomuMihon.exe` en la carpeta `Final`. El programa arranca Suwayomi y lo cierra al salir. Está preparado para Windows 10 x64 con el runtime de WebView2 del equipo. El primer arranque tarda unos segundos mientras el motor inicia; el punto junto al logo se pone verde cuando está listo.

Solo una ventana puede usar la biblioteca a la vez. Si abres una segunda, avisa de que la biblioteca ya está en uso.

## Secciones

- **Biblioteca.** Tus títulos, con categorías en pestañas, búsqueda, filtros (sin leer, descargados, empezados, completados), orden y tamaño de portada. Clic derecho sobre una portada abre el menú de acciones, y el botón de continuar abre el siguiente capítulo pendiente.
- **Novedades.** Capítulos nuevos encontrados al actualizar la biblioteca, agrupados por fecha, con descarga directa.
- **Historial.** Lo último que leíste, para retomarlo con un clic.
- **Explorar.** Fuentes instaladas agrupadas por idioma (los idiomas se eligen en la lista plegable), búsqueda global en todas ellas y la pestaña de extensiones del catálogo de Keiyoushi, para instalar, actualizar o desinstalar.
- **Descargas.** La cola en curso y los capítulos guardados, agrupados por título. La portada del grupo abre la ficha.
- **Más.** Tema claro u oscuro, opciones de la biblioteca, categorías, lector predeterminado y **Actualizaciones y descargas**: actualización automática, omitir títulos completados, sin empezar o con capítulos sin leer, y descarga automática de lo nuevo con un límite por título.

**Importar una serie.** En Explorar → Local, **Importar carpeta** convierte una carpeta de CBZ o ZIP (por ejemplo, las descargas de Mihon copiadas desde el teléfono) en un solo título. Puedes cambiar el nombre de la serie antes de empezar. Los capítulos se suben uno por uno con barra de progreso y botón para cancelar; si repites la importación, se saltan los que ya estaban. Se quita el sufijo que Mihon añade al nombre (`_5bdc33`) y las páginas se reconocen por su contenido aunque la extensión no coincida. La carpeta original no se modifica. **Importar CBZ** sigue creando un título a partir de un solo archivo.

**Fuentes con Cloudflare.** Si una fuente pide verificación, el aviso trae «Abrir verificación»: se abre el navegador del motor en esa página; marca la casilla, espera a que cargue la web y cierra la ventana. Yomu-Mihon vuelve a intentar solo.

**Respaldos.** En Más → Datos y respaldos: **Crear respaldo ahora…** guarda un `.tachibk` (biblioteca, categorías, capítulos leídos, marcadores, historial y ajustes) en la carpeta que elijas; **Restaurar desde archivo…** combina un respaldo con tu biblioteca actual, y la lista de abajo restaura los respaldos automáticos del motor (por defecto uno al día, guardados 14 días) o la copia que se crea sola antes de cada restauración. No incluye capítulos descargados ni archivos locales: para eso está Exportar.

**Exportar.** En la ficha de un título, el menú ⋮ ofrece **Exportar serie a una carpeta…**, y la barra de selección de capítulos tiene **Exportar a una carpeta**. Windows pregunta la carpeta y se guarda `Carpeta/Serie/Capítulo.cbz` con `ComicInfo.xml`, listo para volver a importar o leer en otro lector. Los capítulos que ya existen en esa carpeta se saltan. Los capítulos no descargados se bajan de la fuente al exportar, así que necesitan Internet.

**Portada propia.** En el menú ⋮ de la ficha, **Cambiar portada…** usa una imagen tuya (PNG, JPEG, WEBP, GIF, AVIF o BMP, hasta 8 MB) en la biblioteca y la ficha; **Restaurar portada original** la quita. Se guarda en `portadas` dentro de los datos y no cambia nada en la fuente.

En la ficha de un título puedes añadirlo a la biblioteca, asignarle categorías, filtrar y ordenar capítulos, seleccionar varios (Mayús amplía la selección) y marcarlos como leídos, añadir marcadores, descargarlos o borrar sus descargas.

## Lector

Modos: **Paginado der. a izq.** (manga), **izq. a der.**, **Paginado vertical**, **Webtoon** y **Vertical continuo**. Cada título recuerda el modo que elijas. En los modos paginados hay doble página, con la portada sola opcional.

| Tecla | Acción |
| --- | --- |
| Flechas, Av Pág, Re Pág, Espacio | Página siguiente o anterior (respetan la dirección de lectura) |
| Inicio / Fin | Primera o última página |
| `[` / `]` | Capítulo anterior o siguiente |
| `F` o F11 | Pantalla completa |
| `M` o Intro | Mostrar u ocultar el menú |
| `B` | Marcador del capítulo |
| `D` | Doble página |
| `+` `-` `0` | Zoom y volver al 100 % |
| Esc | Cerrar el panel, salir de pantalla completa o cerrar el lector |

También se puede leer con clics: tercio izquierdo y derecho para pasar página y el centro para el menú. El progreso se guarda solo, y una página cuenta como leída cuando terminó de cargar. Al pasar la última página aparece la transición al capítulo siguiente, con aviso si faltan capítulos entre ambos.

## Datos y dependencias

Los datos del usuario se guardan en `work/datos-cliente`, fuera de `Final`, así que sustituir la entrega no los toca. Incluye Suwayomi v2.4.2373 con Zulu OpenJDK 25.0.5.1 y Python 3.14.4. La ventana se compiló con .NET Framework 4.8 y usa WebView2 SDK 1.0.4370.26. El código vive en `work/codigo`.

Instalar extensiones, buscar en fuentes remotas y descargar necesitan Internet. Los capítulos descargados se abren desde el disco. Cada extensión tiene su propia compatibilidad con Suwayomi y con su fuente.

Al cerrar, el cliente deja de aceptar solicitudes, espera hasta tres segundos a las que estén en curso y pide a Suwayomi un apagado normal. Una descarga en curso puede quedar pendiente y continuar al volver a abrir.

## Fuente de prueba

Las pruebas usan Pepper&Carrot, de David Revoy y colaboradores (CC BY 4.0), instalada desde Keiyoushi. Licencia y créditos: https://www.peppercarrot.com/en/documentation/120_License_best_practices.html

## Extensiones con visor web

Suwayomi usa Chromium Embedded Framework (JCEF) para extensiones que necesitan una vista web al resolver páginas. Al habilitarlo, obtiene su JetBrains Runtime compatible si falta en el perfil local.

- [Soporte WebView de Suwayomi](https://github.com/Suwayomi/Suwayomi-Server/tree/v2.4.2373#webview-support-gnulinux)
- [JetBrains Runtime del motor](https://github.com/JetBrains/JetBrainsRuntime/releases/tag/jbr-release-25.0.4b508.27)

## Limitaciones conocidas

- Con una biblioteca o una lista de descargas enorme, la respuesta del motor puede superar 2 MiB y la vista falla; falta paginarla.
- Aún no hay respaldos, migración entre fuentes ni filtros propios de cada fuente.
