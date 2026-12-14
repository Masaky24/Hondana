# Pruebas de v0.2

Ejecutar con una compilación portable creada por `tools/build-windows.ps1`. Si se omite `HONDANA_TEST_PACKAGE`, las pruebas usan `Final`, que todavía tiene la v0.1 y no corresponde a estas pruebas. Se pueden usar rutas absolutas. Los perfiles de prueba, respaldos y resultados van fuera de Git.

Importante: el Python embebido limita `sys.path` con su archivo `._pth`, así que `unittest` importa `desktop` desde el paquete compilado y no desde `work/codigo`. Recompila, o copia `desktop/server.py` al paquete, antes de ejecutar las pruebas unitarias.

- `funciones.cjs`: necesita Internet; usa solo Pepper&Carrot. Cubre biblioteca, categorías, progreso, historial, marcadores, ajustes, ajustes del motor, actualización de la biblioteca, persistencia, descarga fallida sin red y desinstalar y reinstalar una extensión.
- `serie-local.cjs`: con `HONDANA_TEST_SERIES=<carpeta de CBZ>`, importa la carpeta como una serie en un perfil temporal y comprueba que Suwayomi vea un solo título con todos sus capítulos numerados. Deja el perfil en `work/pruebas/serie-*`, que ocupa lo mismo que la carpeta.
- `caratulas.cjs`: con `HONDANA_TEST_EXTENSIONS=<paquetes>`, instala esas extensiones en un perfil temporal y mide cada carátula (de una en una, en paralelo y desde la caché). Necesita Internet y escribe un JSON en `HONDANA_TEST_REPORT`. Los `fetch failed` en paralelo vienen de Node, que mantiene conexiones abiertas y llega al límite de 16 del puente; el navegador de la app usa como máximo 6.
- `biblioteca-grande.cjs`: sin Internet. Crea `HONDANA_TEST_TITLES` series locales (230 por defecto), las añade a la biblioteca y comprueba que llegan todas por bloques, sin repetidos, y que el historial pagina (60 + resto). Con 1000 series la fuente local del motor supera el tiempo de espera.
- `respaldos.cjs`: sin Internet. Guarda un respaldo en una carpeta registrada como lo hace la ventana, borra título y progreso, valida y restaura el archivo, comprueba la copia previa, restaura una copia guardada por nombre, verifica que no quede la categoría «Default» duplicada y prueba los ajustes de respaldo automático.
- `exportar.cjs`: sin Internet. Importa dos capítulos, rechaza una ruta enviada por la página, registra una carpeta por la entrada privada del puente (como hace la ventana), exporta y revisa los CBZ, y cambia y restaura una portada.
- `test_exportar.py`: exportador con motor simulado (nombres seguros, ComicInfo, saltos y errores por capítulo).
- `test_puente.py`: validación de ids, listas, metadatos por título, límite de ajustes y mapeo de errores.
- `modos-lector.cjs`: recorrido por fuente local, ficha y lector. Cubre der→izq, doble página, webtoon, historial, tema claro, Origin ajeno (404), id fuera de rango (400) y cierre limpio.
- `ajustes-por-serie.cjs`: ajustes propios por título, persistencia y vuelta a los generales, salto de capítulos filtrados y distribuciones de zonas de toque.
- `recorte-bordes.cjs`: recorte de márgenes blancos y negros en modo paginado, páginas en blanco y a sangre sin tocar y webtoon recortado solo por los lados.
- `sesion-larga.cjs`: saltos en una tira de 40 páginas. Comprueba que el documento no acumule más de 8 imágenes.
- `medir-ventana.cjs`: ventana nativa por CDP. Mide arranque, primera página, cuadros, memoria, importación CBZ y cierre.
- `remoto.cjs`: necesita Internet. Cubre extensiones, búsqueda, lectura autorizada, descarga, lectura sin red y recuperación de la cola.

~~~powershell
$env:HONDANA_TEST_PACKAGE = 'E:\ruta\al\portatil'
$env:HONDANA_TEST_SCRATCH = 'E:\ruta\a\datos-de-prueba'
$env:TEMP = $env:HONDANA_TEST_SCRATCH
$env:TMP = $env:HONDANA_TEST_SCRATCH
npm.cmd --prefix tests ci

& "$env:HONDANA_TEST_PACKAGE\python\python.exe" -X utf8 -B -m unittest discover -s tests -v
node tests/ciclo-motor.cjs
node tests/recorte-bordes.cjs
node tests/ajustes-por-serie.cjs
node tests/modos-lector.cjs
node tests/medir-ventana.cjs
node tests/sesion-larga.cjs
node tests/remoto.cjs
~~~

Los ensayos de navegador usan Edge instalado. `HONDANA_TEST_BROWSER` permite indicar otro ejecutable Chromium. La sesión larga dura cinco minutos por defecto. Para ampliar la duración, usar `HONDANA_TEST_LONG_MINUTES`. Medir rendimiento con la ventana nativa en una ejecución separada. El archivo `mediciones.json` y la captura quedan en el perfil de prueba. Los resultados de la prueba remota dependen de disponibilidad y capacidades de fuentes externas.

`ciclo-motor.cjs` corta una subida local y luego simula la caída del Java iniciado dentro de la prueba. Valida PID, parentesco y ruta antes de finalizar ese proceso. `remoto.cjs` instala extensiones en un perfil nuevo. Lee el capítulo con licencia de Pepper&Carrot y reinicia con un proxy inaccesible solo para el motor de prueba. El capítulo descargado se comprueba por SHA-256 y se usa un capítulo sin descargar como control. Ni la configuración de red del sistema ni la biblioteca personal se usan para la prueba.

Para verificar el motor directo en Windows, seguir `docs/PRUEBA_SUWAYOMI.md`.
