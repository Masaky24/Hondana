# Traspaso para Codex · Hondana v0.2.0-dev.1

Fecha: 13 de diciembre de 2026. Autor: Claude (sesión cortada por límite de uso).
Lee también las instrucciones locales del proyecto si existen (`AGENTS.md`, `CLAUDE.md`).

## Objetivo del usuario

Convertir Hondana en la versión de PC de Mihon: funcional, con el flujo de Mihon móvil
(Biblioteca, Novedades, Historial, Explorar, Descargas, Más, ficha, lector) y atractiva para leer.
Sin copiar marca, logo ni interfaz literal de Mihon. Interfaz en español.

## Arquitectura (no cambió)

`Hondana.exe` (C# WinForms + WebView2) → `desktop/server.py` (puente Python local, loopback,
prefijo secreto, Origin comprobado) → Suwayomi 2.4.2373 (Java, GraphQL). La interfaz es HTML/JS
sin compilación. El usuario confirmó que mantiene esta arquitectura (pensó que era C++; no lo era).

## Qué se hizo en esta sesión (sin commit: Git no está instalado)

- `desktop/server.py`: reescrito y ampliado. Rutas GET: sources (con íconos), search, global,
  browse (popular/latest), library, manga (con `refresh=1`), pages (devuelve también el capítulo),
  updates, history, update-status, downloads, queue, installed-extensions, settings, cover, icon,
  image. Rutas POST con JSON (límite 64 KiB): extensions, extension (install/uninstall/update),
  library, manga-categories, manga-meta (`yomu.lector`, `yomu.capitulos`), category
  (create/rename/delete/move), chapters (read/bookmarked/lastPageRead), progress, download,
  delete-downloads, queue (start/stop/clear/remove), update-library, settings (global meta
  `yomu.ajustes`). La importación CBZ (octet-stream) se mantiene igual.
- `desktop/ui/index.html`, `styles.css`, `app.js`, `reader.js`, `icon.svg`: interfaz nueva.
  Barra lateral, biblioteca con categorías, filtros, orden, insignias y botón continuar; ficha con
  portada difuminada, sinopsis, géneros, lista de capítulos, filtros y orden por título, selección
  múltiple (Ctrl/Mayús, Ctrl+A), menú contextual, descargas por capítulo y botón flotante
  Continuar; Novedades e Historial agrupados por día; Explorar con fuentes por idioma, extensiones
  (catálogo Keiyoushi) y búsqueda global (3 en paralelo); Descargas con cola, pausa y borrado;
  Más con tema, categorías, lector y atajos.
- Lector (`reader.js`): modos der→izq, izq→der, vertical paginado, webtoon y vertical continuo;
  modo recordado por título; ajustes de pantalla, ancho, alto y original; doble página con
  portada sola; zonas de toque (en L en verticales); menú superpuesto con deslizador; transición
  entre capítulos con aviso de huecos; reanuda en la última página; guarda el progreso y marca
  leído al llegar al final; precarga acotada; zoom con Ctrl+rueda; arrastre; pantalla completa (F).
- `desktop/ReaderWindow.cs`: maneja `ContainsFullScreenElementChanged` (pantalla completa real),
  tamaño 1280×860 y fondo nuevo.
- `tools/build-windows.ps1`: versión `0.2.0-dev.1`, AssemblyVersion 0.0.2.0, y si falta Git
  marca `+sin-git.dirty` en vez de fallar. En PS 5.1 hay que pasar `-Cache` explícito
  (`$PSScriptRoot` sale vacío en el valor por defecto).

## Segunda tanda (misma fecha)

- Cierre de la ventana compilada verificado: no quedan procesos huérfanos. Los procesos
  `msedgewebview2` que siguen abiertos son de otras aplicaciones, como Epic Games.
- Pruebas reescritas para la v0.2. Todas pasan contra `work/candidata-v020`:
  - `test_puente.py`: 13 pruebas unitarias.
  - `modos-lector.cjs` y `ciclo-motor.cjs`.
  - `sesion-larga.cjs`: 2 min, 52 saltos, como máximo 2 imágenes en el documento.
  - `medir-ventana.cjs`: arranque 12,7 s, primera página 0,41 s, cuadro mediano 16,7 ms,
    p95 16,8 ms, ningún cuadro de más de 50 ms, unos 950 MiB de memoria de trabajo entre todos
    los procesos al leer, cierre en 1,4 s.
  - `remoto.cjs`: MANGA Plus, MangaDex, Pepper&Carrot, descarga, lectura sin red y recuperación.
  - `support.request` admite `{ json }` para los POST nuevos.
