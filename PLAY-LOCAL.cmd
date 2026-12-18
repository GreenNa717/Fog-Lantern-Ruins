@echo off
setlocal
title Fog Lantern Ruins v5 - Local Preview
if not exist "%~dp0dist\index.html" (
  echo dist\index.html is missing. Extract the complete build first.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:8095/ after the server starts. Keep this window open.
echo Press Ctrl+C to stop.
python -m http.server 8095 --bind 127.0.0.1 --directory "%~dp0dist"
if errorlevel 1 pause
