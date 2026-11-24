# Avisos de terceros

La prueba de integración usa el paquete oficial de Suwayomi Server como dependencia externa local. El repositorio contiene el código de la prueba y sus documentos. Los binarios de terceros se mantienen en el directorio de trabajo.

| Proyecto | Relación con Yomu-Mihon | Licencia y atribución |
| --- | --- | --- |
| [Mihon](https://github.com/mihonapp/mihon) | Referencia para la experiencia de lectura | [Apache-2.0](https://github.com/mihonapp/mihon#license). Javier Tomás (2015) y Mihon Open Source Project (2024). |
| [Tachiyomi](https://github.com/tachiyomiarchive/tachiyomi) | Referencia histórica | [Apache-2.0, según el aviso conservado en el archivo histórico](https://github.com/tachiyomiorg-archive/tachiyomi#license). Javier Tomás (2015). El enlace indicado para el repositorio devuelve 404. |
| [Suwayomi Server](https://github.com/Suwayomi/Suwayomi-Server) | Motor local usado en la prueba de integración | [MPL-2.0](https://github.com/Suwayomi/Suwayomi-Server/blob/v2.4.2373/LICENSE). Atribución a los colaboradores del proyecto Suwayomi. Su [documentación](https://github.com/Suwayomi/Suwayomi-Server#credit) identifica también componentes de su propio repositorio bajo Apache-2.0. |

El [paquete Windows x64 de Suwayomi Server v2.4.2373](https://github.com/Suwayomi/Suwayomi-Server/releases/tag/v2.4.2373) contiene el runtime Azul Zulu OpenJDK 25.0.5.1. Su directorio `jre/legal` conserva los avisos, incluidos GPL v2 y la excepción Classpath donde corresponde. La [prueba de integración](docs/PRUEBA_SUWAYOMI.md) documenta la procedencia y el SHA-256 del paquete.

Yomu-Mihon adopta [MPL-2.0](LICENSE) para su trabajo propio, siguiendo la licencia principal del motor previsto. Las licencias de terceros se aplican al material de sus respectivos proyectos. Si se incorpora o distribuye material de terceros, se actualizarán estas atribuciones según los componentes y las versiones utilizados.
