; Closes a running Bongo Cat before its files are replaced, without asking the user to do it by hand.
; First the app is asked to quit by itself (it then lets go of the cat's port and stops its helpers);
; if it is still there after eight seconds, it is ended together with its helper processes.
; The installer runs with administrator rights, as the app does, so it is allowed to do both.
!macro customCheckAppRunning
  ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
  ${if} $R0 == 0
    DetailPrint `Closing running "${PRODUCT_NAME}"...`
    ; $INSTDIR, not $appExe: this also runs in the uninstaller, which has no such variable
    ${if} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit'
    ${endif}
    StrCpy $R1 0
    ${Do}
      Sleep 500
      IntOp $R1 $R1 + 1
      ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
      ${if} $R0 != 0
        ${ExitDo}
      ${endif}
    ${LoopUntil} $R1 >= 16
    ${if} $R0 == 0
      ; An older version does not know --quit, or the app hangs
      nsExec::Exec `taskkill /f /t /im "${APP_EXECUTABLE_FILENAME}"`
      Pop $R0
      Sleep 1000
    ${endif}
    ; The temperature helper notices within two seconds that the app is gone and lets go of its library
    Sleep 2500
  ${endif}
!macroend
