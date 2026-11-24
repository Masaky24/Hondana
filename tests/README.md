# Pruebas de v0.1

Ejecutar con una compilación portable creada por `tools/build-windows.ps1`. Se pueden usar rutas absolutas. Los perfiles de prueba, respaldos y resultados van fuera de Git.

~~~powershell
$env:YOMU_TEST_PACKAGE = 'E:\ruta\al\portatil'
$env:YOMU_TEST_SCRATCH = 'E:\ruta\a\datos-de-prueba'
$env:TEMP = $env:YOMU_TEST_SCRATCH
$env:TMP = $env:YOMU_TEST_SCRATCH
npm.cmd --prefix tests ci

& "$env:YOMU_TEST_PACKAGE\python\python.exe" -X utf8 -B -m unittest discover -s tests -v
node tests/ciclo-motor.cjs
node tests/modos-lector.cjs
node tests/medir-ventana.cjs
node tests/sesion-larga.cjs
node tests/remoto.cjs
~~~

Los ensayos de navegador usan Edge instalado. `YOMU_TEST_BROWSER` permite indicar otro ejecutable Chromium. La sesión larga dura cinco minutos por defecto. Para ampliar la duración, usar `YOMU_TEST_LONG_MINUTES`. Medir rendimiento con la ventana nativa en una ejecución separada. El archivo `mediciones.json` y la captura quedan en el perfil de prueba. Los resultados de la prueba remota dependen de disponibilidad y capacidades de fuentes externas.

`ciclo-motor.cjs` corta una subida local y luego simula la caída del Java iniciado dentro de la prueba. Valida PID, parentesco y ruta antes de finalizar ese proceso. `remoto.cjs` instala extensiones en un perfil nuevo. Lee el capítulo con licencia de Pepper&Carrot y reinicia con un proxy inaccesible solo para el motor de prueba. El capítulo descargado se comprueba por SHA-256 y se usa un capítulo sin descargar como control. Ni la configuración de red del sistema ni la biblioteca personal se usan para la prueba.

Para verificar el motor directo en Windows, seguir `docs/PRUEBA_SUWAYOMI.md`.
