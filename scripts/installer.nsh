; An update asks nothing: it goes where the app already is, shows only the page with the progress bar and opens the app again.
!ifndef BUILD_UNINSTALLER
  !macro customInstallMode
    ${if} ${isUpdated}
      ${if} $hasPerUserInstallation == "1"
        StrCpy $isForceCurrentInstall "1"
      ${elseif} $hasPerMachineInstallation == "1"
        StrCpy $isForceMachineInstall "1"
      ${endif}
    ${endif}
  !macroend
!endif

!macro customInstall
  ${if} ${isUpdated}
  ${andIfNot} ${Silent}
    HideWindow
    Call StartApp
    SetErrorLevel 0
    Quit
  ${endIf}
!macroend
