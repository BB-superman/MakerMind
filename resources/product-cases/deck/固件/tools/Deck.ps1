param([string]$Port,[string]$File=(Join-Path $PSScriptRoot '预设.txt'),[switch]$Check)
$ErrorActionPreference='Stop'
function Get-DeckLines([string]$Body){
 $items=@($Body -split "\r?\n" | ForEach-Object {($_ -split '#')[0].Trim()} | Where-Object {$_})
 if(!$items.Count){throw '配置为空'}
 foreach($item in $items){
  if($item.Length -gt 590 -or $item -cnotmatch '^(SET|RGB|POWER) [0-9A-Z ]+$'){throw "请检查这一行 $item"}
 }
 return $items
}
function Send-DeckProfile([string]$Name,[string]$Body){
 $lines=Get-DeckLines $Body
 $device=[System.IO.Ports.SerialPort]::new($Name,115200)
 $device.DtrEnable=$true
 $device.ReadTimeout=4000
 $device.WriteTimeout=3000
 try {
  $device.Open()
  Start-Sleep -Milliseconds 400
  $device.DiscardInBuffer()
  $device.WriteLine('HELLO')
  if($device.ReadLine().Trim() -ne 'MakerDeck-Mini/1' -or $device.ReadLine().Trim() -ne 'OK'){throw '未确认设备身份，已取消'}
  foreach($line in (@('DEFAULT')+@($lines)+@('COMMIT'))){
   $device.WriteLine($line)
   if($device.ReadLine().Trim() -ne 'OK'){throw "键盘拒绝了 $line"}
  }
 }finally{$device.Dispose()}
}
$body=Get-Content -LiteralPath $File -Encoding utf8 -Raw
if($Check){(Get-DeckLines $body).Count;return}
if($Port){Send-DeckProfile $Port $body;return}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form=[Windows.Forms.Form]::new()
$form.Text='MakerDeck Mini  ·  USB 配置'
$form.Size=[Drawing.Size]::new(820,650)
$box=[Windows.Forms.TextBox]::new()
$box.Multiline=$true;$box.ScrollBars='Both';$box.WordWrap=$false
$box.Font=[Drawing.Font]::new('Microsoft YaHei UI',11)
$box.Dock='Fill';$box.Text=$body -replace '\r?\n',"\r\n"
$bar=[Windows.Forms.FlowLayoutPanel]::new()
$bar.Dock='Top';$bar.Height=48;$bar.Padding=[Windows.Forms.Padding]::new(6)
$ports=[Windows.Forms.ComboBox]::new();$ports.DropDownStyle='DropDownList'
function Update-DeckPorts {
 $ports.Items.Clear()
 foreach($p in [IO.Ports.SerialPort]::GetPortNames()){[void]$ports.Items.Add($p)}
 if($ports.Items.Count -eq 1){$ports.SelectedIndex=0}
}
function Add-DeckButton($caption,$handler){
 $button=[Windows.Forms.Button]::new();$button.Text=$caption;$button.AutoSize=$true
 $button.Add_Click($handler);$bar.Controls.Add($button)
}
$bar.Controls.Add($ports)
Add-DeckButton '刷新端口' {Update-DeckPorts}
Add-DeckButton '另存配置' {
 $d=[Windows.Forms.SaveFileDialog]::new();$d.Filter='配置文本|*.txt'
 if($d.ShowDialog() -eq 'OK') {Set-Content -LiteralPath $d.FileName -Encoding utf8 -Value $box.Text}
}
Add-DeckButton '打开配置' {
 $d=[Windows.Forms.OpenFileDialog]::new();$d.Filter='配置文本|*.txt'
 if($d.ShowDialog() -eq 'OK') {$box.Text=(Get-Content -LiteralPath $d.FileName -Encoding utf8 -Raw) -replace '\r?\n',"\r\n"}
}
Add-DeckButton '写入整套配置' {
 try{
  if(!$ports.SelectedItem){throw '请先选择键盘的串口'}
  Send-DeckProfile $ports.SelectedItem $box.Text
  [void][Windows.Forms.MessageBox]::Show('键盘已确认保存，现可拔线使用。')
 }catch{[void][Windows.Forms.MessageBox]::Show($_.Exception.Message)}
}
$form.Controls.Add($box);$form.Controls.Add($bar);Update-DeckPorts
[void]$form.ShowDialog()
