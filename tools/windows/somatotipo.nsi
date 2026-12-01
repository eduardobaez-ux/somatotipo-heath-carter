; Windows installer for Somatotipo Heath–Carter (NSIS 3, Unicode).
; Built by tools/build_windows.mjs, which defines VERSION, APPDIR, OUTFILE and ICON.
; Per-user install (no administrator rights): %LOCALAPPDATA%\Programs\SomatotipoHeathCarter
; The app runs offline from file:// in Microsoft Edge (app window) or the default browser.
; SPDX-License-Identifier: MIT

Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user
ManifestDPIAware true

!define APPNAME "Somatotipo Heath-Carter"
!define APPKEY  "SomatotipoHeathCarter"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPKEY}"

Name "Somatotipo Heath–Carter ${VERSION}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APPKEY}"
InstallDirRegKey HKCU "Software\${APPKEY}" "InstallDir"
BrandingText "Somatotipo Heath–Carter ${VERSION} · MIT"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Somatotipo Heath-Carter"
VIAddVersionKey "FileDescription" "Instalador de Somatotipo Heath-Carter"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MIT License"

!include "MUI2.nsh"
!include "FileFunc.nsh"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Instalar Somatotipo Heath–Carter ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Aplicación de código abierto para calcular, visualizar y comparar el somatotipo antropométrico Heath–Carter.$\r$\n$\r$\nNo requiere permisos de administrador, Python ni conexión a internet. Los datos se procesan solo en este computador.$\r$\n$\r$\nPresione Siguiente para continuar."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Abrir Somatotipo Heath–Carter"
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchApp

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${APPDIR}\LICENSE"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"

Var EDGE

!macro RemoveAppFiles
  RMDir /r "$INSTDIR\src"
  RMDir /r "$INSTDIR\docs"
  RMDir /r "$INSTDIR\templates"
  RMDir /r "$INSTDIR\examples"
  RMDir /r "$INSTDIR\assets"
  Delete "$INSTDIR\index.html"
  Delete "$INSTDIR\app.bundle.js"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\README.en.md"
  Delete "$INSTDIR\CITATION.cff"
!macroend

; Finds Microsoft Edge (present on Windows 10/11); empty when not installed.
!macro FindEdge
  StrCpy $EDGE ""
  IfFileExists "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe" 0 +2
    StrCpy $EDGE "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe"
  StrCmp $EDGE "" 0 +3
  IfFileExists "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe" 0 +2
    StrCpy $EDGE "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe"
!macroend

; Shortcut: Edge in its own app window when available, otherwise index.html in the default browser.
!macro MakeShortcut LNK
  StrCmp $EDGE "" +3
    CreateShortCut "${LNK}" "$EDGE" '--app="$INSTDIR\index.html"' "$INSTDIR\assets\icono.ico" 0 SW_SHOWNORMAL "" "Calcular, visualizar y comparar el somatotipo antropométrico"
    Goto +2
    CreateShortCut "${LNK}" "$INSTDIR\index.html" "" "$INSTDIR\assets\icono.ico" 0 SW_SHOWNORMAL "" "Calcular, visualizar y comparar el somatotipo antropométrico"
!macroend

Section "Programa" SecMain
  SectionIn RO
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  ; replace a previous version (browser data are not touched)
  !insertmacro RemoveAppFiles
  File /r "${APPDIR}\*.*"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"

  !insertmacro FindEdge
  !insertmacro MakeShortcut "$DESKTOP\${APPNAME}.lnk"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  !insertmacro MakeShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk"
  CreateShortCut "$SMPROGRAMS\${APPNAME}\Abrir en el navegador predeterminado.lnk" "$INSTDIR\index.html" "" "$INSTDIR\assets\icono.ico" 0
  CreateShortCut "$SMPROGRAMS\${APPNAME}\Ejemplos y plantillas.lnk" "$INSTDIR\examples"
  CreateShortCut "$SMPROGRAMS\${APPNAME}\Desinstalar ${APPNAME}.lnk" "$INSTDIR\Desinstalar.exe"

  WriteRegStr HKCU "Software\${APPKEY}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "Somatotipo Heath–Carter"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\assets\icono.ico"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "Somatotipo Heath-Carter (MIT)"
  WriteRegStr HKCU "${UNINSTKEY}" "URLInfoAbout" "https://github.com/eduardobaez-ux/somatotipo-heath-carter"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegStr HKCU "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Desinstalar.exe" /S'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" $0
SectionEnd

Function LaunchApp
  ExecShell "open" "$DESKTOP\${APPNAME}.lnk"
FunctionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  ; remove only what the installer wrote (safe even if the folder was shared with other files)
  !insertmacro RemoveAppFiles
  Delete "$INSTDIR\Desinstalar.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\${APPKEY}"
SectionEnd
