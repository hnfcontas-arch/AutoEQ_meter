# TargetTune — remove o programa e os atalhos do usuário atual
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$destino = Join-Path $env:LOCALAPPDATA 'Programs\TargetTune'
$r = [System.Windows.Forms.MessageBox]::Show("Remover o TargetTune deste computador?`n`nAs medições que estão só no navegador continuam lá, mas sem o programa você não as abre. Se quiser guardá-las, abra o app antes e use 💾 Salvar.", 'TargetTune', 'YesNo')
if ($r -ne 'Yes') { exit 0 }
try {
  Set-Location -LiteralPath $env:TEMP  # sair da pasta antes de apagá-la
  [Environment]::CurrentDirectory = $env:TEMP
  # encerra o servidor, se estiver rodando
  Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -like "*TargetTune\servidor.ps1*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath (Join-Path ([Environment]::GetFolderPath('Desktop')) 'TargetTune.lnk') -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path ([Environment]::GetFolderPath('Programs')) 'TargetTune') -Recurse -Force -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $destino) { Remove-Item -LiteralPath $destino -Recurse -Force }
  [void][System.Windows.Forms.MessageBox]::Show('TargetTune removido.', 'TargetTune')
} catch {
  [void][System.Windows.Forms.MessageBox]::Show("Não consegui remover tudo:`n$($_.Exception.Message)`n`nApague a pasta $destino manualmente.", 'TargetTune')
}
