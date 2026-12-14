# Cómo contribuir

Gracias por querer mejorar Hondana.

## Reportar un problema

Abre un *issue* con la plantilla «Problema». Incluye la versión (Más → Acerca de), qué hiciste, qué esperabas y qué pasó. Si el problema es de una fuente concreta, repórtalo primero al repositorio de esa extensión: Hondana no mantiene fuentes.

No adjuntes respaldos, bases de datos ni registros sin revisarlos: pueden contener tu biblioteca o datos de cuentas.

## Proponer cambios

1. Haz un *fork* y una rama desde `main`.
2. Sigue la [guía de compilación](docs/COMPILACION.md). Las pruebas están en [tests/README.md](tests/README.md).
3. Mensajes de commit al estilo `feat:`, `fix:`, `docs:`, `perf:`, `chore:`.
4. Abre un *pull request* que explique el cambio y cómo lo probaste. Si cambia lo que ve el usuario, añade una línea en `CHANGELOG.md` bajo «Sin publicar».

## Reglas del proyecto

- No subas binarios, credenciales, bases de datos ni descargas de capítulos.
- No copies código, textos ni recursos gráficos de Mihon, Tachiyomi u otras apps. Inspirarse en cómo funcionan está bien. Copiar su marca o su interfaz literal, no.
- No incluyas fuentes, extensiones ni repositorios de contenido. Hondana no aloja contenido.
- El código nuevo se publica bajo MPL-2.0.