- Fallo corregido en `reader.js`: si una imagen terminaba de cargar cuando su cuadro ya había
  salido de la vista, se insertaba igual y nunca se liberaba (se acumulaban 9 o más). Ahora se
  controla con `data-wanted` y `data-loading`.
- `server.py`: un id inexistente de manga o capítulo devuelve 404 `not_found`. Antes era 502.
  «Collection is empty» se deja como `engine_error` a propósito.
- `reader.js` y `server.py` se copiaron a mano a `candidata-v020/desktop`, porque no hay hashes
  del código propio. Conviene recompilar antes de entregar.
- Posible prueba inestable: en una ejecución falló 1 prueba unitaria que luego pasó 3 veces
  seguidas. Probablemente es `test_silent_local_api_times_out`, que depende del tiempo.
- Explorar filtra las fuentes por idioma, con fichas activables guardadas en `browseLangs`, como
  en Mihon. La búsqueda global respeta ese filtro.

## Verificado (navegador del panel y ventana real)

Arranque y conexión; Explorar con íconos; fuente local; ficha; añadir a biblioteca; lector
paginado RTL con teclado y transición; cambio a webtoon con contador; Historial (Suwayomi
actualiza `lastReadAt` con `updateChapter`); categoría creada; catálogo de 808 extensiones;
MangaDex instalado; cuadrícula con portadas; selección múltiple y descarga con progreso; ventana
compilada en `work/candidata-v020` y pantalla completa en todo el monitor.
NO verificado: (el cierre, el tema claro y la doble página quedaron cubiertos en la segunda
tanda) doble página con mangas reales, búsqueda global, actualizar biblioteca,
Novedades con datos, desinstalar o actualizar extensiones, ni el notebook i5-8265U.

## Tercera tanda (14/12/2026): revisión de Codex y ajustes del motor

- Codex (gpt-6.3-astra, esfuerzo medio, solo lectura) revisó `044251d..f58ac82` y entregó 24
  hallazgos. Todos se verificaron contra el código antes de corregirlos.
- Corregidos en el lector (`reader.js`): retroceder desde la primera página ya no marca el
  capítulo como leído; el progreso se registra solo cuando cargaron las páginas visibles; las
  escrituras de progreso van en una sola cadena (una escritura vieja no pisa a una nueva, y
  abrir un capítulo espera las pendientes); un fallo al guardar conserva la posición para
  reintentar; cargar un capítulo o pasar a webtoon invalida los cálculos de doble página
  pendientes; la tira suelta las imágenes que salen antes de cargar; el marcador se aplica al
  capítulo correcto; la última página se empareja al saltar con el deslizador; el arrastre se
  limpia con `pointercancel` y al cerrar; el deslizador y los botones enfocados conservan sus
  teclas; `preload` se limita a 1–8.
- Corregidos en la app (`app.js`): los ajustes guardados se sanean por tipo y rango
  (`sanitizeSettings`); la búsqueda en una fuente descarta respuestas viejas y no reintenta sola
  tras un error; «Continuar» e Historial no abren el lector si ya cambiaste de sección; los
  diálogos se encadenan sin resolver la promesa equivocada; el ancla de Mayús no sale de la
  lista; las acciones con más de 2000 capítulos van en lotes; el botón Descargar de Novedades ya
  no lanza un error; los sondeos no se reprograman tras salir de la vista.
- Corregidos en el puente (`server.py`): los booleanos (`read`, `bookmarked`, `finished`,
  `inLibrary`) deben ser booleanos de verdad (`strict_bool`, 400 si no); actualizar una
  extensión exige que venga de Keiyoushi; desinstalar o actualizar comprueban el resultado.
- Nuevo: «Más → Actualizaciones y descargas» con ajustes del motor (actualización automática,
  omitir completados, sin empezar o con pendientes, descargar lo nuevo y su límite). Ruta
  `client/engine-settings` (GET y POST) con lista blanca de claves y valores. Los valores por
  defecto de Suwayomi omiten títulos con capítulos sin leer, y por eso la actualización de la
  biblioteca de la prueba funcional encontraba 0 títulos.
