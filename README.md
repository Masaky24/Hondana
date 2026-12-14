# Hondana

Lector de manga de escritorio para Windows 10/11 x64, pensado para leer cómodo en PC con una biblioteca y un lector al estilo de las apps de manga de Android. Es compatible con los respaldos `.tachibk` de Mihon y Tachiyomi y usa [Suwayomi Server](https://github.com/Suwayomi/Suwayomi-Server) como motor local.

> **Proyecto independiente y no oficial.** Hondana no está afiliado a Mihon, Tachiyomi ni Suwayomi, ni respaldado por ellos. No usa su código de interfaz ni su marca. No aloja contenido ni trae fuentes o extensiones: cada usuario elige qué instalar y es responsable de usar fuentes autorizadas.

## Qué hace

- Biblioteca con categorías, filtros de tres estados, insignias y actualización por categoría.
- Lector con modos paginado (izquierda a derecha y derecha a izquierda), vertical, webtoon y doble página. Los controles se ocultan solos y el capítulo siguiente se precarga.
- Novedades, historial y descargas con cola reordenable.
- Importar CBZ o una carpeta de capítulos como una serie. Exportar capítulos a CBZ con `ComicInfo.xml`.
- Respaldos `.tachibk` manuales y automáticos. Restaura respaldos de Mihon y Tachiyomi.
- Portadas propias, que viajan dentro del respaldo.
- Verificación manual de fuentes con Cloudflare en el navegador integrado del motor.

## Descargar e instalar

**La forma fácil (recomendada):**

1. Entra en [la última versión](../../releases/latest) y descarga **`Hondana-<versión>-instalador.exe`**.
2. Ábrelo y pulsa *Siguiente* hasta terminar. No pide permisos de administrador.
3. Abre Hondana desde el menú Inicio o el escritorio.

Windows puede mostrar «Windows protegió su PC» porque el instalador no tiene firma de pago. Pulsa *Más información* → *Ejecutar de todas formas*. Si prefieres comprobarlo, cada archivo trae su suma SHA-256.

**Versión portable (sin instalar):** descarga `Hondana-<versión>-windows-x64.zip`, descomprímelo donde quieras y abre `Hondana.exe`.

**Primeros pasos.** En **Explorar → Extensiones**, agrega el repositorio de extensiones que uses e instala tus fuentes. También puedes importar CBZ o carpetas de capítulos, o restaurar un respaldo de Mihon en **Más → Datos y respaldos**.

Requisitos: Windows 10 u 11 de 64 bits y el runtime de WebView2 (Windows ya lo trae). No necesita instalar Java ni Python: van dentro del paquete.

**Dónde se guardan tus datos.** En `%LOCALAPPDATA%\Hondana\datos`. Desinstalar no los borra. Si mueves la carpeta del programa, Hondana sigue usando la misma biblioteca. Para un uso **portable** (en un pendrive, por ejemplo), crea una carpeta `datos` junto a `Hondana.exe` y la biblioteca quedará ahí. Para otra ruta, define la variable de entorno `HONDANA_DATA_DIR`.

**Actualizar.** Ejecuta el instalador de la versión nueva (o reemplaza la carpeta, si usas la portable). Tu biblioteca no se toca. Antes de actualizar conviene crear un respaldo en **Más → Datos y respaldos**.

El historial de cambios por versión está en [CHANGELOG.md](CHANGELOG.md).

## Desarrollo

- [Uso del cliente](docs/CLIENTE_PROVISIONAL.md)
- [Especificación inicial](docs/ESPECIFICACION.md)
- [Prueba de integración con Suwayomi en Windows](docs/PRUEBA_SUWAYOMI.md)
- [Compilación reproducible del paquete](docs/COMPILACION.md)
- [Pruebas de regresión](tests/README.md)

## Créditos y licencias

- [Mihon](https://github.com/mihonapp/mihon) y [Tachiyomi](https://github.com/tachiyomiorg-archive/tachiyomi) (Apache-2.0) inspiran la experiencia de lectura y definen el formato de respaldo. «Mihon» y «Tachiyomi» son nombres de sus respectivos proyectos. Aquí se usan solo para describir la compatibilidad.
- [Suwayomi Server](https://github.com/Suwayomi/Suwayomi-Server) (MPL-2.0) es el motor local que va en el paquete sin modificar.

El código de Hondana usa la [Mozilla Public License 2.0](LICENSE). Las atribuciones y licencias de terceros están en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
