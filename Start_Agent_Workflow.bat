@echo off
setlocal
title ILWIR SPORTS - Multi-Agent Workflow
echo ==========================================================
echo       STARTING ILWIR SPORTS VALIDATED AGENT WORKFLOW
echo ==========================================================
echo.
echo One shared Git writer for Codex, Claude, and future agents.
echo Validation must pass before GitHub and Lovable receive changes.
echo.
set "ILWIR_WORKTREE=D:\app\ilwirsports2\_codex_work\join-hotfix"
powershell.exe -NoProfile -ExecutionPolicy Bypass -NoExit -File "%ILWIR_WORKTREE%\chatgpt_sync_loop.ps1" -ProjectPath "%ILWIR_WORKTREE%"