- Pendiente de la revisión: hallazgo 6, paginar las consultas de biblioteca y descargas
  (respuesta de más de 2 MiB con bibliotecas enormes). HECHO el 14/12/2026: consultas por bloques.
- Pruebas: 16 unitarias; `funciones.cjs` cubre los ajustes del motor. Commit `148bd76`.
- Candidata `work/candidata-v020-148bd76` (`0.2.0-dev.1+148bd76b3b15`); la anterior se archivó en
  `extras/candidata-v020-f58ac82`. Revisada en la ventana real: la sección nueva carga los
  valores del motor y un cambio persiste al volver a Más.

## Cuarta tanda (14/12/2026): logo e importación de series

- Logo propio dibujado por `tools/make_icon.py` (SVG para la interfaz, .ico generado al compilar).
- «Importar carpeta» (Local): `client/import-series?series=&name=` sube un capítulo por petición a
  `local/<serie>/`. Quita el sufijo de Mihon `_xxxxxx`, salta capítulos ya presentes con el mismo
  tamaño y comprueba espacio libre. Las páginas se reconocen por contenido (había WEBP con
  extensión .jpg en descargas reales de Mihon).
- Prueba real con una carpeta de descargas de Mihon de una serie larga (234 CBZ, 7,2 GB, solo lectura): 349 s (21 MB/s), un título, 234 capítulos
  numerados del 1 al 222, abrir la ficha 2,8 s, capítulo 222 con 53 páginas en 0,3 s. Hay
  capítulos repetidos con y sin tilde («Capitulo 188» y «Capítulo 188»): Suwayomi muestra ambos.

- Carátulas (14/12/2026): Suwayomi sirve las carátulas en caché con `Content-Type: image/jpg`
  (no estándar) y el puente las rechazaba con 502, así que una carátula que había cargado fallaba
  al volver a pedirla (quedaba la tarjeta gris con el título). El puente ahora decide el tipo por
  los primeros bytes (`image_kind`) también para páginas e íconos, y la interfaz reintenta una
  vez a los 2,5 s. Medido con `tests/caratulas.cjs`: 64 de 64 desde la caché en 15–45 ms; en frío
  de una en una ≤0,9 s, en paralelo hasta ~4 s en LectorTMO (lentitud de la fuente).

- Exportar y portada propia (14/12/2026). `desktop/export_book.py` escribe `<carpeta>/<serie>/<capítulo>.cbz`
  con ComicInfo en un hilo (`client/export`, `export-status`, `export-cancel`). La página nunca envía rutas:
  la ventana C# muestra `FolderBrowserDialog` al recibir el mensaje web `pick-folder:<id>`, escribe
  `folder <token> <ruta>` en la entrada estándar del puente y devuelve solo el token. El puente lee esa
  entrada con `os.read` sin búfer (un hilo bloqueado en `sys.stdin.buffer` hacía caer Python al salir,
  0xC0000005). Portadas propias en `<datos>/portadas/<id>.img` (`client/custom-cover`, `cover-reset`);
  la URL lleva `&v=<mtime>` para refrescar la caché.

- Investigación de Mihon por Codex (Astra 6.3 bajo, solo lectura, 14/12/2026) en `docs/INVESTIGACION_MIHON.md`.
  Comprobado aparte: historial y novedades consultan 400 capítulos y muestran 150 series / 250 capítulos
  (`server.py`); el JAR incluye `BackupMutation` y `TrackMutation`. Orden sugerido: paginación de
  biblioteca y descargas, respaldos y restauración, filtros de tres estados, actualización por categorías,
  preferencias por serie, recorte de márgenes, precarga del capítulo siguiente, cola reordenable.
  Las demás operaciones del motor que cita deben confirmarse por introspección GraphQL antes de usarlas.

- Paginación (14/12/2026). `ReaderApi.pages_of` lee conexiones GraphQL en bloques (`first`/`offset` +
  `pageInfo.hasNextPage`) porque el cliente del motor rechaza respuestas de más de 2 MiB. Biblioteca y
  descargas leen todo por bloques de 200. Novedades devuelve `{rows, next}` (bloques de 100, `start=`);
  historial devuelve `{rows, more}` con `limit=` (60 por defecto, hasta 5000): un barrido ligero
  (`id manga{id}`, bloques de 1000) elige la última lectura de cada título y luego una consulta
  `id: {in: [...]}` trae los datos. La UI carga más al llegar al final y dibuja la biblioteca en bloques
  de 120 tarjetas. Prueba: `tests/biblioteca-grande.cjs` (230 títulos, 75 leídos).
