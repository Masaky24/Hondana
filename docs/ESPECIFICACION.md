# Yomu-Mihon — Especificación maestra inicial

**Versión del documento:** 0.1.0  
**Fecha:** 23 de noviembre de 2026  
**Estado:** planificación previa al desarrollo  
**Repositorio previsto:** `yomu-mihon` (privado inicialmente)  
**Ejecutable previsto:** `YomuMihon.exe`

## 1. Identidad y propósito

Yomu-Mihon es un lector de manga independiente para Windows, inspirado en Tachiyomi y Mihon, que utilizará Suwayomi como motor local de acceso a fuentes y gestión de contenidos. El nombre expresa conceptualmente la idea de «leer Mihon» desde el escritorio; no pretende ser una traducción literal del japonés.

El objetivo es reproducir las funcionalidades esenciales de lectura de Mihon en una aplicación de escritorio propia, sin depender de Android, emuladores ni de un teléfono encendido. No se pretende copiar su interfaz ni presentar el proyecto como un cliente oficial.

El programa se desarrolla para uso personal, no comercial, con presupuesto monetario objetivo de $0. Puede publicarse como código abierto en el futuro, pero esa posibilidad no debe introducir complejidad innecesaria ahora.

## 2. Alcance y decisiones aprobadas

| Área | Decisión |
|---|---|
| Plataforma inicial | Windows 10 de 64 bits exclusivamente |
| Motor | Suwayomi Server ejecutado localmente |
| Interfaz | Propia, adaptada al escritorio |
| Biblioteca y progreso | Independientes de Android |
| Migración | Importación de respaldos compatibles de Mihon |
| Extensiones | Instalación y actualización desde repositorios compatibles |
| Lectura | En línea y sin conexión mediante descargas |
| Instalación | Instalador Windows y acceso directo |
| Cuentas | No requeridas |
| Nube y servidores externos propios | No requeridos |
| Telemetría | No |
| Distribución inicial | Privada, para uso personal |
| Prioridad | Núcleo funcional, funcionalidad completa, estabilidad y finalmente diseño visual |

La independencia del teléfono es un requisito, no una mejora opcional. Las fuentes remotas requieren Internet; los capítulos descargados deben poder leerse sin conexión.

## 3. Proyectos de referencia y reutilización

- Mihon: https://github.com/mihonapp/mihon — referencia funcional; licencia Apache-2.0.
- Tachiyomi (archivo): https://github.com/tachiyomiarchive/tachiyomi — referencia histórica; licencia Apache-2.0.
- Suwayomi Server: https://github.com/Suwayomi/Suwayomi-Server — motor recomendado; licencia MPL-2.0.
- Suwayomi WebUI: https://github.com/Suwayomi/Suwayomi-WebUI — referencia de cliente e integración.
- Suwayomi JUI: https://github.com/Suwayomi/Suwayomi-JUI — referencia de cliente de escritorio y arranque integrado.
- Versiones del motor: https://github.com/Suwayomi/Suwayomi-Server/releases

Antes de incorporar código o binarios, comprobar las licencias y condiciones de la versión concreta. Fijar versiones verificadas y documentar procedencia, modificaciones y dependencias. No asumir que las licencias de todos los componentes son iguales. No copiar repositorios completos sin necesidad.

Yomu-Mihon no está afiliado oficialmente a Mihon, Tachiyomi ni Suwayomi. El repositorio deberá incluir atribuciones y avisos de terceros (`THIRD_PARTY_NOTICES.md`, o equivalente), conservar avisos originales y cumplir las obligaciones de cada licencia. La licencia del código propio se decidirá antes de una eventual publicación. Los derechos sobre código y los derechos sobre contenidos son independientes. Usar fuentes y contenidos para los que se tenga autorización; no incorporar mecanismos para eludir controles de acceso.

## 4. Arquitectura propuesta

```text
YomuMihon.exe — cliente Windows
        |
        | API GraphQL / HTTP local
        v
Suwayomi Server — proceso local administrado
        |
        +-- Biblioteca, historial, progreso y descargas
        +-- Extensiones / adaptadores de fuentes
        +-- Almacenamiento local
        |
        v
Fuentes externas configuradas por el usuario
```

El motor no es un almacén propio de mangas en Internet. Las extensiones consultan fuentes externas. La interfaz no debe implementar un extractor individual para cada fuente.

### 4.1 Ciclo de vida

