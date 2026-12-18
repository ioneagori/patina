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
    System.Threading.Tasks.Task checking;
    int queued;
    bool done=false;
    readonly Timer timeout=new Timer{Interval=19000};
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern uint SetThreadExecutionState(uint flags);
    const uint Continuous=0x80000000, DisplayRequired=2, SystemRequired=1;
    bool displayRequested, displayHeld;
    // Set and clear the power request on the same UI thread.
    void UpdateDisplay(bool request){
        displayRequested=request;
        bool hold=request && !done && WindowState!=FormWindowState.Minimized;
        if(hold==displayHeld)return;
        if(SetThreadExecutionState(hold ? Continuous|DisplayRequired|SystemRequired : Continuous)!=0)
            displayHeld=hold;
    }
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
        Resize+=(s,e)=>UpdateDisplay(displayRequested);
        FormClosing+=(s,e)=>{done=true;UpdateDisplay(false);StopMeter();web.Dispose();};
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
            bool patched=false;
            if(!verify && checking==null){
                var updates=new Updates();
                updates.Load();
                if(updates.files.Count>0){
                    patched=true;
                    c.AddWebResourceRequestedFilter(Home+"*",CoreWebView2WebResourceContext.All);
                    c.WebResourceRequested+=(s,e)=>{
                        var url=new Uri(e.Request.Uri);
                        if(!url.AbsoluteUri.StartsWith(Home,StringComparison.Ordinal))return;
                        byte[] bytes;
                        var key=url.AbsolutePath;
                        var mime=key.EndsWith(".js")?"text/javascript":key.EndsWith(".css")?"text/css":"text/html";
                        e.Response=updates.files.TryGetValue(key,out bytes)
                            ?env.CreateWebResourceResponse(new MemoryStream(bytes,false),200,"OK","Content-Type: "+mime+"; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff")
                            :env.CreateWebResourceResponse(null,404,"Missing","");
                    };
                }
                checking=System.Threading.Tasks.Task.Run(()=>updates.Check());
            }
            if(!patched)c.SetVirtualHostNameToFolderMapping("patina.local",Path.Combine(path,"app"),CoreWebView2HostResourceAccessKind.Deny);
            await c.AddScriptToExecuteOnDocumentCreatedAsync(
                "if (window.top === window && location.origin === 'https://patina.local') window.patinaDisplayControl=true;");
            if(done)return;
            c.ProcessFailed+=(s,e)=>{
                if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited ||
                   e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited)UpdateDisplay(false);
            };
            c.NavigationStarting+=(s,e)=>{
                UpdateDisplay(false);
                StopMeter();
                if(!e.Uri.StartsWith(Home,StringComparison.Ordinal))e.Cancel=true;
            };
            c.NewWindowRequested+=(s,e)=>{e.Handled=true;};
            c.PermissionRequested+=(s,e)=>{if(!e.Uri.StartsWith(Home,StringComparison.Ordinal))e.State=CoreWebView2PermissionState.Deny;};
            c.WebMessageReceived+=(s,e)=>{
                if(!e.Source.StartsWith(Home,StringComparison.Ordinal))return;
                string message;
                try{message=e.TryGetWebMessageAsString();}catch{return;}
                if(message=="display:on" || message=="display:off"){
                    UpdateDisplay(message=="display:on");
                    return;
                }
                if(message=="play" || message=="computer"){
                    StopMeter();
                    bool other=message=="computer";
                    if(other && MessageBox.Show(this,"Analyze sound from other apps on this computer? Audio stays on this device. Click Computer Audio again to stop.","Patina",MessageBoxButtons.OKCancel,MessageBoxIcon.Information)!=DialogResult.OK){
                        c.PostWebMessageAsJson("{\"error\":\"cancelled\"}");return;
                    }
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
                    },other);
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
