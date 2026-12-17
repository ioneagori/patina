// Based on Microsoft's MIT-licensed ApplicationLoopback sample.
// The optional Computer Audio route excludes Patina and requires explicit consent.
using System;
using System.Threading;
using System.Runtime.InteropServices;
using System.Globalization;

[ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IActivation {
    void GetActivateResult(out int hr,[MarshalAs(UnmanagedType.IUnknown)]out object result);
}
[ComVisible(true),Guid("41D949AB-9862-444A-80F6-C261334DA5EB"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IHandler { [PreserveSig] int ActivateCompleted(IActivation op); }
[ComVisible(true),Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAgile { }
[ComImport,Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IClient {
    void Initialize(int mode,uint flags,long duration,long periodicity,ref Format format,IntPtr session);
    void GetBufferSize(out uint size);
    void GetStreamLatency(); void GetCurrentPadding(); void IsFormatSupported();
    void GetMixFormat(); void GetDevicePeriod();
    void Start(); void Stop(); void Reset();
    void SetEventHandle(IntPtr h);
    void GetService(ref Guid iid,[MarshalAs(UnmanagedType.IUnknown)]out object result);
}
[ComImport,Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISamples {
    void GetBuffer(out IntPtr p,out uint frames,out uint flags,out ulong pos,out ulong time);
    void ReleaseBuffer(uint frames);
    void GetNextPacketSize(out uint frames);
}
[StructLayout(LayoutKind.Sequential,Pack=2)]
struct Format {
    public ushort tag,channels;
    public uint rate,bytes;
    public ushort align,bits,extra;
}
[StructLayout(LayoutKind.Explicit,Size=24)]
struct Variant {
    [FieldOffset(0)] public ushort type;
    [FieldOffset(8)] public int size;
    [FieldOffset(16)] public IntPtr data;
}
[ComVisible(true),ClassInterface(ClassInterfaceType.None)]
public sealed class Loop : IHandler,IAgile {
    [DllImport("Mmdevapi.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern int ActivateAudioInterfaceAsync(string path,ref Guid iid,ref Variant parameters,IHandler callback,out IActivation operation);
    readonly ManualResetEvent ready=new ManualResetEvent(false);
    readonly ManualResetEvent stop=new ManualResetEvent(false);
    readonly Action<string> report;
    readonly uint process;
    readonly bool other;
    readonly Spectrum visual=new Spectrum();
    IClient client;
    int error;
    internal Loop(uint browserId,Action<string> send,bool external=false) {
        other=external;
        if(browserId==0)throw new ArgumentException("Invalid player");
        process=browserId;report=send;
    }
    public int ActivateCompleted(IActivation operation) {
        try {
            object v;
            operation.GetActivateResult(out error,out v);
            if(error>=0)client=(IClient)v;
        } catch(Exception e){error=e.HResult;}
        finally {ready.Set();}
        return 0;
    }
    internal void Begin(){
        var thread=new Thread(Run){IsBackground=true,Name="Patina output meter"};
        thread.SetApartmentState(ApartmentState.MTA);
        thread.Start();
    }
    internal void End(){stop.Set();}
    void Run(){
        ISamples reader=null;
        IActivation op=null;
        bool started=false;
        var pulse=new AutoResetEvent(false);
        var args=new Variant {type=65,size=12,data=Marshal.AllocCoTaskMem(12)};
        try{
            Marshal.WriteInt32(args.data,0,1); // process loopback
            Marshal.WriteInt32(args.data,4,(int)process);
            Marshal.WriteInt32(args.data,8,other?1:0);
            var id=typeof(IClient).GUID;
            Marshal.ThrowExceptionForHR(ActivateAudioInterfaceAsync(@"VAD\Process_Loopback",ref id,ref args,this,out op));
            if(!ready.WaitOne(6000))throw new TimeoutException();
            Marshal.ThrowExceptionForHR(error);
            if(stop.WaitOne(0))return;
            var fmt=new Format{tag=1,channels=2,rate=44100,bytes=176400,align=4,bits=16};
            client.Initialize(0,0x80060000,0,0,ref fmt,IntPtr.Zero);
            client.SetEventHandle(pulse.SafeWaitHandle.DangerousGetHandle());
            object service;
            var serviceId=typeof(ISamples).GUID;
            client.GetService(ref serviceId,out service);
            reader=(ISamples)service;
            var wait=new WaitHandle[]{stop,pulse};
            var clock=System.Diagnostics.Stopwatch.StartNew();
            long last=0;
            client.Start();started=true;
            while(WaitHandle.WaitAny(wait,80)!=0){
                uint count;
                reader.GetNextPacketSize(out count);
                bool wrote=false;
                while(count!=0){
                    IntPtr buffer;uint frames,flags;ulong position,stamp;
                    reader.GetBuffer(out buffer,out frames,out flags,out position,out stamp);
                    try{visual.Push(buffer,(int)frames,(flags & 2)!=0);wrote=true;}
                    finally{reader.ReleaseBuffer(frames);}
                    reader.GetNextPacketSize(out count);
                }
                if(!wrote)visual.Push(IntPtr.Zero,2048,true);
                if(clock.ElapsedMilliseconds-last>=18){
                    report(visual.Analyze());last=clock.ElapsedMilliseconds;
                }
            }
        }catch(Exception e){report("{\"error\":\""+e.HResult.ToString("X8")+"\"}");}
        finally{
            if(started)try{client.Stop();}catch{}
            if(reader!=null)Marshal.ReleaseComObject(reader);
            if(client!=null)Marshal.ReleaseComObject(client);
            if(op!=null)Marshal.ReleaseComObject(op);
            Marshal.FreeCoTaskMem(args.data);
            pulse.Dispose();
        }
    }
}

// Keep 46 ms in memory. Only magnitude bins, level and a 64-point graphic
// trace enter the local top-level page. No file, audio forwarding or server.
class Spectrum {
    const int N=2048;
    int head;
    readonly double[] ring=new double[N],re=new double[N],im=new double[N],window=new double[N];
    readonly double[] previous=new double[64],down=new double[256];
    readonly byte[] bins=new byte[513],line=new byte[64];
    short[] packet=new short[8192];
    public Spectrum(){
        for(int j=0;j<N;j++){
            double a=2*Math.PI*j/N;
            window[j]=.42-.5*Math.Cos(a)+.08*Math.Cos(2*a);
        }
    }
    public void Push(IntPtr p,int count,bool silent){
        if(!silent && p!=IntPtr.Zero){
            if(packet.Length<count*2)packet=new short[count*2];
            Marshal.Copy(p,packet,0,count*2);
        }else silent=true;
        for(int j=0;j<count;j++){
            ring[head]=silent?0:(packet[2*j]+packet[2*j+1])/65536.0;
            head=(head+1)&(N-1);
        }
    }
    public string Analyze(){
        double power=0;
        Array.Clear(down,0,down.Length);
        for(int i=0,j=0;i<N;i++){
            double x=ring[(head+i)&(N-1)];
            power+=x*x;down[i/8]+=x/8;
            re[j]=x*window[i];im[j]=0;
            int bit=N/2;
            while(bit!=0 && (j&bit)!=0){j^=bit;bit>>=1;}
            j|=bit;
        }
        double rms=Math.Sqrt(power/N);
        for(int span=2;span<=N;span*=2){
            double cr=Math.Cos(-2*Math.PI/span),ci=Math.Sin(-2*Math.PI/span);
            int half=span/2;
            for(int s=0;s<N;s+=span){
                double wr=1,wi=0;
                for(int a=s;a<s+half;a++){
                    int b=a+half;
                    double yr=wr*re[b]-wi*im[b],yi=wr*im[b]+wi*re[b];
                    re[b]=re[a]-yr;im[b]=im[a]-yi;re[a]+=yr;im[a]+=yi;
                    double swap=wr*cr-wi*ci;wi=wr*ci+wi*cr;wr=swap;
                }
            }
        }
        for(int i=0;i<bins.Length;i++){
            double db=10*Math.Log10((re[i]*re[i]+im[i]*im[i])/(N*N)+1e-12);
            bins[i]=(byte)Math.Max(0,Math.Min(255,(db+95)*255/75));
        }
        int origin=0;double best=double.NegativeInfinity;
        double den=Math.Max(.0001,2.15*rms);
        for(int i=0;i<=192;i++){
            double dot=0,sq=1e-10;
            for(int j=0;j<64;j+=2){
                double x=down[i+j];dot+=x*previous[j];sq+=x*x;
            }
            double score=dot/Math.Sqrt(sq)+.08*(down[i+2]-down[i])/den;
            if(score>best){best=score;origin=i;}
        }
        for(int j=0;j<64;j++){
            previous[j]=Math.Tanh(down[origin+j]/den);
            line[j]=(byte)Math.Round(128+127*previous[j]);
        }
        return "{\"rms\":"+rms.ToString("G6",CultureInfo.InvariantCulture)+",\"bins\":\""+Convert.ToBase64String(bins)+"\",\"line\":\""+Convert.ToBase64String(line)+"\"}";
    }
}