- Límite del motor encontrado: con 1000 series en la fuente local, la primera página de «Archivos
  locales» supera los 45 s y vuelve a fallar al reintentar (cada intento sigue trabajando en el motor).
  Con 230 series responde al momento. Pendiente investigar (índice propio o tiempo de espera mayor).

- Regla del usuario (14/12/2026): al actualizar, cerrar la versión vieja (también la de `Final`) antes de
  probar la nueva; una sola instancia abierta para evitar errores y medir bien el consumo. Cuando la nueva
  es estable, archivar `Final` en `extras` y dejarla como `Final`. Consumo medido con una sola instancia y un
  capítulo abierto: unos 890 MB (Java 482, WebView2 319, Python 28, ventana 38).

- Respaldos (14/12/2026). `desktop/backup.py`: `createBackup` (todas las banderas) y descarga del `.tachibk`
  a una carpeta registrada por la ventana (`pick-folder:<id>:backup`); `validateBackup`/`restoreBackup`
  por GraphQL multipart. El motor solo aplica el mapa de archivos a variables de primer nivel: las
  consultas usan `$backup: Upload!`, no `input.backup`. Antes de restaurar se guarda
  `<datos>/backups/hondana-antes-de-restaurar_*.tachibk`. Tras restaurar, el motor crea una categoría normal
  «Default» (su categoría integrada exportada); `Backups.tidy` la borra si es nueva y está vacía. La
  ventana ahora acepta recargar la página con `#/ruta` (antes `location.reload()` se cancelaba) y abre la
  carpeta de respaldos con el mensaje `open-backups`. Prueba: `tests/respaldos.cjs`. Sin probar: un
  respaldo real creado por Mihon en Android.

## Revisión de prioridades (14/12/2026) y estado

Hecho en esta ronda (commits c2bd6c5 a 7818393):
1. Respaldo de Mihon: `tests/respaldo_mihon.py` arma un .tachibk con los campos de Mihon (incluidos los
   que el motor no conoce) y lo restaura: categorías por orden, leídos, marcadores, fuente faltante.
   Falta probar un respaldo real del teléfono.
2. Instancia única: mutex `Local\Hondana-<hash de la carpeta de datos>`; la segunda apertura señala
   un evento y la primera vuelve al frente (restaurada si estaba minimizada).
3. Cloudflare: error `source_cloudflare` con botón «Abrir verificación». La ventana abre
   `http://127.0.0.1:<motor>/api/v1/webview#<url>` (navegador KCEF del motor, transmitido como imágenes)
   en una ventana aparte; al cerrarla la página reintenta. LectorTmo.online muestra la casilla
   «Verify you are human»: la marca el usuario, no la automatizamos. Sin probar el paso completo.
4. Fuente local: firma de carpetas (nombre + fecha). Sin cambios responde desde `mangas(sourceId 0)`
   (0,06 s con 230 series, antes 21 s); con cambios reescanea (11 s) con límite de 600 s. Se escribe
   `cover.jpg` (400x600) en cada serie sin portada al importar o reescanear (escaneo 2x más rápido).
5. Carpeta de datos: si falta la de por defecto, aviso antes de crear una biblioteca vacía.
   Nota: `work/work/datos-cliente` lo crearon candidatas abiertas sin perfil; no es la biblioteca real.
6. Portadas propias: JPEG 400x600 en `<datos>/portadas` y copia en metadatos `yomu.portada` (cuenta) +
   `yomu.portada.N` (trozos de 4000 caracteres; el motor admite 4096 por valor). Tras restaurar,
   `ReaderApi.restore_covers` las reconstruye.
7. Ventana: tamaño, posición, monitor y maximizado en `<datos>/ventana.txt`; se ignora si ese monitor ya
   no está.
8. Precarga: a 3 páginas del final se pide el capítulo siguiente y sus 3 primeras páginas.
9. «Ocultar repetidos» en el filtro de capítulos (mismo nombre normalizado y número). La serie del usuario
   no tiene repetidos: los «7» de la revisión eran capítulos extra (.05/.06), error de esa revisión.