- Abrir el programa desde un acceso directo y arrancar automáticamente el motor cuando sea necesario.
- Detectar disponibilidad, mostrar estado de inicio y gestionar errores o conflictos de puerto.
- Conectar mediante interfaz local, preferentemente loopback (`127.0.0.1`); no publicar el servicio en la red por defecto.
- Verificar el esquema de la API de la versión elegida (GraphQL, ruta habitual `/api/graphql`) antes de desarrollar integraciones.
- Al cerrar, finalizar de forma ordenada el proceso propio sin corromper datos ni interrumpir silenciosamente operaciones pendientes. No terminar procesos ajenos.
- Incluir o gestionar los requisitos del runtime Java de forma que el usuario no tenga que iniciar un servidor manualmente.

### 4.2 Tecnología de interfaz (propuesta por validar)

Tauri + React + TypeScript. Mantener separación entre interfaz, cliente API, gestión del motor y configuración. Confirmar compatibilidad de Tauri, WebView2 y el runtime de Suwayomi con Windows 10 y con ambos equipos antes de fijar la tecnología. Si la prueba demuestra una limitación material, documentar alternativas y decidir antes de ampliar el código.

Utilizar el motor como dependencia mantenible, evitando bifurcarlo salvo necesidad demostrada. No duplicar datos de biblioteca en otra base sin justificación; el motor debería ser la fuente de verdad de los datos que administra.

## 5. Requisitos funcionales

### 5.1 Fuentes y extensiones

- Añadir, editar y retirar repositorios compatibles; seleccionar fuentes por idioma y preferencias.
- Consultar extensiones disponibles, instalarlas, actualizarlas y desinstalarlas desde la aplicación.
- Mostrar estados de instalación, actualización, compatibilidad y errores.
- Buscar mangas en fuentes individuales y realizar búsqueda global en fuentes habilitadas.
- No incluir por defecto repositorios de terceros no verificados; las extensiones ejecutan código y requieren una decisión de confianza del usuario.
- Gestionar fallos por cambios externos sin bloquear toda la aplicación. No garantizar compatibilidad universal con las extensiones Android.

### 5.2 Biblioteca

- Añadir y retirar mangas de favoritos/biblioteca.
- Categorías personalizables, historial de lectura, búsqueda y filtros básicos.
- Ficha del manga, portada, sinopsis, capítulos y estado disponible/leído/descargado, cuando la fuente proporcione la información correspondiente.
- Consultar actualizaciones y detectar capítulos nuevos; revisión manual y, como propuesta, al iniciar la aplicación.
- Conservar progreso automáticamente por manga y capítulo, incluyendo posición de lectura recuperable.
- Sin límites artificiales de biblioteca; los límites reales dependen de hardware, almacenamiento y motor.
- Migración entre fuentes cuando exista alternativa compatible: preservar progreso y evitar duplicados en la medida verificable. No prometer coincidencia automática perfecta.

### 5.3 Lector

- Manga tradicional: derecha a izquierda.
- Cómic: izquierda a derecha.
- Webtoon: desplazamiento vertical continuo.
- Modo de página individual y doble cuando corresponda.
- Zoom y ajuste de imagen al espacio disponible; pantalla completa.
- Navegación con teclado y ratón.
- Precarga configurable o acotada de imágenes; no cargar capítulos completos innecesariamente en RAM.
- Paso al capítulo siguiente al terminar el actual; tratamiento claro del último capítulo y de errores de carga.
- Recuperar la última página o posición guardada al reabrir el capítulo.
- Configuración global del lector y, como propuesta, preferencias específicas por manga.
- Mensajes claros y reintento de páginas fallidas.

### 5.4 Descargas y almacenamiento

- Descargar capítulos individuales y por lotes.
- Cola de descargas con progreso, cancelación, reintentos y estados visibles; pausa/reanudación cuando el motor lo permita.
- Leer capítulos completos descargados sin Internet.
- Administrar descargas, eliminar capítulos locales sin eliminar accidentalmente la biblioteca y consultar almacenamiento ocupado.
- Carpeta de descargas configurable y límites de caché ajustables (propuesta técnica).
- Concurrencia configurable y predeterminados conservadores para el notebook.
- Distinguir descargas persistentes de caché temporal; limpiar caché sin borrar descargas.
- Gestionar falta de espacio, archivos incompletos, desconexiones y rutas inválidas sin pérdida de datos.

### 5.5 Importación, respaldos y datos

