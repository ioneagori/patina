using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal sealed class Updates {
    const string Channel="https://github.com/ioneagori/patina/releases/latest/download/Patina-live-v1.json";
    const int Limit=2097152;
    static readonly string cache=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Patina","live-v1.json");
    public sealed class Envelope {public string signature{get;set;} public string payload{get;set;}}
    public sealed class Bundle {public int build{get;set;} public string channel{get;set;} public Dictionary<string,string> files{get;set;}}
    internal readonly Dictionary<string,byte[]> files=new Dictionary<string,byte[]>();
    int build=1029002;
    public static Bundle Verify(byte[] data){
        if(data.Length>Limit)throw new InvalidDataException();
        var json=new JavaScriptSerializer{MaxJsonLength=Limit,RecursionLimit=6};
        var envelope=json.Deserialize<Envelope>(Encoding.UTF8.GetString(data));
        var payload=Convert.FromBase64String(envelope.payload);
        var signature=Convert.FromBase64String(envelope.signature);
        using(var stream=typeof(Updates).Assembly.GetManifestResourceStream("Publisher"))
        using(var input=new StreamReader(stream))
        using(var rsa=RSA.Create()){
            // Fixed RSA-3072 PKCS#1 public key, 65537 exponent.
            var der=Convert.FromBase64String(input.ReadToEnd());
            if(der.Length!=398)throw new InvalidDataException();
            var n=new byte[384];Buffer.BlockCopy(der,9,n,0,n.Length);
            rsa.ImportParameters(new RSAParameters{Modulus=n,Exponent=new byte[]{1,0,1}});
            if(!rsa.VerifyData(payload,signature,HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1))
                throw new InvalidDataException();
        }
        var pack=json.Deserialize<Bundle>(Encoding.UTF8.GetString(payload));
        if(pack.channel!="patina-ui-1"||pack.files.Count>100||!pack.files.ContainsKey("index.html")||!pack.files.ContainsKey("app.js"))throw new InvalidDataException();
        foreach(var name in pack.files.Keys)if(!Regex.IsMatch(name,@"\A[a-z0-9-]+\.(html|js|css)\z"))throw new InvalidDataException();
        return pack;
    }
    public void Load(){
        try{
            var info=new FileInfo(cache);
            if(!info.Exists||info.Length>Limit)return;
            var pack=Verify(File.ReadAllBytes(cache));
            if(pack.build<=build)return;
            foreach(var item in pack.files)files.Add("/"+item.Key,Convert.FromBase64String(item.Value));
            build=pack.build;
        }catch{files.Clear();}
    }
    public async Task Check(){
        string tmp=cache+"."+Guid.NewGuid()+".tmp";
        try{
            using(var http=new HttpClient(new HttpClientHandler{UseCookies=false,UseDefaultCredentials=false,SslProtocols=System.Security.Authentication.SslProtocols.Tls12})){
                http.MaxResponseContentBufferSize=Limit;
                http.Timeout=TimeSpan.FromSeconds(18);
                var bytes=await http.GetByteArrayAsync(Channel);
                var next=Verify(bytes);
                if(next.build<=build)return;
                Directory.CreateDirectory(Path.GetDirectoryName(cache));
                File.WriteAllBytes(tmp,bytes);
                if(File.Exists(cache))File.Replace(tmp,cache,null);else File.Move(tmp,cache);
            }
        }catch{}finally{try{if(File.Exists(tmp))File.Delete(tmp);}catch{}}
    }
}