10. Filtros de biblioteca de tres estados (incluir, excluir, quitar); el botón de actualizar de la
    biblioteca actualiza solo la categoría abierta si hay varias pestañas.
11. Cola de descargas con subir/bajar (`reorderChapterDownload`) y ajuste «Borrar al terminar de leer»
    (borra al cambiar de capítulo o cerrar el lector).

Hecho después (14/12/2026, sin publicar como versión): recorte de bordes (`findBorders`/`cropPage` en
`reader.js`, páginas recortadas como `blob:`, CSP `img-src ... blob:`), ajustes propios por título
(`yomu.lector` = `{mode, ajustes}`, claves en `SERIES_KEYS`), saltar capítulos filtrados (`chapterPasses`
en `app.js`, ajuste `skipFiltered`) y distribuciones de zonas (`tapZone`, ajuste `tapLayout`).
Pruebas nuevas: `recorte-bordes.cjs`, `ajustes-por-serie.cjs`.
Queda: migración entre fuentes, rastreadores.
Sin revisar en la ventana: botón de verificación, filtros de tres estados, flechas de la cola.

## Publicación (14/12/2026)

- Nombre público: **Hondana** (antes Yomu-Mihon). Se descartó «Yomu»: ya existe «Yomu - Manga Reader» en la
  App Store y un lector de macOS archivado en GitHub con ese nombre. Las claves internas `yomu.*` (meta,
  localStorage) y `.yomu.lock` se mantienen para no perder datos ya guardados. Mihon es Apache-2.0 y su sección 6 no concede el uso
  de la marca; su FAQ advierte sobre proyectos que usan el nombre. «Mihon» solo aparece para
  describir la compatibilidad.
- Versiones: etiquetas v0.1.0, v0.2.0 y v0.3.0 con secciones en `CHANGELOG.md`. Para una versión nueva:
  mover «Sin publicar» a la versión, subir `$product` en `tools/build-windows.ps1`, compilar,
  empaquetar `Hondana-<v>-windows-x64.zip` (carpeta raíz `Hondana`) con su `.sha256` y crear la release.
- La historia se reescribió antes de publicar para quitar rutas y datos personales; copia previa en
  `extras/repo-antes-de-limpiar-historia.bundle` (fuera del repositorio).
- Datos: `HONDANA_DATA_DIR` > `datos` junto al exe (portable) > `..\work\datos-cliente` > última biblioteca
  (`%LOCALAPPDATA%\Hondana\biblioteca.txt`) > `%LOCALAPPDATA%\Hondana\datos`.
- Cloudflare: en LectorTmo.online la casilla vuelve a aparecer en bucle con el navegador del motor.
  El botón y la ventana funcionan; superar la verificación depende del sitio.
- `work/publicacion/publicar.ps1` crea el repositorio público, sube la historia, las etiquetas y las
  releases. Necesita `gh auth login` hecho por el usuario.

## Pendientes, por orden

1. HECHO: procesos y cierre verificados.
2. HECHO (13/12/2026): Git 2.56.1 (winget, hash verificado, firma válida) en
   `C:\Program Files\Git`. Identidad local del repositorio: «Hondana development» con correo
   noreply. `core.autocrlf=false` local. Commit `2f1a3af`. Candidata trazable:
   `work/candidata-v020-2f1a3af` (`0.2.0-dev.1+2f1a3afee8fc`), con unitarias, modos-lector y
   sesión larga verdes. La compilación obsoleta sin Git se movió, con permiso del usuario, a
   `extras/candidata-v020-sin-git`.
   Texto original del pendiente: instalar Git desde la fuente oficial, con permiso del usuario. Hacer commit del trabajo
   (base `044251d`) y volver a compilar para que la versión sea trazable.
3. HECHO: pruebas reescritas y pasando (ver «Segunda tanda»). Falta añadir pruebas de
   categorías, Novedades y actualización de la biblioteca.
