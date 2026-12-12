@echo off
rem Runs the game with Godot 4.8+. Extra arguments are passed to the game, e.g.
rem   "Play Close Encounters.bat" --seed 42
setlocal
set "HERE=%~dp0"
if defined GODOT goto run
where godot >nul 2>nul && (set "GODOT=godot" & goto run)
for %%D in ("%HERE%" "%USERPROFILE%\Downloads\" "%USERPROFILE%\Desktop\" "C:\Godot\" "%LOCALAPPDATA%\Godot\") do (
  for %%F in ("%%~D*Godot_v4*win64.exe") do (
    echo %%~nxF | findstr /i "console" >nul || set "GODOT=%%~fF"
  )
)
if defined GODOT goto run
echo Could not find Godot 4. Download it from https://godotengine.org/download/windows/
echo then put the .exe in this folder, in Downloads, or set GODOT to its full path.
pause
exit /b 1
:run
"%GODOT%" --path "%HERE%" -- %*
if errorlevel 1 pause
