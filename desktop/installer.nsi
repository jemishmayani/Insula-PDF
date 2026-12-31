; Windows installer for Insula PDF. Installs for the current user, so no administrator password is needed.
Unicode true
!include MUI2.nsh
!include x64.nsh
!include FileFunc.nsh
!include WinMessages.nsh
!define APP "Insula PDF"
!define EXE "Insula PDF.exe"
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\InsulaPDF"
Name "${APP}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Insula PDF"
InstallDirRegKey HKCU "Software\InsulaPDF" "Folder"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
VIProductVersion "1.10.0.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP} installer"
VIAddVersionKey "FileVersion" "1.10.0"
VIAddVersionKey "LegalCopyright" "Copyright 2026 Dr Jemish Mayani"
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Open Insula PDF now"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Insula PDF needs a 64-bit version of Windows 10 or 11."
    Abort
  ${EndIf}
FunctionEnd

!macro CloseCheck un
Function ${un}CloseCheck
  retry:
  IfFileExists "$INSTDIR\${EXE}" 0 done
  ClearErrors
  FileOpen $0 "$INSTDIR\${EXE}" a
  IfErrors 0 free
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Insula PDF is open. Save your work, close it, then press Retry." IDRETRY retry
  Abort
  free:
  FileClose $0
  done:
FunctionEnd
!macroend
!insertmacro CloseCheck ""
!insertmacro CloseCheck "un."

Section
  Call CloseCheck
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Insula PDF.lnk" "$INSTDIR\${EXE}"
  CreateShortcut "$DESKTOP\Insula PDF.lnk" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "Software\InsulaPDF" "Folder" "$INSTDIR"
  ; Offer Insula in "Open with" and in Default apps. Windows leaves the choice of default to the person.
  WriteRegStr HKCU "Software\Classes\InsulaPDF.Document" "" "PDF document"
  WriteRegStr HKCU "Software\Classes\InsulaPDF.Document\DefaultIcon" "" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "Software\Classes\InsulaPDF.Document\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
  WriteRegStr HKCU "Software\Classes\.pdf\OpenWithProgids" "InsulaPDF.Document" ""
  WriteRegStr HKCU "Software\Classes\InsulaPDF.Book" "" "E-book"
  WriteRegStr HKCU "Software\Classes\InsulaPDF.Book\DefaultIcon" "" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "Software\Classes\InsulaPDF.Book\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
  WriteRegStr HKCU "Software\Classes\.epub\OpenWithProgids" "InsulaPDF.Book" ""
  WriteRegStr HKCU "Software\InsulaPDF\Capabilities\FileAssociations" ".epub" "InsulaPDF.Book"
  WriteRegStr HKCU "Software\Classes\.mobi\OpenWithProgids" "InsulaPDF.Book" ""
  WriteRegStr HKCU "Software\InsulaPDF\Capabilities\FileAssociations" ".mobi" "InsulaPDF.Book"
  WriteRegStr HKCU "Software\Classes\.azw3\OpenWithProgids" "InsulaPDF.Book" ""
  WriteRegStr HKCU "Software\InsulaPDF\Capabilities\FileAssociations" ".azw3" "InsulaPDF.Book"
  WriteRegStr HKCU "Software\Classes\.fb2\OpenWithProgids" "InsulaPDF.Book" ""
  WriteRegStr HKCU "Software\InsulaPDF\Capabilities\FileAssociations" ".fb2" "InsulaPDF.Book"
  WriteRegStr HKCU "Software\Classes\.cbz\OpenWithProgids" "InsulaPDF.Book" ""
  WriteRegStr HKCU "Software\InsulaPDF\Capabilities\FileAssociations" ".cbz" "InsulaPDF.Book"
  WriteRegStr HKCU "Software\InsulaPDF\Capabilities" "ApplicationName" "${APP}"
  WriteRegStr HKCU "Software\InsulaPDF\Capabilities" "ApplicationDescription" "Read, annotate, edit, sign and protect PDFs"
  WriteRegStr HKCU "Software\InsulaPDF\Capabilities\FileAssociations" ".pdf" "InsulaPDF.Document"
  WriteRegStr HKCU "Software\RegisteredApplications" "Insula PDF" "Software\InsulaPDF\Capabilities"
  WriteRegStr HKCU "${UN}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "1.10.0"
  WriteRegStr HKCU "${UN}" "Publisher" "Dr Jemish Mayani"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${UN}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UN}" "NoModify" 1
  WriteRegDWORD HKCU "${UN}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UN}" "EstimatedSize" $0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
  Call un.CloseCheck
  ; Only the files that were installed are removed, in case the folder was shared with something else.
  !include "${LIST}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Insula PDF.lnk"
  Delete "$DESKTOP\Insula PDF.lnk"
  DeleteRegKey HKCU "${UN}"
  DeleteRegKey HKCU "Software\InsulaPDF"
  DeleteRegKey HKCU "Software\Classes\InsulaPDF.Document"
  DeleteRegValue HKCU "Software\Classes\.pdf\OpenWithProgids" "InsulaPDF.Document"
  DeleteRegKey HKCU "Software\Classes\InsulaPDF.Book"
  DeleteRegValue HKCU "Software\Classes\.epub\OpenWithProgids" "InsulaPDF.Book"
  DeleteRegValue HKCU "Software\Classes\.mobi\OpenWithProgids" "InsulaPDF.Book"
  DeleteRegValue HKCU "Software\Classes\.azw3\OpenWithProgids" "InsulaPDF.Book"
  DeleteRegValue HKCU "Software\Classes\.fb2\OpenWithProgids" "InsulaPDF.Book"
  DeleteRegValue HKCU "Software\Classes\.cbz\OpenWithProgids" "InsulaPDF.Book"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Insula PDF"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