4. REVISADO A OJO (13/12/2026, ventana real con el perfil de desarrollo):
   - Correcto: tema claro (Más, ficha y biblioteca); doble página con un manga real («2-3»,
     «4-5», página menor a la derecha en der→izq); paginado vertical; vertical continuo;
     deslizador invertido en der→izq; menú contextual y diálogo de categorías; Novedades vacía;
     búsqueda global en 4 fuentes; lista de extensiones; aviso de biblioteca en uso al abrir
     una segunda instancia.
   - Corregido: los capítulos de Descargas parecían filas de título (ahora llevan sangría y
     línea, y la portada abre la ficha); las portadas rotas mostraban el ícono roto; las
     extensiones mostraban una letra en vez de su ícono (el puente ahora sirve
     `client/icon?extension=<pkg>`); la lista de idiomas de Explorar ocupaba media pantalla
     (ahora se pliega).
   - Sin ver: Novedades con capítulos nuevos, la cola con un error real y desinstalar o
     actualizar una extensión.
   - Advertencia para quien pruebe: `open_application` de computer use lanza una instancia
     nueva SIN `HONDANA_DATA_DIR`, es decir sobre `work/datos-cliente`. Para traer la ventana al
     frente usar `(New-Object -ComObject WScript.Shell).AppActivate(<pid>)`.
   Texto original del pendiente: revisar a ojo en la ventana real: el tema claro y la doble página solo se comprobaron con
   pruebas automáticas. Faltan además el menú contextual de la biblioteca, Novedades tras
   actualizar la biblioteca, la búsqueda global y la cola con errores.
5. Mejoras estilo Mihon que faltan: importar y crear respaldos (`restoreBackup` y `createBackup`
   necesitan subir un archivo por multipart al motor), migración entre fuentes, filtros propios
   de cada fuente (`filters` en `fetchSourceManga`), descargar automáticamente lo nuevo, recorte
   de bordes, tema de color configurable y abrir la ficha web de la fuente.
6. Rendimiento: medir RAM y CPU en lectura larga (webtoon con más de 100 páginas) y en el
   notebook. El lector descarga las imágenes lejanas; ajustar `rootMargin` y `KEEP_IMAGES`.
7. HECHO (14/12/2026, commit `371ec50`): README, guía del cliente, compilación e
   `Final/Informe-cierre-v0.2.0.md`. Texto original: actualizar `README.md`, `docs/CLIENTE_PROVISIONAL.md` y `docs/COMPILACION.md`
   (nota sobre `-Cache`), y redactar un informe de cierre de v0.2.0 en `Final` al entregar.
8. HECHO (14/12/2026): `Final` contiene `0.2.0-dev.1+371ec50eff0c`; la v0.1 está en
   `extras/entrega-previa-v010-cierre` y la candidata `148bd76` en `extras`. Texto original:
   cuando esté validada, archivar el `Final` actual en
   `extras/entrega-previa-v010-cierre` y copiar la nueva candidata a `Final`. Todavía no se ha
   tocado `Final`.
9. Mantener al día las notas de estado y decisiones del proyecto.

## Datos útiles

- Perfil de desarrollo: `work/pruebas/perfil-desarrollo` (copia de `work/datos-cliente` con
  `kcefEnabled = false`; tiene MangaDex instalado). No uses `work/datos-cliente` para probar.
- Arranque de desarrollo sin compilar: `Final\python\python.exe` con `sys.path` apuntando a
  `work/codigo` y `runpy` sobre `desktop.server --bundle Final\runtime\suwayomi --data <perfil>`.
  Mantén abierto el stdin: el puente se cierra cuando stdin llega a EOF. Ojo: un cambio de `#hash`
  no recarga la página, usa `location.reload()`.
- La candidata se lanza con `HONDANA_DATA_DIR=<perfil>` y `work\candidata-v020\Hondana.exe`.
- Esquema GraphQL verificado: `MangaType` (inLibrary, unreadCount, downloadCount, categories,
  meta), `ChapterType` (isRead, isBookmarked, lastPageRead, lastReadAt, fetchedAt), mutaciones
  updateManga, updateChapters, updateMangaCategories, createCategory, updateCategoryOrder,
  enqueueChapterDownloads, deleteDownloadedChapters, start/stop/clearDownloader, updateLibrary,
  setGlobalMeta y setMangaMeta.
- La fuente MangaDex (ES) devuelve pocos títulos por sus filtros propios; no es un error nuestro.
- Sobrantes en `work` que corresponden a `extras`: archivos `version-*.cs` sueltos y carpetas
  temporales de pruebas. Consulta al usuario antes de moverlos.
