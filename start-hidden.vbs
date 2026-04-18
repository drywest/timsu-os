Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
strDir = fso.GetParentFolderName(WScript.ScriptFullName) & "\server"
strPort = WScript.Arguments(0)
WshShell.Run "cmd /c ""for /f """"tokens=5"""" %a in ('netstat -aon ^| findstr :" & strPort & " ^| findstr LISTENING') do taskkill /F /PID %a"" >nul 2>&1", 0, True
WScript.Sleep 500
WshShell.CurrentDirectory = strDir
WshShell.Run "cmd /c ""set PORT=" & strPort & " && node server.js"" >nul 2>&1", 0, False
