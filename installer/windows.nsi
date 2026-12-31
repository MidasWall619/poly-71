Unicode true
!include MUI2.nsh
!include x64.nsh
!include WinVer.nsh
Name "Staircase"
OutFile "${OUT}"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
ManifestDPIAware true
InstallDir "$PROGRAMFILES64\Staircase"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Staircase"
!define MUI_ICON staircase.ico
!define MUI_UNICON staircase.ico
!define MUI_WELCOMEFINISHPAGE_BITMAP side.bmp
!define MUI_UNWELCOMEFINISHPAGE_BITMAP side.bmp
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP head.bmp
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Welcome to Staircase"
!define MUI_WELCOMEPAGE_TEXT "This wizard installs the Staircase auto-tune plugin (VST3) for Ableton Live and other music apps.$\r$\n$\r$\nClose your music app before you continue, then click Install."
!define MUI_FINISHPAGE_TITLE "Staircase is installed"
!define MUI_FINISHPAGE_TEXT "In Ableton Live:$\r$\n$\r$\n1. Open Options > Settings > Plug-Ins.$\r$\n2. Turn on Use VST3 Plug-In System Folders.$\r$\n3. Click Rescan, then find Staircase under Plug-Ins.$\r$\n$\r$\nSet the key and scale to match your song first."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
VIProductVersion "${VER}.0"
VIAddVersionKey "ProductName" "Staircase"
VIAddVersionKey "FileDescription" "Staircase installer"
VIAddVersionKey "FileVersion" "${VER}"
VIAddVersionKey "LegalCopyright" "MidasWall"
!define DLL "$COMMONFILES64\VST3\Staircase.vst3\Contents\x86_64-win\Staircase.vst3"
Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Staircase needs 64-bit Windows 10 or later." /SD IDOK
    Abort
  ${EndIf}
  SetRegView 64
FunctionEnd
Function un.onInit
  SetRegView 64
FunctionEnd
Section
  ClearErrors
  SetOutPath "$COMMONFILES64\VST3\Staircase.vst3\Contents\x86_64-win"
  SetOverwrite try
  File "${VST}/Contents/x86_64-win/Staircase.vst3"
  ${If} ${Errors}
    MessageBox MB_ICONSTOP "The plugin is in use. Close your music app and run this again." /SD IDOK
    Abort
  ${EndIf}
  SetOverwrite on
  SetOutPath "$INSTDIR"
  File staircase.ico
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKLM "${KEY}" "DisplayName" "Staircase (VST3 plugin)"
  WriteRegStr HKLM "${KEY}" "DisplayVersion" "${VER}"
  WriteRegStr HKLM "${KEY}" "Publisher" "MidasWall"
  WriteRegStr HKLM "${KEY}" "DisplayIcon" "$INSTDIR\staircase.ico"
  WriteRegStr HKLM "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKLM "${KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${KEY}" "NoRepair" 1
SectionEnd
; Removes only the files this wizard installed, then their folders if empty
Section Uninstall
  Delete "${DLL}"
  RMDir "$COMMONFILES64\VST3\Staircase.vst3\Contents\x86_64-win"
  RMDir "$COMMONFILES64\VST3\Staircase.vst3\Contents"
  RMDir "$COMMONFILES64\VST3\Staircase.vst3"
  Delete "$INSTDIR\staircase.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKLM "${KEY}"
SectionEnd
