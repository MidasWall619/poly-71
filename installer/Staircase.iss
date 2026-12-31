; Windows installer (Inno Setup 6)
#define V GetEnv("STAIRCASE_VERSION")
[Setup]
AppId={{7E1C9C0B-6C0E-4B0B-9B53-5A1D0C57A1E5}
AppName=Staircase
AppVersion={#V}
AppPublisher=MidasWall
DefaultDirName={autopf}\Staircase
DisableDirPage=yes
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
PrivilegesRequired=admin
OutputDir=..\out
OutputBaseFilename=Staircase-Windows
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=Staircase (VST3 plugin)
[InstallDelete]
Type: filesandordirs; Name: "{commoncf64}\VST3\Staircase.vst3"
[Files]
Source: "..\build\Staircase_artefacts\Release\VST3\Staircase.vst3\*"; DestDir: "{commoncf64}\VST3\Staircase.vst3"; Flags: recursesubdirs createallsubdirs ignoreversion
[Messages]
FinishedLabelNoIcons=Staircase is installed. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders" and press Rescan.
