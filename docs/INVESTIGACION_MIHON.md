# Hondana — Investigación comparativa y propuesta de mejoras

**Plataforma objetivo:** Windows 10 x64.  
**Referencia:** repositorio público de [Mihon, rama `main`](https://github.com/mihonapp/mihon/tree/main).  
**Motor analizado:** Suwayomi Server v2.4.2373, revisión 2373.  
**Alcance:** investigación y recomendaciones, sin implementación.

He revisado los cinco archivos solicitados, el código público disponible de Mihon, su documentación oficial y las clases GraphQL del propio `Suwayomi-Server.jar` incluido en la entrega de Hondana.

No he modificado archivos, clonado repositorios, iniciado el servidor ni utilizado la biblioteca personal.

## 1. Conclusión general

**Hondana ya tiene una base considerablemente más completa de lo que su denominación de cliente provisional sugiere.** El principal problema actual es que varias capacidades del motor todavía no están aprovechadas por la interfaz.

La prioridad debería ser conseguir que resulte fiable como lector personal de uso diario, incluso con una biblioteca grande, muchos capítulos descargados y sesiones prolongadas de lectura.

Mis principales recomendaciones son:

1. Eliminar los límites que pueden inutilizar la biblioteca, las descargas y el historial.
2. Incorporar respaldos y restauración.
3. Mejorar la navegación y personalización del lector.
4. Aprovechar las capacidades de actualización y descarga que Suwayomi ya ofrece.
5. Adaptar la experiencia a un escritorio con teclado, ratón y varios monitores.
6. Incorporar migración y rastreadores una vez estabilizadas las funciones anteriores.

**Mantendría íntegramente la arquitectura actual.** C# WinForms, WebView2, Python y Suwayomi permiten implementar estas mejoras sin sustituir ninguno de sus componentes.

---

# 2. Comparación funcional

## 2.1. Resumen de cobertura

| Funcionalidad | Mihon | Hondana actual | Estado |
|---|---|---|---|
| Biblioteca por categorías | Sí | Sí | 🟢 |
| Ordenamiento de biblioteca | Amplio | 6 criterios | 🟡 |
| Filtros de inclusión y exclusión | Sí | Parcial | 🟡 |
| Actualización automática | Sí | Sí, con el motor activo | 🟡 |
| Restricciones inteligentes | Sí | Tres restricciones principales | 🟡 |
| Actualización por categoría | Sí | No expuesta | 🔴 |
| Cinco modos de lectura | Sí | Sí | 🟢 |
| Doble página | Sí | Sí, con portada independiente opcional | 🟢 |
| Zonas de navegación personalizables | Sí | Parcial | 🟡 |
| Recorte automático de márgenes | Sí | No | 🔴 |
| Precarga de páginas | Sí | Sí | 🟢 |
| Precarga del capítulo siguiente | Sí | No identificada | 🔴 |
| Transiciones entre capítulos | Sí | Sí, con aviso de saltos | 🟢 |
| Preferencias por serie | Sí | Parcial | 🟡 |
| Cola de descargas | Sí | Sí | 🟢 |
| Reordenamiento de cola | Sí | No expuesto | 🔴 |
| Descarga automática | Sí | Sí | 🟢 |
| Borrado automático tras leer | Sí | No | 🔴 |
| Historial | Sí | Sí, limitado | 🟡 |
| Novedades | Sí | Sí, limitado | 🟡 |
| Respaldos y restauración | Sí | No | 🔴 |
| Migración entre fuentes | Sí | No | 🔴 |
| Rastreadores | Sí | No | 🔴 |
| Búsqueda global | Sí | Sí | 🟢 |
| Filtros específicos de fuentes | Sí | No | 🔴 |
| Importación de series locales | Sí | Sí, mediante carpetas y CBZ/ZIP | 🟢 |
| Atajos de teclado de escritorio | Adaptados a Android | Amplia cobertura | 🟢 |

🟢 Función principal disponible.  
🟡 Disponible con diferencias importantes.  
🔴 Ausente en el cliente actual.

Estos estados reflejan cobertura funcional identificada mediante revisión estática. No representan resultados de pruebas de rendimiento o estabilidad.

---

## 2.2. Biblioteca

### Cómo funciona Mihon

Mihon permite organizar los títulos mediante categorías, aplicar criterios de ordenamiento y combinar filtros de tres estados.

Un filtro puede:

- Ignorar una característica.
- Mostrar solamente los títulos que la cumplen.
- Excluir los títulos que la cumplen.

Esto permite consultas como mostrar únicamente series empezadas, con capítulos pendientes, que todavía no estén completadas y que tengan contenido descargado.

También contempla filtros relacionados con marcadores, rastreadores y preferencias de actualización.

Su actualización inteligente considera, entre otras condiciones:

- Series con capítulos pendientes.
- Series que todavía no se han empezado.
- Series completadas.
- Series cuya siguiente publicación todavía no se espera.
- Categorías incluidas y excluidas.
- Condiciones de conectividad y alimentación del dispositivo.

Fuentes: [LibraryPreferences.kt](https://github.com/mihonapp/mihon/blob/main/domain/src/main/java/tachiyomi/domain/library/service/LibraryPreferences.kt), [LibraryUpdateWorker.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/data/library/LibraryUpdateWorker.kt) y [documentación de biblioteca](https://mihon.app/docs/faq/library).

### Situación de Hondana

La base ya existe.

En `desktop/ui/app.js:418-542` encontré los siguientes criterios de ordenamiento:

- Alfabético.
- Última lectura.
- Último capítulo nuevo.
- Capítulos pendientes.
- Total de capítulos.
- Fecha de incorporación.

Los filtros actuales cubren títulos pendientes, descargados, empezados y completados. Son booleanos y carecen de exclusión individual.

En `desktop/server.py:609-616` ya se exponen ajustes de actualización automática y restricciones para series completadas, sin empezar y con capítulos pendientes.

La principal oportunidad consiste en ampliar las capacidades existentes de filtrado y aprovechar las restricciones adicionales del motor.

---

## 2.3. Lector

### Cómo funciona Mihon

Su lector contempla cinco modos principales de lectura y una cantidad considerable de opciones específicas para cada modalidad.

Entre ellas destacan:

- Diferentes distribuciones de zonas de navegación.
- Inversión horizontal y vertical de dichas zonas.
- Visualización orientativa de las zonas.
- Recorte automático de bordes.
- Tratamiento especial de páginas panorámicas.
- División y rotación de páginas anchas.
- Distintos ajustes de escala.
- Posición inicial del zoom.
- Control de transiciones.
- Omisión de capítulos leídos, filtrados o duplicados.
- Precarga progresiva de páginas y del próximo capítulo.

El cargador de páginas administra las solicitudes conforme avanza la lectura, mientras que el controlador del lector gestiona los capítulos vecinos y determinadas acciones posteriores a la lectura.

Fuentes: [ReaderViewModel.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/ui/reader/ReaderViewModel.kt), [HttpPageLoader.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/ui/reader/loader/HttpPageLoader.kt) y [guía oficial del lector](https://mihon.app/docs/guides/reader-settings).

### Situación de Hondana

Es una de las partes más avanzadas del proyecto.

En `desktop/ui/reader.js` ya existen:

- Los cinco modos de lectura.
- Doble página.
- Portada individual opcional.
- Zoom.
- Pantalla completa.
- Precarga configurable.
- Liberación de imágenes lejanas.
- Marcadores.
- Transiciones entre capítulos.
- Avisos cuando existe una discontinuidad.
- Navegación mediante teclado y ratón.
- Guardado automático del progreso.

La implementación actual también tiene más posibilidades de navegación de las que describe `CLIENTE_PROVISIONAL.md`.

En `reader.js:773-788` se utilizan zonas laterales para los modos horizontales y una distribución en forma de L para los modos verticales. Además, se pueden invertir o desactivar.

Las diferencias principales son la falta de recorte de márgenes, la personalización limitada por serie, la ausencia de precarga del capítulo siguiente y el reducido control sobre la secuencia de capítulos.

---

## 2.4. Descargas

Mihon conserva la cola, permite pausarla y organiza las descargas teniendo en cuenta sus fuentes. Su implementación diferencia el paralelismo entre fuentes del paralelismo de páginas.

También dispone de políticas para eliminar capítulos después de leerlos, incluso conservando cierta distancia respecto al capítulo actual.

Fuentes: [Downloader.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/data/download/Downloader.kt) y [ReaderViewModel.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/ui/reader/ReaderViewModel.kt).

Hondana ya proporciona:

- Descarga individual y múltiple.
- Cola con progreso.
- Inicio y pausa.
- Eliminación de elementos de la cola.
- Visualización de errores e intentos.
- Capítulos almacenados agrupados por título.
- Descarga automática de novedades.
- Límite automático por título.

Las mejoras importantes son el control de prioridades, el almacenamiento y las políticas de conservación.

---

## 2.5. Historial y novedades

Mihon utiliza el historial para recuperar lecturas anteriores y contempla un modo privado. Su sección de novedades permite filtrar las actualizaciones encontradas.

También trata el historial como información que puede formar parte de un respaldo.

Fuentes: [preguntas frecuentes de biblioteca](https://mihon.app/docs/faq/library), [registro de cambios](https://mihon.app/changelogs/) y [respaldos](https://mihon.app/docs/guides/backups).

Hondana ya dispone de agrupación por fecha, búsqueda en el historial, reanudación y descarga directa desde novedades.

Sin embargo, encontré límites internos que afectan considerablemente a ambas secciones.

| Sección | Consulta actual | Resultado máximo mostrado |
|---|---:|---:|
| Historial | 400 capítulos | 150 series |
| Novedades | 400 capítulos | 250 capítulos |

Además, el historial conserva visualmente una entrada por serie dentro de los resultados recuperados.

Esto significa que leer muchos capítulos consecutivos de unas pocas series puede desplazar otras lecturas relevantes fuera del conjunto consultado.

Referencia local: `desktop/server.py:409-448`.

---

## 2.6. Respaldos, migración y rastreadores

Estas son las tres grandes capacidades de gestión de biblioteca que todavía faltan.

### Respaldos

Mihon permite crear y restaurar respaldos que incluyen información de biblioteca, categorías, capítulos, historial, seguimiento y determinadas preferencias.

Las imágenes descargadas necesitan un tratamiento independiente.

Fuente: [guía oficial de respaldos](https://mihon.app/docs/guides/backups).

### Migración

Permite sustituir la fuente de una serie conservando información seleccionada de la entrada anterior.

Los capítulos descargados no se trasladan automáticamente con la migración.

Fuente: [guía oficial de migración](https://mihon.app/docs/guides/source-migration).

### Rastreadores

Permiten asociar una serie de la biblioteca con una entrada de un servicio externo para mantener información de seguimiento y progreso.

Fuente: [guía oficial de rastreadores](https://mihon.app/docs/guides/tracking).

En los tres casos, Suwayomi dispone de capacidades aprovechables. La migración completa requiere una cantidad mayor de lógica propia.

---

# 3. Capacidades verificadas de Suwayomi 2.4.2373

Para evitar atribuir a la versión instalada funciones pertenecientes a versiones posteriores, inspeccioné directamente las clases compiladas de:

`Final/runtime/suwayomi/bin/Suwayomi-Server.jar`

Su manifiesto identifica la versión `v2.4.2373` y la revisión `r2373`.

Referencia pública: [Suwayomi Server v2.4.2373](https://github.com/Suwayomi/Suwayomi-Server/releases/tag/v2.4.2373).

| Área | Operaciones o campos identificados | Aprovechamiento actual |
|---|---|---|
| Biblioteca | `mangas`, `manga`, `categories` | Parcial |
| Paginación | `first`, `after`, `offset`, `last`, `before` | Insuficiente |
| Categorías | `updateCategory`, `updateMangaCategories`, `updateCategoryOrder` | Parcial |
| Actualización | `updateLibrary`, `libraryUpdateStatus` | Parcial |
| Restricciones de categorías | `includeInUpdate`, `includeInDownload` | Sin exponer |
| Preferencias generales | `settings`, `setSettings` | Parcial |
| Preferencias personalizadas | `setGlobalMeta`, `setMangaMeta` | Parcial |
| Capítulos | `chapters`, `updateChapter`, `updateChapters` | Sí |
| Páginas | `fetchChapterPages` | Sí |
| Descargas | `downloadStatus`, `enqueueChapterDownloads`, `dequeueChapterDownloads` | Sí |
| Prioridad de descargas | `reorderChapterDownload`, `reorderChapterDownloads` | Sin exponer |
| Borrado | `deleteDownloadedChapters` | Manual |
| Respaldos | `createBackup`, `validateBackup`, `restoreBackup`, `restoreStatus` | Sin exponer |
| Fuentes | `source`, `filters`, `fetchSourceManga` | Parcial |
| Rastreadores | `trackers`, `searchTracker`, `trackRecords`, `bindTrack`, `updateTrack` | Sin exponer |

**Importante:** he distinguido entre operaciones que ya utiliza el puente Python y operaciones identificadas mediante inspección estática del JAR. Estas últimas deben comprobarse mediante introspección GraphQL y pruebas sobre un perfil aislado antes de considerarlas integradas y funcionales.

---

# 4. Las 15 mejoras que priorizaría

La prioridad considera utilidad cotidiana, prevención de pérdida de información, esfuerzo y dependencia de otras funciones.

| Nº | Mejora | Prioridad | Esfuerzo | Riesgo | Soporte del motor |
|---:|---|---|---|---|---|
| 1 | Paginación y bibliotecas grandes | Crítica | Medio | Medio | Directo |
| 2 | Respaldos y restauración | Crítica | Medio | Alto | Directo |
| 3 | Filtros avanzados de biblioteca | Alta | Medio | Bajo | Parcial |
| 4 | Actualización inteligente por categorías | Alta | Medio | Medio | Parcial |
| 5 | Preferencias completas por serie | Alta | Bajo | Bajo | Directo |
| 6 | Recorte de márgenes y páginas panorámicas | Alta | Alto | Medio | Propio |
| 7 | Precarga inteligente y continuidad | Alta | Medio | Medio | Parcial |
| 8 | Navegación y selección de capítulos | Alta | Medio | Medio | Parcial |
| 9 | Cola avanzada de descargas | Alta | Medio | Medio | Directo |
| 10 | Gestión automática del almacenamiento | Alta | Medio | Alto | Parcial |
| 11 | Historial y novedades avanzados | Alta | Medio | Medio | Parcial |
| 12 | Búsqueda global y filtros de fuentes | Alta | Medio | Medio | Directo |
| 13 | Experiencia de escritorio y multimonitor | Alta | Alto | Medio | Propio |
| 14 | Migración entre fuentes | Media | Alto | Alto | Parcial |
| 15 | Rastreadores externos | Media | Alto | Medio | Directo |

---

## 1. Paginación y bibliotecas grandes

**Prioridad crítica · Esfuerzo medio · Riesgo medio**

### Referencia de Mihon

La biblioteca está concebida como una colección persistente sobre la que se aplican preferencias de visualización, filtros y ordenamiento.

Fuente: [LibraryPreferences.kt](https://github.com/mihonapp/mihon/blob/main/domain/src/main/java/tachiyomi/domain/library/service/LibraryPreferences.kt).

### Problema de Hondana

Actualmente se solicitan colecciones completas para la biblioteca y los capítulos descargados.

El propio traspaso reconoce que las respuestas grandes pueden superar los 2 MiB y provocar que la vista falle.

Referencias locales:

- `desktop/server.py:235-240`.
- `desktop/server.py:534-540`.
- `docs/TRASPASO.md`.
- `docs/CLIENTE_PROVISIONAL.md`.

### Adaptación propuesta para PC

- Obtener resultados en bloques de 100 a 200 elementos.
- Renderizar únicamente las portadas visibles y un margen adicional.
- Mantener la posición de desplazamiento al regresar de una ficha.
- Permitir selección múltiple con Ctrl y Mayús.
- Incorporar vista de tabla para bibliotecas grandes.
- Conservar los filtros al cambiar de sección.
- Permitir desplazamiento mediante Inicio, Fin, Av Pág y Re Pág.

### Suwayomi

Consultas aprovechables:

- `mangas`
- `chapters`
- `categories`

Las clases del motor contemplan argumentos de paginación como `first`, `after` y `offset`.

### Riesgo principal

Aplicar filtros únicamente sobre la página cargada produciría resultados incompletos. El filtrado y ordenamiento deben representar el conjunto completo.

**Esta sería mi primera intervención en el proyecto.**

---

## 2. Respaldos y restauración

**Prioridad crítica · Esfuerzo medio · Riesgo alto**

### Referencia de Mihon

Permite respaldos manuales y automáticos, restauración y selección de determinados grupos de datos.

Fuente: [Backups](https://mihon.app/docs/guides/backups).

### Qué falta

Hondana mantiene los datos fuera de la entrega, lo cual facilita actualizar el programa, pero todavía no ofrece un sistema de recuperación accesible al usuario.

### Adaptación propuesta para PC

Crear una sección de ajustes denominada **Datos y respaldos**.

Incluir:

- Crear respaldo ahora.
- Restaurar desde archivo.
- Elegir carpeta mediante el selector nativo de Windows.
- Programar respaldos.
- Conservar las últimas copias.
- Mostrar fecha, tamaño y resultado del último respaldo.
- Abrir la carpeta correspondiente.
- Crear una copia preventiva antes de restaurar.

Separaría tres conjuntos de información:

| Conjunto | Contenido |
|---|---|
| Biblioteca | Series, categorías, progreso, marcadores e historial |
| Configuración de Hondana | Preferencias de lector, interfaz y organización |
| Contenido local | CBZ, ZIP, importaciones y descargas |

### Suwayomi

Operaciones identificadas:

- `createBackup`
- `validateBackup`
- `restoreBackup`
- `restoreStatus`
- `setSettings`

Campos adicionales:

- `backupInterval`
- `backupTime`
- `backupTTL`
- `autoBackupIncludeManga`
- `autoBackupIncludeCategories`
- `autoBackupIncludeChapters`
- `autoBackupIncludeHistory`
- `autoBackupIncludeTracking`
- `autoBackupIncludeClientData`

### Riesgo principal

Una restauración puede introducir duplicados, reemplazar preferencias o dejar referencias a fuentes no instaladas.

También debe verificarse con archivos de prueba la compatibilidad real con respaldos de distintas versiones de Mihon. No asumiría compatibilidad completa entre sus formatos.

---

## 3. Filtros avanzados y organización de biblioteca

**Prioridad alta · Esfuerzo medio · Riesgo bajo**

### Referencia de Mihon

Utiliza filtros de tres estados y contempla características como descargas, lectura iniciada, marcadores, finalización y seguimiento.

Fuente: [LibraryPreferences.kt](https://github.com/mihonapp/mihon/blob/main/domain/src/main/java/tachiyomi/domain/library/service/LibraryPreferences.kt).

### Qué falta

Hondana dispone de cuatro filtros booleanos. Tampoco resulta fácil construir una vista que excluya varias características simultáneamente.

### Adaptación propuesta para PC

Incorporar un panel lateral plegable con filtros combinables.

| Filtro | Opciones |
|---|---|
| Lectura | Sin empezar, empezado, al día |
| Pendientes | Con pendientes, sin pendientes |
| Descargas | Con descargas, sin descargas |
| Estado | En publicación, completado, pausado, cancelado |
| Marcadores | Con marcadores, sin marcadores |
| Fuente | Una o varias fuentes |
| Categorías | Inclusión y exclusión |
| Seguimiento | Vinculado o sin vincular |

También incorporaría vistas guardadas, por ejemplo:

- Para continuar.
- Disponibles sin conexión.
- Terminados pendientes de leer.
- Sin actualizar recientemente.
- Series con marcadores.

Atajos propuestos:

- `Ctrl + F` para buscar.
- `Ctrl + Mayús + F` para abrir los filtros.
- `Esc` para cerrar el panel.

### Suwayomi

- `mangas`
- `categories`
- `trackRecords`
- `setGlobalMeta`

El tipo de manga incluye campos aprovechables como `bookmarkCount`, `unreadCount` y `downloadCount`.

Las vistas guardadas y la interacción pertenecen al cliente.

### Riesgo principal

Confundir una serie editorialmente completada con una serie que el usuario ya terminó de leer. Deben ser estados independientes.

---

## 4. Actualización inteligente por categorías

**Prioridad alta · Esfuerzo medio · Riesgo medio**

### Referencia de Mihon

Puede excluir categorías, omitir determinadas series y considerar la frecuencia de publicación esperada.

Fuentes: [LibraryUpdateWorker.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/data/library/LibraryUpdateWorker.kt) y [Library FAQ](https://mihon.app/docs/faq/library).

### Qué falta

Hondana ya permite configurar intervalos y tres exclusiones principales. Sin embargo, `update_library()` envía actualmente una entrada vacía a `updateLibrary`.

### Adaptación propuesta para PC

Al pulsar el botón de actualización ofrecería:

- Actualizar toda la biblioteca.
- Actualizar la categoría actual.
- Actualizar los títulos seleccionados.
- Actualizar solamente las series activas.
- Consultar el resultado de la última actualización.

El informe debería distinguir:

- Series revisadas.
- Capítulos encontrados.
- Series omitidas y motivo.
- Fuentes con errores.
- Hora de finalización.

Para Windows añadiría opciones relacionadas con conexiones de uso medido, suspensión del equipo y ejecución al iniciar Hondana.

No mantendría el servidor funcionando permanentemente en segundo plano sin que el usuario lo haya elegido.

### Suwayomi

- `updateLibrary`, cuyo tipo de entrada incluye `categories`.
- `libraryUpdateStatus`.
- `updateCategory`.
- `setSettings`.

Campos disponibles:

- `includeInUpdate`
- `includeInDownload`
- `globalUpdateInterval`
- `excludeCompleted`
- `excludeNotStarted`
- `excludeEntryWithUnreadChapters`

La predicción de publicaciones y algunas restricciones de Windows necesitarían lógica propia.

### Riesgo principal

Generar solicitudes innecesarias a las fuentes o actualizar repetidamente los mismos títulos.

---

## 5. Preferencias completas por serie

**Prioridad alta · Esfuerzo bajo · Riesgo bajo**

### Referencia de Mihon

El lector utiliza información de la serie y preferencias generales para determinar su comportamiento.

Fuentes: [ReaderViewModel.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/ui/reader/ReaderViewModel.kt) y [Reader settings](https://mihon.app/docs/guides/reader-settings).

### Qué falta

En `app.js:666-677`, Hondana recupera `yomu.lector` y conserva el modo de lectura. Al modificarlo, guarda un objeto que contiene únicamente ese modo.

Las demás preferencias del lector siguen siendo generales.

### Adaptación propuesta para PC

Cada serie debería poder recordar:

- Modo de lectura.
- Dirección.
- Doble página.
- Portada independiente.
- Ajuste al ancho o al alto.
- Ancho máximo del contenido.
- Recorte automático.
- Color de fondo.
- Tratamiento de páginas panorámicas.
- Zonas de navegación.
- Comportamiento entre capítulos.

Ejemplo práctico:

| Tipo de obra | Configuración recordada |
|---|---|
| Manga japonés | Derecha a izquierda y doble página |
| Manhwa | Webtoon y ancho limitado |
| Cómic occidental | Izquierda a derecha |
| Manga escaneado | Recorte automático de márgenes |
| Novela gráfica | Página individual ajustada al alto |

El panel tendría dos acciones claras: aplicar a esta serie y convertir en predeterminado.

### Suwayomi

- `setMangaMeta`
- `setGlobalMeta`
- `manga.meta`

Ya existe la infraestructura necesaria.

### Riesgo principal

Sobrescribir preferencias antiguas al guardar un solo campo. Los cambios deben combinarse con la configuración existente y admitir valores heredados.

Es una de las mejoras con mejor relación entre esfuerzo y utilidad.

---

## 6. Recorte automático de márgenes y páginas panorámicas

**Prioridad alta · Esfuerzo alto · Riesgo medio**

### Referencia de Mihon

Ofrece recorte de bordes, división de páginas anchas, rotación, escala y posicionamiento inicial del zoom.

Fuente: [Reader settings](https://mihon.app/docs/guides/reader-settings).

### Qué falta

Hondana administra el tamaño de las páginas, pero no encontré procesamiento para distinguir los márgenes vacíos del contenido real.

### Adaptación propuesta para PC

Implementar tres posibilidades de recorte:

- Desactivado.
- Conservador.
- Amplio.

El procesamiento debería:

1. Examinar una representación reducida de la imagen.
2. Detectar bordes suficientemente uniformes.
3. Mantener un margen de seguridad.
4. Aplicar el recorte solamente durante la visualización.
5. Conservar intacto el archivo original.

Para páginas panorámicas permitiría:

- Mostrar la ilustración completa.
- Dividirla en dos vistas.
- Recorrerla mediante desplazamiento horizontal.
- Mantenerla independiente en modo de doble página.

Añadiría un atajo `C` para alternar el recorte y otro para comparar temporalmente con la imagen original.

### Suwayomi

`fetchChapterPages` proporciona el acceso necesario a las páginas.

El recorte tendría que implementarse en WebView2 mediante procesamiento de imágenes, preferiblemente fuera del hilo principal cuando sea posible.

### Riesgo principal

Recortar diálogos, firmas, ilustraciones oscuras o viñetas que lleguen hasta el borde. Debería comenzar desactivado y permitir correcciones por serie.

---

## 7. Precarga inteligente y continuidad entre capítulos

**Prioridad alta · Esfuerzo medio · Riesgo medio**

### Referencia de Mihon

El lector anticipa contenido próximo y puede preparar el capítulo siguiente para reducir las esperas.

Fuentes: [HttpPageLoader.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/ui/reader/loader/HttpPageLoader.kt) y [ReaderViewModel.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/ui/reader/ReaderViewModel.kt).

### Qué falta

Hondana ya realiza una precarga útil.

En `reader.js:263-269` se anticipan entre una y ocho páginas y se conserva una anterior.

En modo continuo utiliza un margen de observación de 2.400 píxeles y una política de conservación de imágenes cercanas.

Sin embargo, no identifiqué preparación anticipada del capítulo siguiente.

### Adaptación propuesta para PC

- Preparar el capítulo siguiente al acercarse al final.
- Anticipar inicialmente sus primeras dos páginas.
- Dar prioridad a la página que el usuario está esperando.
- Cancelar solicitudes innecesarias al saltar de capítulo.
- Adaptar la precarga a la memoria disponible y al tamaño de las imágenes.
- Permitir continuidad opcional entre capítulos de webtoon.
- Conservar una indicación discreta del cambio de capítulo.

El límite debería considerar memoria estimada, además de la cantidad de páginas.

### Suwayomi

- `fetchChapterPages`
- `chapters`

La política de anticipación, cancelación y memoria pertenece al cliente.

### Riesgo principal

Una precarga excesiva puede aumentar el consumo de RAM y generar solicitudes que el usuario nunca aprovechará.

Conviene medir especialmente los webtoons de más de cien páginas, precisamente una de las pruebas pendientes del traspaso.

---

## 8. Navegación configurable y selección correcta de capítulos

**Prioridad alta · Esfuerzo medio · Riesgo medio**

### Referencia de Mihon

Permite personalizar zonas de pulsación, invertirlas y decidir si se deben saltar capítulos leídos, duplicados o filtrados.

Fuente: [Reader settings](https://mihon.app/docs/guides/reader-settings).

### Qué falta

Hondana tiene zonas predeterminadas e inversión, pero no permite elegir libremente la distribución.

Asimismo, en `reader.js:119-154`, la navegación utiliza la lista de capítulos ordenada por `sourceOrder` y obtiene el capítulo vecino mediante su posición.

Esto puede hacer que el lector avance hacia una traducción duplicada o un capítulo que el usuario había filtrado en la ficha.

### Adaptación propuesta para PC

Añadir configuraciones de navegación:

- Laterales.
- Superior e inferior.
- Forma de L.
- Bordes estrechos.
- Solamente teclado.
- Distribución personalizada.

También incorporaría:

- Superposición temporal de las zonas.
- Botones laterales del ratón.
- Rueda configurable.
- Atajos reasignables.
- Lista de capítulos accesible sin cerrar el lector.

Para la secuencia de lectura:

- Omitir capítulos ya leídos.
- Respetar los filtros de la ficha.
- Preferir un grupo de traducción.
- Evitar duplicados cuando la coincidencia sea suficientemente clara.
- Permitir revisar cualquier salto antes de aplicarlo.

### Suwayomi

- `chapters`
- `setMangaMeta`
- `setGlobalMeta`

La selección de capítulos y los perfiles de navegación son trabajo propio.

### Riesgo principal

Dos capítulos con el mismo número pueden corresponder a versiones distintas o contenido especial. No deben descartarse automáticamente basándose exclusivamente en su numeración.

---

## 9. Cola avanzada de descargas

**Prioridad alta · Esfuerzo medio · Riesgo medio**

### Referencia de Mihon

Su gestor mantiene la cola y administra el paralelismo de fuentes y páginas.

Fuente: [Downloader.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/data/download/Downloader.kt).

### Qué falta

La cola de Hondana permite controlar el proceso general y retirar capítulos, pero no expone todas las operaciones de prioridad disponibles en el motor.

### Adaptación propuesta para PC

Convertir la cola en una tabla funcional.

| Prioridad | Serie | Capítulo | Fuente | Progreso | Estado |
|---:|---|---|---|---:|---|
| 1 | Serie A | 125 | Fuente A | 84 % | Descargando |
| 2 | Serie A | 126 | Fuente A | 0 % | En espera |
| 3 | Serie B | 32 | Fuente B | 42 % | Descargando |
| 4 | Serie C | 18 | Fuente C | — | Error |

Acciones propuestas:

- Arrastrar para cambiar prioridad.
- Enviar al principio.
- Enviar al final.
- Reintentar errores.
- Seleccionar varios capítulos.
- Abrir la ficha.
- Descargar los próximos 5, 10 o 20 capítulos pendientes.
- Descargar todos los capítulos pendientes con confirmación previa.

### Suwayomi

- `downloadStatus`
- `reorderChapterDownload`
- `reorderChapterDownloads`
- `enqueueChapterDownloads`
- `dequeueChapterDownloads`
- `startDownloader`
- `stopDownloader`

El ajuste `maxSourcesInParallel` está presente en la configuración del motor. Debe verificarse su efecto exacto en esta versión antes de exponerlo como control específico de descargas.

### Riesgo principal

Los cambios de orden pueden coincidir con descargas que ya han comenzado. La interfaz debe reconciliarse con el estado real del servidor después de cada operación.

---

## 10. Gestión automática del almacenamiento

**Prioridad alta · Esfuerzo medio · Riesgo alto**

### Referencia de Mihon

Puede eliminar capítulos tras leerlos y conservar cierta cantidad de capítulos anteriores.

Fuente: [ReaderViewModel.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/ui/reader/ReaderViewModel.kt).

### Qué falta

Hondana permite eliminar descargas manualmente, pero carece de políticas de conservación y una vista detallada del espacio ocupado.

### Adaptación propuesta para PC

Crear un administrador de almacenamiento con:

- Espacio disponible en disco.
- Espacio utilizado por las descargas.
- Tamaño por serie.
- Capítulos leídos todavía almacenados.
- Fecha de último acceso.
- Previsualización de cuánto espacio se liberaría.

Políticas configurables:

| Política | Comportamiento |
|---|---|
| Conservar todo | Nunca eliminar automáticamente |
| Tras terminar | Eliminar el capítulo terminado |
| Conservar 3 anteriores | Mantener un pequeño margen de retroceso |
| Conservar 10 anteriores | Favorecer la lectura sin conexión |
| Limpieza manual | Mostrar candidatos para revisión |

Protegería siempre, de forma predeterminada:

- Series importadas desde carpetas.
- Archivos locales originales.
- Capítulos marcados.
- Categorías protegidas.
- Capítulos abiertos actualmente.

### Suwayomi

- `chapters`
- `deleteDownloadedChapters`
- `setGlobalMeta`
- `setMangaMeta`

El motor ya permite realizar el borrado. La política de selección y protección debe desarrollarse en Hondana.

### Riesgo principal

Pérdida irreversible de capítulos que ya no estén disponibles en su fuente. El borrado automático debe ser voluntario y comenzar desactivado.

---

## 11. Historial y novedades avanzados

**Prioridad alta · Esfuerzo medio · Riesgo medio**

### Referencia de Mihon

Cuenta con historial de lectura, mecanismos de privacidad y filtros de novedades.

Fuentes: [Library FAQ](https://mihon.app/docs/faq/library), [Backups](https://mihon.app/docs/guides/backups) y [Changelogs](https://mihon.app/changelogs/).

### Qué falta

Además de los límites de 150 y 250 resultados, Hondana ofrece pocas posibilidades de gestionar o inspeccionar estas listas.

### Adaptación propuesta para PC

#### Historial

- Vista por fecha y por serie.
- Búsqueda sobre todo el historial.
- Filtros por periodo.
- Reabrir exactamente el capítulo seleccionado.
- Diferenciar reanudar una lectura de comenzar el siguiente capítulo pendiente.
- Modo privado para sesiones concretas.

#### Novedades

- Filtros por categoría y fuente.
- Agrupación opcional por serie.
- Selección múltiple.
- Descargar las novedades seleccionadas.
- Marcar como leído sin abrir el lector.
- Diferenciar novedades vistas de capítulos leídos.

Para ventanas grandes utilizaría una lista a la izquierda y una ficha de contexto a la derecha.

### Suwayomi

- `chapters`
- `updateChapter`
- `updateChapters`
- `enqueueChapterDownloads`

Campos relevantes:

- `lastReadAt`
- `lastPageRead`
- `fetchedAt`
- `isRead`

No encontré `lastReadAt` entre los campos modificables de `UpdateChapterPatch`. Por ello, no daría por resuelta la eliminación selectiva del historial mediante la mutación actual.

Un historial detallado de sesiones o un modo privado completo requerirían trabajo propio y comprobaciones adicionales.

### Riesgo principal

Eliminar una entrada del historial accidentalmente podría modificar también el progreso de lectura si ambas operaciones se implementan de manera incorrecta.

---

## 12. Búsqueda global y filtros específicos de fuentes

**Prioridad alta · Esfuerzo medio · Riesgo medio**

### Referencia de Mihon

Permite localizar series mediante búsqueda global y utiliza las capacidades de búsqueda y filtrado de cada fuente.

Fuentes: [Getting started](https://mihon.app/docs/guides/getting-started) y [registro de cambios](https://mihon.app/changelogs/).

### Qué falta

Hondana ya realiza búsqueda global concurrente.

En `app.js:1404-1447` utiliza tres trabajadores y muestra hasta veinte resultados de la primera página de cada fuente, además del acceso a la búsqueda completa.

El problema principal es la falta de filtros propios de cada extensión.

### Adaptación propuesta para PC

- `Ctrl + K` para buscar desde cualquier sección.
- Selección de fuentes participantes.
- Favoritos y fuentes utilizadas recientemente.
- Filtro por idioma.
- Cancelación de búsquedas anteriores.
- Reintento individual por fuente.
- Ocultación de fuentes sin resultados.
- Resultados agrupados o en cuadrícula.
- Indicador de títulos presentes en la biblioteca.
- Comparación entre resultados similares.

Dentro de cada fuente, generar dinámicamente los controles que realmente soporte:

- Género.
- Estado.
- Autor.
- Idioma.
- Tipo de publicación.
- Ordenamiento.

### Suwayomi

- `source`
- `source.filters`
- `fetchSourceManga`

La clase `FetchSourceMangaInput` contiene un campo `filters` que el puente actual todavía no aprovecha.

### Riesgo principal

Los filtros son heterogéneos. Una interfaz genérica debe admitir controles diferentes por fuente sin asumir que todas proporcionan las mismas opciones.

---

## 13. Experiencia de escritorio, ventanas y varios monitores

**Prioridad alta · Esfuerzo alto · Riesgo medio**

### Referencia de Mihon

Su lector contempla orientación, pantalla completa, posición de lectura, escalado y controles adaptados al dispositivo Android.

Fuente: [Reader settings](https://mihon.app/docs/guides/reader-settings).

### Qué falta

Hondana ya ofrece buenos atajos y pantalla completa, pero puede aprovechar considerablemente mejor un entorno de escritorio.

La documentación actual establece que una sola instancia puede utilizar la biblioteca simultáneamente.

### Adaptación propuesta para PC

Mantendría una sola instancia de la aplicación y un único motor, permitiendo varias ventanas coordinadas dentro del mismo proceso.

Por ejemplo:

```text
MONITOR PRINCIPAL                  MONITOR SECUNDARIO

┌──────────────────────────┐      ┌──────────────────────────┐
│ Biblioteca               │      │                          │
│                          │      │                          │
│ Categorías   Portadas    │      │         Lector           │
│                          │      │                          │
│ Historial    Novedades   │      │     Doble página         │
│                          │      │                          │
│ Descargas    Progreso    │      │                          │
└──────────────────────────┘      └──────────────────────────┘
```

Posibilidades:

- Abrir el lector en una ventana independiente.
- Enviar el lector al segundo monitor.
- Mantener la biblioteca abierta mientras se lee.
- Recordar tamaño y posición de las ventanas.
- Restaurar una ventana dentro del área visible si se desconecta una pantalla.
- Adaptar la interfaz a diferentes escalas DPI.
- Utilizar un panel lateral persistente en ventanas grandes.
- Permitir configuración completa de atajos.

Atajos adicionales sugeridos:

| Atajo | Acción |
|---|---|
| `Ctrl + K` | Búsqueda global |
| `Ctrl + F` | Buscar en la sección |
| `Ctrl + L` | Biblioteca |
| `Ctrl + H` | Historial |
| `Ctrl + J` | Descargas |
| `Ctrl + ,` | Ajustes |
| `Ctrl + Enter` | Abrir lector independiente |
| `Ctrl + Mayús + Enter` | Abrir lector en otra pantalla |
| `Ctrl + W` | Cerrar ventana de lectura |

### Suwayomi

No requiere funciones adicionales del motor.

La implementación corresponde a C# WinForms, WebView2 y la coordinación de estados mediante el puente existente.

### Riesgo principal

Dos ventanas pueden intentar modificar simultáneamente el progreso de una serie. Conviene mantener un único responsable de escritura por sesión de lectura.

**Esta sería una de las principales características diferenciadoras de Hondana para PC.**

---

## 14. Migración entre fuentes

**Prioridad media · Esfuerzo alto · Riesgo alto**

### Referencia de Mihon

Permite trasladar una serie entre fuentes conservando información seleccionada y advierte sobre el tratamiento independiente de las descargas.

Fuente: [Source migration](https://mihon.app/docs/guides/source-migration).

### Qué falta

Actualmente, si una fuente deja de funcionar, el usuario necesita buscar otra entrada y reconstruir manualmente buena parte de su progreso.

### Adaptación propuesta para PC

Crear un asistente de migración con comparación lateral:

| Información | Serie original | Serie de destino |
|---|---|---|
| Fuente | Fuente A | Fuente B |
| Capítulos disponibles | 182 | 185 |
| Último capítulo leído | 121 | 121 detectado |
| Capítulos especiales | 4 | 6 |
| Marcadores | 8 | 7 coincidencias |
| Categorías | 3 | Se conservarán |

El usuario debería poder seleccionar qué transferir:

- Categorías.
- Estado de lectura.
- Marcadores.
- Preferencias del lector.
- Asociaciones de seguimiento.
- Presencia en biblioteca.

El asistente tendría que mostrar coincidencias ambiguas y conservar el original hasta verificar el resultado.

### Suwayomi

No identifiqué una mutación específica que resuelva toda la migración en una sola operación.

Se puede construir mediante:

- `fetchSourceManga`
- `fetchMangaAndChapters`
- `manga`
- `chapters`
- `updateManga`
- `updateChapters`
- `updateMangaCategories`
- `setMangaMeta`

La correspondencia entre capítulos y recuperación ante errores corresponde a Hondana.

### Riesgo principal

Los números de capítulo, volúmenes, traducciones y páginas pueden diferir entre fuentes.

Transferir automáticamente una página exacta entre dos ediciones distintas puede situar al usuario en una posición incorrecta.

---

## 15. Rastreadores externos opcionales

**Prioridad media · Esfuerzo alto · Riesgo medio**

### Referencia de Mihon

Permite iniciar sesión en servicios compatibles, vincular series y mantener información de seguimiento.

Fuente: [Tracking](https://mihon.app/docs/guides/tracking).

### Qué falta

Hondana no presenta una interfaz de rastreadores, aunque el motor contiene consultas y mutaciones especializadas.

### Adaptación propuesta para PC

En la ficha incorporaría un panel opcional de seguimiento.

Podría mostrar:

- Servicio conectado.
- Entrada vinculada.
- Progreso remoto.
- Estado de lectura.
- Puntuación.
- Última sincronización.
- Conflictos entre el progreso local y remoto.

Utilizaría el navegador predeterminado de Windows para las autorizaciones oficiales cuando el servicio lo requiera.

La sincronización debería permanecer desactivada hasta que el usuario vincule explícitamente una cuenta y una serie.

### Suwayomi

Consultas identificadas:

- `trackers`
- `trackRecords`
- `searchTracker`

Mutaciones identificadas:

- `loginTrackerOAuth`
- `loginTrackerCredentials`
- `logoutTracker`
- `bindTrack`
- `fetchTrack`
- `updateTrack`
- `trackProgress`
- `unbindTrack`

La disponibilidad concreta de cada proveedor debe verificarse con esta versión del motor.

### Riesgo principal

Sobrescribir accidentalmente un progreso remoto más avanzado o gestionar incorrectamente credenciales y autorizaciones.

---

# 5. Cosas que actualmente funcionan peor que en Mihon

Separaría los problemas funcionales demostrables de las diferencias de prestaciones.

## 5.1. Problemas identificados directamente en el código

| Gravedad | Problema | Evidencia local | Consecuencia |
|---|---|---|---|
| 🔴 Alta | Biblioteca sin paginación | `server.py:235-240` | Una colección grande puede dejar de abrirse |
| 🔴 Alta | Descargas sin paginación | `server.py:534-540` | Puede fallar la vista de contenido almacenado |
| 🔴 Alta | Ausencia de respaldos | `CLIENTE_PROVISIONAL.md` | Recuperación manual ante pérdida de datos |
| 🟠 Media | Historial limitado | `server.py:430-448` | Lecturas antiguas dejan de aparecer |
| 🟠 Media | Novedades limitadas | `server.py:409-428` | Actualizaciones anteriores pueden quedar ocultas |
| 🟠 Media | Secuencia de capítulos independiente de filtros | `reader.js:119-154` | Posible lectura de duplicados o capítulos excluidos |
| 🟠 Media | Preferencias por serie incompletas | `app.js:666-677` | Cambiar de tipo de obra exige reajustes |
| 🟠 Media | Búsqueda sin filtros específicos | `server.py:223-226` | Resultados insuficientes en determinadas fuentes |
| 🟡 Baja | Prioridad de cola sin exponer | `app.js:1482-1503` | Menor control de descargas |
| 🟡 Baja | Navegación con distribuciones limitadas | `reader.js:773-788` | Menor personalización |

## 5.2. Problemas probables que requieren pruebas

### A. Consumo de memoria en webtoons largos

El lector ya libera imágenes y limita su caché, lo cual constituye una buena base.

Sin embargo, conservar diez imágenes próximas no garantiza un consumo reducido cuando las dimensiones individuales son muy grandes.

El propio `TRASPASO.md` mantiene pendiente la medición de sesiones largas.

**Estado:** riesgo identificado, rendimiento real pendiente de comprobar.

### B. Continuidad al cambiar de capítulo

La transición actual informa correctamente al usuario, pero la falta de preparación anticipada puede introducir esperas cuando se utiliza una fuente lenta.

**Estado:** diferencia de implementación confirmada, latencia sin medir.

### C. Actualizaciones con la aplicación cerrada

El cliente inicia Suwayomi al abrirse y solicita su apagado al cerrar.

En consecuencia, la programación interna del servidor no puede ejecutarse mientras este permanece detenido.

Esto debe quedar claro en los ajustes para que el usuario comprenda cuándo se producirán las actualizaciones automáticas.

### D. Guardado silencioso de preferencias

En `app.js:676-677`, el guardado de la preferencia del lector captura el error sin comunicarlo al usuario.

Si dicho guardado falla, se puede creer que la serie conservará el modo elegido cuando realmente no se ha persistido.

Lo corregiría mediante un indicador discreto de error y un mecanismo de reintento.

---

# 6. Qué conservaría del diseño actual de Hondana

Hay decisiones del proyecto que considero acertadas y que deberían mantenerse durante la evolución.

| Decisión actual | Motivo para conservarla |
|---|---|
| WinForms + WebView2 | Permite integración nativa con Windows y una interfaz flexible |
| Puente Python restringido | Centraliza las operaciones disponibles para la interfaz |
| Suwayomi como motor | Evita duplicar gran parte de la infraestructura de lectura |
| Datos separados de `Final` | Facilita sustituir y actualizar la aplicación |
| Una sola instancia propietaria del motor | Reduce conflictos de acceso |
| Importación por carpeta | Resulta especialmente práctica para usuarios de PC |
| Detección de imágenes por contenido | Mejora la compatibilidad de archivos locales |
| Selección múltiple con Mayús | Es una interacción natural de escritorio |
| Atajos de teclado actuales | Proporcionan una base sólida para la lectura |
| Avisos de capítulos faltantes | Ayudan a evitar saltos involuntarios |
| Guardado encadenado del progreso | Reduce conflictos entre operaciones consecutivas |

También mantendría el catálogo de extensiones separado de la lógica principal, respetando los permisos y condiciones de cada fuente.

---

# 7. Orden de desarrollo recomendado

Los siguientes números de versión son una propuesta de planificación, no versiones ya comprometidas del proyecto.

## v0.3 — Fiabilidad y protección de datos

| Mejora | Objetivo |
|---|---|
| 1. Paginación | Eliminar los fallos por respuestas grandes |
| 2. Respaldos | Poder recuperar la biblioteca |
| 5. Preferencias por serie | Evitar reajustes constantes |
| 11. Historial y novedades | Eliminar límites arbitrarios |
| Corrección del guardado silencioso | Informar de errores de persistencia |

**Criterio de aceptación:** poder utilizar una colección grande, respaldarla, restaurarla en un perfil aislado y conservar las preferencias de lectura.

## v0.4 — Experiencia de lectura

| Mejora | Objetivo |
|---|---|
| 6. Recorte y panorámicas | Aprovechar mejor la pantalla |
| 7. Precarga | Reducir esperas |
| 8. Navegación | Controlar la secuencia de capítulos |
| 13. Ventanas y monitores | Aprovechar el escritorio |

**Criterio de aceptación:** completar sesiones largas de manga y webtoon con consumo de memoria controlado, transiciones correctas y posiciones de lectura persistentes.

## v0.5 — Organización y automatización

| Mejora | Objetivo |
|---|---|
| 3. Biblioteca avanzada | Organizar colecciones extensas |
| 4. Actualizaciones | Controlar qué se consulta |
| 9. Cola de descargas | Gestionar prioridades |
| 10. Almacenamiento | Administrar el espacio utilizado |
| 12. Búsqueda | Aprovechar los filtros reales de cada fuente |

## v0.6 — Gestión avanzada

| Mejora | Objetivo |
|---|---|
| 14. Migración | Conservar la biblioteca cuando cambia una fuente |
| 15. Rastreadores | Integrar seguimiento externo opcional |

---

# 8. Pruebas que exigiría antes de considerar estable la siguiente versión

| Prueba | Condición que debería cumplirse |
|---|---|
| Biblioteca de 10.000 series sintéticas | Navegación sin superar el límite de respuesta del puente |
| 50.000 capítulos registrados | Descargas, historial y novedades accesibles mediante paginación |
| Webtoon de más de 100 imágenes | Memoria estabilizada durante lectura prolongada |
| Manga con páginas panorámicas | Orden y distribución correctos en ambas direcciones |
| Dos monitores con escalas diferentes | Ventanas legibles y correctamente posicionadas |
| Desconexión del monitor secundario | Recuperación de la ventana en una pantalla visible |
| Restauración de respaldo | Categorías, marcadores y progreso recuperados |
| Interrupción de una descarga | Cola recuperable sin duplicación |
| Fuente temporalmente inaccesible | El resto de fuentes y la biblioteca continúan funcionando |
| Cierre durante guardado | Sin pérdida silenciosa del progreso confirmado |
| Migración con capítulos duplicados | Coincidencias ambiguas presentadas al usuario |
| Limpieza automática | Ningún original local ni capítulo protegido eliminado |

Estas pruebas son propuestas de aceptación. No las he ejecutado durante esta investigación.

---

# 9. Fuentes principales

### Código público de Mihon

- [Repositorio principal — rama main](https://github.com/mihonapp/mihon/tree/main).
- [LibraryPreferences.kt — preferencias y filtros](https://github.com/mihonapp/mihon/blob/main/domain/src/main/java/tachiyomi/domain/library/service/LibraryPreferences.kt).
- [LibraryUpdateWorker.kt — restricciones y actualización](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/data/library/LibraryUpdateWorker.kt).
- [ReaderViewModel.kt — lectura, progreso, precarga y eliminación posterior](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/ui/reader/ReaderViewModel.kt).
- [HttpPageLoader.kt — carga de páginas](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/ui/reader/loader/HttpPageLoader.kt).
- [Downloader.kt — cola y concurrencia](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/data/download/Downloader.kt).

### Documentación oficial de Mihon

- [Biblioteca](https://mihon.app/docs/faq/library).
- [Configuración del lector](https://mihon.app/docs/guides/reader-settings).
- [Búsqueda y primeros pasos](https://mihon.app/docs/guides/getting-started).
- [Respaldos](https://mihon.app/docs/guides/backups).
- [Migración entre fuentes](https://mihon.app/docs/guides/source-migration).
- [Rastreadores](https://mihon.app/docs/guides/tracking).
- [Registro de cambios](https://mihon.app/changelogs/).

### Suwayomi

- [Repositorio oficial](https://github.com/Suwayomi/Suwayomi-Server).
- [Versión v2.4.2373](https://github.com/Suwayomi/Suwayomi-Server/releases/tag/v2.4.2373).
- Inspección local del manifiesto y de las clases GraphQL del JAR distribuido con Hondana.

### Archivos locales revisados

- [CLIENTE_PROVISIONAL.md](docs/CLIENTE_PROVISIONAL.md)
- [TRASPASO.md](docs/TRASPASO.md)
- [app.js](desktop/ui/app.js)
- [reader.js](desktop/ui/reader.js)
- [server.py](desktop/server.py)

**Limitaciones de la investigación:** pude consultar archivos concretos de `main` y la documentación oficial, aunque el acceso al árbol completo mediante la API de GitHub falló y algunas rutas individuales no estaban disponibles. No pude fijar un SHA de referencia para toda la investigación. Las operaciones adicionales de Suwayomi se identificaron estáticamente en la versión instalada, sin ejecutarlas contra un servidor activo.

---

## Recomendación final

Si tuviera que elegir únicamente cinco mejoras para la próxima entrega de Hondana, escogería:

1. **Paginación real de biblioteca, descargas e historial.**
2. **Respaldos y restauración comprobados.**
3. **Preferencias completas por serie.**
4. **Recorte automático de márgenes y precarga entre capítulos.**
5. **Lector independiente con soporte para varios monitores.**

Las cuatro primeras resolverían necesidades fundamentales de un lector personal. La quinta le daría una ventaja especialmente importante en Windows.

La arquitectura actual tiene capacidad suficiente para desarrollarlas. El mayor trabajo pendiente está en aprovechar correctamente el motor, proteger los datos personales y construir una experiencia de lectura propia de escritorio, manteniendo la identidad independiente y la licencia MPL 2.0 de Hondana.