# Avisos de terceros

El portátil usa componentes externos sin bifurcar el motor. Los binarios descargados, perfiles y compilaciones se conservan fuera de Git. Las versiones, URLs y SHA-256 están en `tools/windows-dependencies.json` y el portátil los registra en `build-info.json`.

| Proyecto | Relación con Yomu-Mihon | Licencia y atribución |
| --- | --- | --- |
| [Mihon](https://github.com/mihonapp/mihon) | Referencia para la experiencia de lectura | [Apache-2.0](https://github.com/mihonapp/mihon#license). Javier Tomás (2015) y Mihon Open Source Project (2024). |
| [Tachiyomi](https://github.com/tachiyomiarchive/tachiyomi) | Referencia histórica | [Apache-2.0, según el aviso conservado en el archivo histórico](https://github.com/tachiyomiorg-archive/tachiyomi#license). Javier Tomás (2015). El enlace indicado para el repositorio devuelve 404. |
| [Suwayomi Server v2.4.2373](https://github.com/Suwayomi/Suwayomi-Server/tree/v2.4.2373) | Motor local empaquetado | [MPL-2.0](https://github.com/Suwayomi/Suwayomi-Server/blob/v2.4.2373/LICENSE). Atribución a los colaboradores del proyecto. Su [documentación](https://github.com/Suwayomi/Suwayomi-Server#credit) identifica componentes bajo Apache-2.0. |
| [CPython 3.14.4](https://www.python.org/downloads/release/python-3144/) | Distribución embebida x64 de Python Software Foundation y contribuyentes | Avisos de Python y componentes del paquete en `python/LICENSE.txt`. |
| [Pillow 13.0.0](https://pypi.org/project/Pillow/13.0.0/) | Validación de imágenes. Fredrik Lundh, Jeffrey «Alex» Clark y contribuyentes | Licencia MIT-CMU, según el aviso incluido, y avisos de bibliotecas incorporadas en `python/pillow-13.0.0.dist-info/licenses/LICENSE`. |
| [Microsoft WebView2 SDK 1.0.4370.26](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4370.26) | Ensamblados .NET y cargador x64 de Microsoft | Se conserva la licencia del paquete en `LICENSE-WebView2.txt`. El runtime WebView2 es el instalado en Windows. |
| [Eclipse Compiler for Java 3.40.0](https://central.sonatype.com/artifact/org.eclipse.jdt/ecj/3.40.0) | Herramienta de compilación de Eclipse, fuera de la entrega | EPL-2.0 y avisos del JAR del compilador. |
| [Playwright Core 1.55.0](https://www.npmjs.com/package/playwright-core/v/1.55.0) | Dependencia de pruebas, fuera de la entrega | Apache-2.0. Los navegadores usados en las pruebas proceden del entorno. |

El [paquete Windows x64 de Suwayomi Server v2.4.2373](https://github.com/Suwayomi/Suwayomi-Server/releases/tag/v2.4.2373) contiene el runtime Azul Zulu OpenJDK 25.0.5.1. Su directorio `jre/legal` conserva los avisos, incluidos GPL v2 y la excepción Classpath donde corresponde. La [prueba de integración](docs/PRUEBA_SUWAYOMI.md) documenta la procedencia y el SHA-256 del paquete.

Yomu-Mihon conserva [MPL-2.0](LICENSE) para su código propio. Suwayomi puede descargar JCEF y JetBrains Runtime a un perfil local al usar ciertas extensiones. No se incluyen en el portátil. Las extensiones se instalan por elección del usuario. Para redistribuir, revisar el inventario de dependencias del JAR, las licencias de cada extensión incluida y la disponibilidad del código fuente cubierto, según corresponda.
