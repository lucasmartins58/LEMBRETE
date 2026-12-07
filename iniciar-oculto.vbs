' Roda o iniciar.bat sem abrir janela. Um atalho disto fica na pasta Inicializar do Windows.
Set fso = CreateObject("Scripting.FileSystemObject")
pasta = fso.GetParentFolderName(WScript.ScriptFullName)
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = pasta
sh.Run "cmd /c """ & pasta & "\iniciar.bat""", 0, False