- Importar un archivo de respaldo compatible exportado desde Mihon, sin requerir conexión activa con el teléfono.
- Validar qué categorías, mangas, capítulos, historial, progreso y otros campos admite la versión elegida del motor; mostrar el resultado y los elementos no recuperables.
- No asumir que el respaldo contiene imágenes descargadas, extensiones instaladas o credenciales.
- Crear copias de seguridad locales y restaurarlas; proteger datos existentes antes de operaciones de importación/restauración.
- Mantener biblioteca y progreso de PC independientes de Android tras la importación. La sincronización continua queda fuera del alcance inicial.
- Persistir ajustes y datos tras reiniciar el programa y el equipo.

### 5.6 Configuración e instalación

- Instalador para Windows 10 x64, con acceso directo, ejecución convencional y desinstalación.
- Incluir los componentes necesarios o informar claramente de requisitos faltantes.
- Configuración local persistente, almacenamiento configurable y controles del lector.
- Idioma de interfaz propuesto: español; las fuentes podrán ofrecer otros idiomas.
- Actualización del programa manual inicialmente (propuesta); preservar los datos de usuario durante una actualización.
- Separar archivos del programa, configuración y datos del usuario; no borrar la biblioteca al desinstalar sin decisión explícita.
- Sin registro de cuentas, servicios propios remotos ni telemetría.

## 6. Rendimiento y equipos objetivo

| Equipo | Hardware de referencia |
|---|---|
| Torre ThinkServer TS460 | Xeon E3-1280 v5, ~16 GB RAM, Quadro 4000 de 2 GB, Windows 10 Pro |
| Notebook HP 14-cf1210la | Core i5-8265U, 12 GB RAM, UHD 620 / Radeon R7 M440 de 2 GB, HDD con Intel Optane, Windows 10 Home |

El notebook será la referencia conservadora de rendimiento. Medir antes de fijar límites rígidos: RAM de cliente y motor, CPU en reposo/lectura/descargas, tiempos de arranque y carga, fluidez del desplazamiento, uso de disco y tamaño de caché. Probar lectura prolongada y múltiples capítulos.

Priorizar rendimiento real, estabilidad, consumo moderado y recuperación de errores. Evitar animaciones costosas, renderizado de imágenes fuera de pantalla, procesos duplicados y concurrencia excesiva. Registrar mediciones con las condiciones de prueba para comparar cambios.

## 7. Orden de desarrollo aprobado

| Versión objetivo | Objetivo | Criterio de salida mínimo |
|---|---|---|
| v0.1.0 | Esqueleto funcional | Inicio del motor, conexión, fuente autorizada de prueba, búsqueda y lectura de un capítulo completo |
| v0.2.0 | Biblioteca | Favoritos, categorías, historial, persistencia e importación compatible de Mihon |
| v0.3.0 | Lector completo | Modos de lectura, controles, descargas y lectura sin conexión |
| v0.4.0 | Estabilidad | Pruebas, recuperación de fallos, rendimiento medido y correcciones de errores relevantes |
| v0.5.0 | Identidad visual | Interfaz propia refinada y animaciones coherentes sin regresiones funcionales |
| v1.0.0 | Primera estable | Instalador, acceso directo, migración y validación integral en Windows 10 |

Los números son hitos de planificación, no versiones ya desarrolladas. Cada fase debe ser utilizable y verificable antes de pasar a la siguiente. Un esqueleto básico puede tener una interfaz provisional, pero no debe invertir esfuerzo en acabados visuales.

### Identidad visual (fase posterior)

Diseñar posteriormente logotipo, paleta, tipografía, distribución de pantallas y estilo. Aplicar Choreographed UI Motion Design de forma funcional: transiciones continuas, apariciones escalonadas, microinteracciones, fade/slide y respuesta coordinada. Evitar efectos que ralenticen la lectura. Respetar reducción de movimiento y preservar controles y comportamientos ya aprobados.

## 8. Validación y criterios de aceptación

- Instalación y arranque sin móvil ni emulador en Windows 10 x64.
- El motor se inicia automáticamente y no deja procesos propios huérfanos al cerrar normalmente.
- Una extensión compatible de prueba y una fuente autorizada permiten búsqueda, capítulos y lectura.
- Los tres modos de lectura funcionan con controles coherentes.
- El progreso y la biblioteca sobreviven a un reinicio.
- Un capítulo descargado se abre con la conexión de Internet desactivada.
- Una importación de prueba no destruye la biblioteca existente y comunica incompatibilidades.
- Un respaldo local puede restaurarse en un entorno de prueba.
- Desconexiones, errores HTTP, caída del motor y falta de disco producen errores manejables, no pérdidas silenciosas de datos.
- La interfaz no se bloquea durante búsquedas, actualizaciones ni descargas.
- Pruebas en notebook y torre, con mediciones de recursos y regresiones documentadas.
- Avisos y licencias de dependencias conservados; sin secretos, respaldos personales ni contenidos descargados en Git.

