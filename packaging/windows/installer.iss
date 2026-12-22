; Build with: iscc /DVersion=1.3.0 packaging\windows\installer.iss
#ifndef Version
  #error Pass the version: /DVersion=x.y.z
#endif
#define Plugin "com.juanpena.obscontrol.sdPlugin"

[Setup]
AppId={{6E0B7E0C-3B0B-4C55-9B1E-0B5C0D7A5C11}
AppName=CTD OBS Control
AppVersion={#Version}
AppPublisher=CineTech Digital
AppPublisherURL=https://github.com/ItsLimitlezz/StreamDock-OBS
; Deck plugins live in the user's own profile: no admin prompt.
PrivilegesRequired=lowest
DefaultDirName={userappdata}\HotSpot\StreamDock\plugins\{#Plugin}
DisableDirPage=yes
DisableProgramGroupPage=yes
DirExistsWarning=no
; Kept out of the plugin folder, which is cleared on every install.
UninstallFilesDir={localappdata}\CTD OBS Control
SetupIconFile=icon.ico
WizardStyle=modern
OutputDir=..\..\dist
OutputBaseFilename=CTD-OBS-Control-{#Version}-Windows

[InstallDelete]
Type: filesandordirs; Name: "{app}"

[Files]
Source: "..\..\{#Plugin}\*"; DestDir: "{app}"; Excludes: ".DS_Store"; Flags: recursesubdirs ignoreversion

[Messages]
FinishedLabelNoIcons=CTD OBS Control is installed.%n%nQuit and reopen Streonor or StreamDock when you're off air. The actions are in the CTD group.
