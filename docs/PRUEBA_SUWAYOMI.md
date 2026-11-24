# Prueba de integración con Suwayomi en Windows

Esta prueba de la fase v0.1.0 arranca el motor y consulta su API con contenido generado. Los datos de cada ejecución se guardan en una carpeta nueva fuera del repositorio. Python es una herramienta de prueba. El stack del cliente de escritorio sigue en evaluación.

## Runtime de prueba

- Paquete oficial para Windows x64 de [Suwayomi Server v2.4.2373](https://github.com/Suwayomi/Suwayomi-Server/releases/tag/v2.4.2373), con su runtime Java incluido.
- SHA-256 del ZIP **a8f1c7cf45ca3666afc2e8a06c7f4a968e07cee7d668e8be7cf194273a672a15**. Compararlo con los [checksums de la versión](https://github.com/Suwayomi/Suwayomi-Server/releases/download/v2.4.2373/Checksums.sha256) antes de extraerlo.
- SHA-256 del JAR incluido **dd05d523cc785b7acf90c9feac0bc84c53d5fb3af5ab2a33653646e2076e5217**.
- Windows 10 x64 y Python 3.11 o posterior. Extraer el ZIP en `work/runtime`, junto a `work/codigo`. El script usa `bin/Suwayomi-Server.jar` y `jre/bin/java.exe`, sin ejecutar el lanzador de Suwayomi.

Desde `work/codigo`:

```powershell
python .\tools\verify_suwayomi.py --bundle ..\runtime\Suwayomi-Server-v2.4.2373-windows-x64 --scratch ..\pruebas
```

## Contrato que se comprueba

1. El motor arranca y responde con la versión esperada en `POST /api/graphql`. El puerto pertenece al proceso lanzado y escucha solo en `127.0.0.1`.
2. `fetchSourceManga` encuentra el título generado en [Local source](https://github.com/Suwayomi/Suwayomi-Server/blob/v2.4.2373/docs/Local-Source.md). `fetchMangaAndChapters` recupera un capítulo. `fetchChapterPages` proporciona sus rutas locales.
3. Las tres imágenes devueltas por HTTP coinciden en cantidad, contenido y orden, mediante SHA-256.
4. El cierre normal pasa por el [manejador de cierre de Suwayomi](https://github.com/Suwayomi/Suwayomi-Server/blob/v2.4.2373/server/src/main/kotlin/suwayomi/tachidesk/server/JavalinSetup.kt). La prueba envía la señal a la consola privada del proceso, comprueba el registro de Javalin y verifica que el proceso terminó y el puerto se liberó. El cierre forzado de emergencia del proceso de prueba produce un resultado fallido.

La prueba desactiva la WebUI, CEF, la bandeja y las tareas programadas de actualización de biblioteca y respaldo. Las imágenes se generan en el momento. La verificación de una extensión y fuente remota autorizadas, la lectura en la interfaz provisional y las pruebas del notebook corresponden al resto de v0.1.0.

## Keiyoushi

Keiyoushi publica la [página del catálogo](https://keiyoushi.github.io/extensions/) y el [índice de la tienda](https://github.com/keiyoushi/extensions/raw/repo/index.pb) para clientes compatibles. En una ejecución separada con datos desechables, Suwayomi v2.4.2373 aceptó ese índice por GraphQL como la tienda Keiyoushi en formato vigente. La prueba no instaló extensiones ni consultó una fuente de manga externa. El catálogo queda como opción para configurar manualmente en el futuro.

## Verificación en Windows 10

El flujo local se repitió en Windows 10 Pro x64 (compilación 19045) con Azul Zulu OpenJDK 25.0.5.1. Con una base de prueba nueva, las dos ejecuciones consecutivas tardaron 6,34 y 7,54 segundos hasta que GraphQL respondió. Ambas devolvieron las tres páginas en orden y cerraron el proceso y su puerto. La prueba con el catálogo reconoció Keiyoushi en una tercera ejecución. También se verificó el rechazo de un puerto ocupado, preservando el oyente original, y de una carpeta de datos dentro de Git.
