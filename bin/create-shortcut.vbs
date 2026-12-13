Set ws = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
binDir = fso.GetParentFolderName(WScript.ScriptFullName)
rootDir = fso.GetParentFolderName(binDir)
desktop = ws.SpecialFolders("Desktop")

' 1. Create on active Desktop
Set s1 = ws.CreateShortcut(desktop & "\Shop-System.lnk")
s1.TargetPath = "wscript.exe"
s1.Arguments = """" & binDir & "\start-silent.vbs"""
s1.WorkingDirectory = rootDir
s1.Description = "Shop Management System"
s1.IconLocation = "shell32.dll,44"
s1.Save

' 2. Also create in user profile desktop if different from OneDrive desktop
userDesktop = ws.ExpandEnvironmentStrings("%USERPROFILE%") & "\Desktop"
If fso.FolderExists(userDesktop) And userDesktop <> desktop Then
    Set s2 = ws.CreateShortcut(userDesktop & "\Shop-System.lnk")
    s2.TargetPath = "wscript.exe"
    s2.Arguments = """" & binDir & "\start-silent.vbs"""
    s2.WorkingDirectory = rootDir
    s2.Description = "Shop Management System"
    s2.IconLocation = "shell32.dll,44"
    s2.Save
End If

WScript.Echo "SUCCESS: Shortcuts created."
