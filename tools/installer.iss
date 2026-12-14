; Hondana installer (Inno Setup 6). Built by tools/build-installer.ps1:
;   ISCC /DAppVersion=<v> /DSource=<built package> /DOutput=<folder> /DIcon=<.ico> tools\installer.iss
; Per-user install, no administrator rights. The library lives in %LOCALAPPDATA%\Hondana and is
; never removed by the uninstaller.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{D8E45F55-FC42-478B-AEB1-CCE6B527AF24}
AppName=Hondana
AppVersion={#AppVersion}
AppVerName=Hondana {#AppVersion}
AppPublisher=Proyecto Hondana
AppPublisherURL=https://github.com/Masaky24/Hondana
AppSupportURL=https://github.com/Masaky24/Hondana/issues
AppUpdatesURL=https://github.com/Masaky24/Hondana/releases
DefaultDirName={localappdata}\Programs\Hondana
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#Output}
OutputBaseFilename=Hondana-{#AppVersion}-instalador
SetupIconFile={#Icon}
UninstallDisplayIcon={app}\Hondana.exe
UninstallDisplayName=Hondana
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "datos,portable.txt,Informe-cierre-*"

[InstallDelete]
; An update replaces the program files; old engine and Python files must not linger.
Type: filesandordirs; Name: "{app}\runtime"
Type: filesandordirs; Name: "{app}\python"
Type: filesandordirs; Name: "{app}\desktop"

[Icons]
Name: "{autoprograms}\Hondana"; Filename: "{app}\Hondana.exe"
Name: "{autodesktop}\Hondana"; Filename: "{app}\Hondana.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Hondana.exe"; Description: "{cm:LaunchProgram,Hondana}"; Flags: nowait postinstall skipifsilent
