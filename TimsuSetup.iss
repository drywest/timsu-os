[Setup]
AppName=Timsu
AppVersion=1.0
AppPublisher=Timsu
DefaultDirName=C:\Timsu
DisableProgramGroupPage=yes
DisableDirPage=yes
OutputBaseFilename=TimsuSetup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
WizardSizePercent=100
PrivilegesRequired=admin
UninstallDisplayName=Timsu

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Messages]
WelcomeLabel1=Welcome to Timsu
WelcomeLabel2=Stream With Swag%n%nThis will install the Timsu live-chat overlay plugin for OBS Studio.%n%nOBS will be closed during setup and reopened when finished.

[Files]
Source: "server\server.js"; DestDir: "{app}\server"; Flags: ignoreversion
Source: "server\package.json"; DestDir: "{app}\server"; Flags: ignoreversion
Source: "server\package-lock.json"; DestDir: "{app}\server"; Flags: ignoreversion
Source: "server\public\overlay.html"; DestDir: "{app}\server\public"; Flags: ignoreversion
Source: "server\public\badges\*"; DestDir: "{app}\server\public\badges"; Flags: ignoreversion skipifsourcedoesntexist createallsubdirs recursesubdirs
Source: "Timsu.lua"; DestDir: "{app}"; Flags: ignoreversion
Source: "Timsu.lua"; DestDir: "C:\Program Files\obs-studio\data\obs-plugins\frontend-tools\scripts"; Flags: ignoreversion
Source: "start-hidden.vbs"; DestDir: "{app}"; Flags: ignoreversion
Source: "kill-silent.vbs"; DestDir: "{app}"; Flags: ignoreversion

[Run]
Filename: "cmd.exe"; Parameters: "/c cd /d ""{app}\server"" && npm install --silent"; Flags: runhidden waituntilterminated; StatusMsg: "Installing dependencies..."

[UninstallRun]
Filename: "taskkill"; Parameters: "/F /IM node.exe"; Flags: runhidden nowait

[UninstallDelete]
Type: filesandordirs; Name: "{app}\server\node_modules"
Type: filesandordirs; Name: "{app}"

[Code]
function OBSExePath: String;
begin
  if FileExists('C:\Program Files\obs-studio\bin\64bit\obs64.exe') then
    Result := 'C:\Program Files\obs-studio\bin\64bit\obs64.exe'
  else if FileExists('C:\Program Files (x86)\obs-studio\bin\64bit\obs64.exe') then
    Result := 'C:\Program Files (x86)\obs-studio\bin\64bit\obs64.exe'
  else
    Result := '';
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Result := '';
  Exec('taskkill', '/F /IM obs64.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('taskkill', '/F /IM obs32.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('taskkill', '/F /IM node.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Sleep(1500);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ObsExe: String;
  ResultCode: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    ObsExe := OBSExePath;
    if ObsExe <> '' then
      Exec(ObsExe, '', '', SW_SHOW, ewNoWait, ResultCode);
  end;
end;

function InitializeSetup: Boolean;
var
  NodeResult: Integer;
begin
  Result := True;
  Exec('cmd.exe', '/c where node', '', SW_HIDE, ewWaitUntilTerminated, NodeResult);
  if NodeResult <> 0 then
  begin
    MsgBox('Node.js is required but not installed.' + #13#10 + #13#10 +
           'Download it from https://nodejs.org' + #13#10 +
           'Then run this setup again.', mbError, MB_OK);
    Result := False;
  end;
end;
