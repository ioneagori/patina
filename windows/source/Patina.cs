using System;
using System.IO;
using System.Windows.Forms;
using System.Drawing;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class Patina : Form {
    readonly WebView2 web=new WebView2();
    readonly bool verify;
    readonly string path=AppDomain.CurrentDomain.BaseDirectory;
    const string Home="https://patina.local/";
    Loop meter;
    string pending;
    int queued;
    bool done=false;
    readonly Timer timeout=new Timer{Interval=19000};
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();
    [STAThread]
    static void Main(string[] args){
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Patina(args.Length==1 && args[0]=="--verify"));
    }
    Patina(bool test){
        verify=test;
        Text="Patina  ·  Music in Particles";
        Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        ClientSize=new Size(1200,800);
        MinimumSize=new Size(600,465);
        StartPosition=FormStartPosition.CenterScreen;
        BackColor=Color.White;
        web.Dock=DockStyle.Fill;
        Controls.Add(web);
        FormClosing+=(s,e)=>{done=true;StopMeter();web.Dispose();};
        Shown+=(s,e)=>Open();
        if(verify){
            ShowInTaskbar=false;Opacity=0;
            timeout.Tick+=(s,e)=>Finish("TIMEOUT");
            timeout.Start();
        }
    }
    void Finish(string result){
        if(done)return;
        if(verify)File.WriteAllText(Path.Combine(path,"check.txt"),result);
        else MessageBox.Show(result,"Patina");
        Close();
    }
    async void Open(){
        try{
            string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Patina","Player"+(verify?"Test":""));
            var env=await CoreWebView2Environment.CreateAsync(null,dir,new CoreWebView2EnvironmentOptions(verify?"--autoplay-policy=no-user-gesture-required":null));
            if(done)return;
            await web.EnsureCoreWebView2Async(env);
            var c=web.CoreWebView2;
            c.SetVirtualHostNameToFolderMapping("patina.local",Path.Combine(path,"app"),CoreWebView2HostResourceAccessKind.Deny);
            c.NavigationStarting+=(s,e)=>{
                StopMeter();
                if(!e.Uri.StartsWith(Home,StringComparison.Ordinal))e.Cancel=true;
            };
            c.NewWindowRequested+=(s,e)=>{e.Handled=true;};
            c.PermissionRequested+=(s,e)=>{if(!e.Uri.StartsWith(Home,StringComparison.Ordinal))e.State=CoreWebView2PermissionState.Deny;};
            c.WebMessageReceived+=(s,e)=>{
                if(!e.Source.StartsWith(Home,StringComparison.Ordinal))return;
                string message;
                try{message=e.TryGetWebMessageAsString();}catch{return;}
                if(message=="play" && meter==null){
                    Loop active=null;
                    active=new Loop(c.BrowserProcessId,json=>{
                        if(done || meter!=active)return;
                        System.Threading.Interlocked.Exchange(ref pending,json);
                        if(System.Threading.Interlocked.Exchange(ref queued,1)!=0)return;
                        try{BeginInvoke(new Action(()=>{
                            System.Threading.Interlocked.Exchange(ref queued,0);
                            if(!done && meter==active && web.Source.AbsoluteUri.StartsWith(Home,StringComparison.Ordinal)){
                                c.PostWebMessageAsJson(pending);
                            }
                        }));}catch(InvalidOperationException){}
                    });
                    meter=active;active.Begin();
                } else if(message=="stop")StopMeter();
                else if(verify && message.StartsWith("TEST "))Finish(message);
            };
            c.ContainsFullScreenElementChanged+=(s,e)=>{
                FormBorderStyle=c.ContainsFullScreenElement?FormBorderStyle.None:FormBorderStyle.Sizable;
                WindowState=c.ContainsFullScreenElement?FormWindowState.Maximized:FormWindowState.Normal;
            };
            c.Navigate(Home+(verify?"probe.html":"index.html"));
        }catch(Exception e){Finish("Could not open Patina. Check Microsoft Edge WebView2 Runtime.\n"+e.Message);}
    }
    void StopMeter(){
        var m=meter;meter=null;if(m!=null)m.End();
    }
}