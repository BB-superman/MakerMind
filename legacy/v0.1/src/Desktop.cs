using System;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
class Desktop:Form {
 [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 [STAThread] static void Main(){SetProcessDPIAware();Application.EnableVisualStyles();Application.Run(new Desktop());}
 public Desktop(){
 Text="MakerMind  0.1   /   硬件工程验证";Width=1380;Height=890;MinimumSize=new System.Drawing.Size(920,600);StartPosition=FormStartPosition.CenterScreen;
 Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
 var view=new WebView2();view.Dock=DockStyle.Fill;Controls.Add(view);
 var dir=AppDomain.CurrentDomain.BaseDirectory;
 var test=Array.IndexOf(Environment.GetCommandLineArgs(),"--self-test")>=0;
 view.CreationProperties=new CoreWebView2CreationProperties{UserDataFolder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MakerMind","WebView2")};
 Shown+=async (s,e)=>{try{
 await view.EnsureCoreWebView2Async(null);
 var url=new Uri(Path.Combine(dir,"index.html"));
 view.CoreWebView2.NavigationStarting+=(a,b)=>{if(b.Uri!=url.AbsoluteUri)b.Cancel=true;};
 view.CoreWebView2.DownloadStarting+=(a,b)=>{using(var dialog=new SaveFileDialog{Filter="JSON|*.json",FileName=Path.GetFileName(b.ResultFilePath)}){if(dialog.ShowDialog()==DialogResult.OK){b.ResultFilePath=dialog.FileName;b.Handled=true;}else b.Cancel=true;}};
 if(test)view.CoreWebView2.NavigationCompleted+=async(a,b)=>{var v=await view.ExecuteScriptAsync("document.getElementById('result').textContent");File.WriteAllText(Path.Combine(Path.GetTempPath(),"mm01-check.txt"),v);Close();};
 view.Source=url;
 }catch(Exception err){if(!test)MessageBox.Show(err.Message);Close();}};
 }
}