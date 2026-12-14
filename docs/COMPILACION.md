# Compilación portable de Hondana

Para compilar se necesita Windows x64 con .NET Framework 4.8, Git y PowerShell 5.1 o superior. ECJ 3.40.0 se ejecuta con el Java incluido y compila el lanzador a Java 17. La aplicación usa el runtime WebView2 x64 instalado en el equipo y el SDK redistribuible 1.0.4370.26 del paquete NuGet.

Desde la raíz del repositorio, usar un destino nuevo:

~~~powershell
.\tools\build-windows.ps1 -Destination '..\candidata-windows' -Download
~~~

La caché predeterminada es `../runtime/cliente`. En PowerShell 5.1 conviene pasar `-Cache` con la ruta absoluta, porque la ruta relativa se resuelve desde el directorio actual. Para compilar sin red, omitir `-Download` y preparar los cinco archivos con los nombres y SHA-256 de `tools/windows-dependencies.json`. En este equipo, el ZIP de Suwayomi en `work/runtime` puede copiarse a la caché. La receta comprueba cada suma y extrae el servidor con su JRE, Python embebido, Pillow y el SDK necesario. Los archivos de Electron no forman parte del portátil.

`build-info.json` registra versiones, compilador, revisión y estado de Git. El PE puede variar entre compilaciones con herramientas de Windows distintas. Para ensayar la entrega, usar un directorio de datos de prueba mediante `HONDANA_DATA_DIR`. La receta no usa la biblioteca.

El producto `0.2.0-dev.1+<revisión>` identifica una candidata. El número de archivo de Windows es `0.0.2.0`. Sin Git, la revisión aparece como `sin-git`. La marca `.dirty` señala cambios locales.

## Instalador

Con Inno Setup 6 instalado (`winget install JRSoftware.InnoSetup`):

```powershell
.\tools\build-installer.ps1 -Package <paquete compilado> -Output <carpeta>
```

Genera `Hondana-<versión>-instalador.exe`: instalación por usuario en `%LOCALAPPDATA%\Programs\Hondana`, sin administrador. La biblioteca (`%LOCALAPPDATA%\Hondana`) no se toca al desinstalar ni al actualizar.