Usar datos ficticios, contenido de prueba propio o autorizado y copias de respaldo de prueba. Las extensiones externas y sus respuestas se consideran entradas no confiables.

## 9. Fuera del alcance inicial

Windows 11, Linux, macOS, Android, iOS, cuentas, servicios cloud propios, sincronización continua entre dispositivos, funciones sociales, tienda de extensiones propia, publicidad, monetización, telemetría, publicación comercial, actualizador automático complejo y mantenimiento de extractores individuales. No desarrollar un motor de extensiones desde cero si el existente cumple los requisitos.

La eventual publicación en GitHub no condiciona la versión inicial. Si se decide publicar, revisar antes licencias, atribuciones, seguridad, marca y datos personales.

## 10. Estimación de esfuerzo y uso de IA

Estimaciones orientativas previas al desarrollo, no resultados medidos:

- Primera versión básica de búsqueda y lectura: 10–20 horas efectivas.
- Versión personal completa: aproximadamente 30–60 horas efectivas; 2–4 semanas como referencia con sesiones de 2–3 horas al día, sujeto a cuota y problemas técnicos.
- Modelos considerados: GPT-6.2 Astra o GPT-6.2 Sol; se elegirá uno para el desarrollo, no una combinación. Sol es la recomendación preliminar por eficiencia de cuota.
- Priorizar consumo en porcentaje de cuota Codex, no costo por tokens de API. Codex utiliza ventanas de cinco horas y límites semanales; no asumir cuota diaria fija ni conversión de tokens a porcentaje.
- Proyección preliminar para sesiones de 2–3 horas (no oficial ni medida): Astra 45–100% de ventana y 30–60% de cuota semanal por jornada; Sol 15–40% de ventana y 8–20% de cuota semanal por jornada. La cuota semanal no puede superar el 100% sin reinicio o capacidad adicional. Estas cifras son hipótesis de planificación de baja confianza; sustituirlas por mediciones reales.
- Registrar porcentajes antes y después de las primeras sesiones, esfuerzo de razonamiento y tareas realizadas, y recalibrar el presupuesto. No comprar créditos ni contratar servicios sin aprobación.

## 11. Repositorio y flujo de trabajo

Crear `yomu-mihon` como repositorio privado e independiente, no como fork automático. Inicializar documentación mínima, `.gitignore` adecuado y rama `main`. El presente documento será la especificación inicial de referencia (`docs/ESPECIFICACION.md` o ruta equivalente).

No guardar credenciales, tokens, respaldos de Mihon reales, descargas, bases de datos personales, cachés, binarios de terceros ni compilaciones en Git. Registrar dependencias y versiones para reproducibilidad. Antes de reutilizar componentes, comprobar licencia y procedencia. Conservar avisos de terceros.

Durante el desarrollo, trabajar por hitos acotados, cambios verificables, pruebas y commits claros. No reescribir módulos funcionales sin motivo. Documentar los bloqueos y las decisiones técnicas; solicitar autorización antes de ampliar alcance, introducir costos o cambiar una decisión aprobada.

## 12. Estado actual y decisiones pendientes

**Aprobado:** nombre, propósito, plataforma, carácter personal, arquitectura basada en Suwayomi, funciones del lector y biblioteca, importación independiente, gestión de extensiones por repositorios, instalador y orden de fases.

**Propuestas pendientes de validación técnica:** stack Tauri/React/TypeScript, esquema exacto de API, versión del motor y runtime, parámetros de caché y concurrencia, rutas de almacenamiento, detalles de migración entre fuentes, frecuencia de actualizaciones, idioma por defecto y estrategia de empaquetado. Son valores iniciales razonables, no autorizaciones para ignorar incompatibilidades.

**Pendiente de decisión del usuario:** modelo de IA definitivo, fuentes concretas autorizadas para pruebas, identidad visual y licencia del código propio si se publica.

**Siguiente paso inmediato:** crear el repositorio privado con documentación mínima. No comenzar la implementación hasta entregar la especificación y la instrucción de inicio de la fase v0.1.0.
