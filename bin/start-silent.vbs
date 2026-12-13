Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
binDir = fso.GetParentFolderName(WScript.ScriptFullName)
rootDir = fso.GetParentFolderName(binDir)
WshShell.Environment("PROCESS")("NODE_SKIP_PLATFORM_CHECK") = "1"
nodePath = binDir & "\runtime\node.exe"
If Not fso.FileExists(nodePath) Then
    nodePath = "node"
End If
WshShell.Run """" & nodePath & """ """ & binDir & "\launch.js"" --silent", 0, False
Set WshShell = Nothing
