"""Build with Python 3.10 x64 and its standard Windows Installer library."""
from pathlib import Path
import msilib as m
from msilib import schema, sequence
import zipfile
import uuid
import sys

source=Path(sys.argv[1]).resolve()
assert m.AMD64 and (source/'Patina.exe').is_file()
product='{C92799F1-56D0-4562-83D7-FBFEE3D5E389}'
upgrade='{BB3ABAC1-4894-4907-98EE-AD29FCAB1009}'
name='Patina-Windows-x64.msi'
db=m.init_database(name,schema,'Patina',product,'1.29.3','Patina')
def add(table,*rows):
    m.add_data(db,table,list(rows))
def guid(s):
    return '{'+str(uuid.uuid5(uuid.UUID(upgrade),s)).upper()+'}'
si=db.GetSummaryInformation(3)
si.SetProperty(m.PID_WORDCOUNT,10)
si.SetProperty(m.PID_PAGECOUNT,500)
si.Persist()
add('Property',('UpgradeCode',upgrade),('DefaultUIFont','Normal'),('INSTALLLEVEL','1'),('ARPNOMODIFY','1'),('SecureCustomProperties','PATINAOLD'))
add('Icon',('Patina.ico',m.Binary(str(source/'Patina.ico'))))
add('Property',('ARPPRODUCTICON','Patina.ico'))
add('Upgrade',(upgrade,None,'1.29.3',None,1,None,'PATINAOLD'))
for table in sequence.tables:
    rows=getattr(sequence,table)
    if table=='InstallUISequence':
        rows=[r for r in rows if r[2]>0]
        rows+= [('Welcome','NOT Installed AND NOT REMOVE',1250),('Complete','NOT Installed AND NOT REMOVE',1350)]
    if table=='InstallExecuteSequence':
        rows=[(a,b,1450 if a=='RemoveExistingProducts' else c) for a,b,c in rows]
    add(table,*rows)
add('TextStyle',('Normal','Segoe UI',10,0,0),('Heading','Segoe UI',16,0,1))
dlg=m.Dialog(db,'Welcome',50,50,325,154,3,'Patina','Install','Install','Cancel')
dlg.text('Title',18,14,290,30,3,r'{\Heading}Patina')
dlg.text('Copy',18,48,290,56,3,'Install Patina for this Windows account. Open it from the Start menu. Requires Windows 11 x64 and Microsoft Edge WebView2 Runtime.')
dlg.pushbutton('Install',151,115,72,22,3,'&Install','Cancel').event('EndDialog','Return')
dlg.pushbutton('Cancel',230,115,72,22,3,'Cancel','Install').event('EndDialog','Exit')
dlg=m.Dialog(db,'Complete',50,50,312,115,3,'Patina','Done','Done','Done')
dlg.text('Copy',15,20,285,48,3,'Patina is installed. Find Patina in your Start menu or on your desktop.')
dlg.pushbutton('Done',222,77,72,22,3,'Done','Done').event('EndDialog','Return')
cab=m.CAB('Patina.cab')
feature=m.Feature(db,'Player','Patina','Music in particles',1)
feature.set_current()
def folder(parent,physical,ident,name):
    return m.Directory(db,cab,parent,str(physical),ident,name,0)
base=folder(None,source,'TARGETDIR','SourceDir')
local=folder(base,'','LocalAppDataFolder','.')
programs=folder(local,'','UserPrograms','Programs')
app=folder(programs,'','INSTALLDIR','Patina')
menu=folder(base,'','ProgramMenuFolder','.')
desktop=folder(base,'','DesktopFolder','.')
files=[]
for directory in [app,folder(app,'app','Web','app'),folder(app,'source','Source','source')]:
    names=sorted(f.name for f in Path(directory.absolute).iterdir() if f.is_file())
    component='Files_'+directory.logical
    key='Key_'+directory.logical
    add('Component',(component,guid(component),directory.logical,260,None,key))
    add('FeatureComponents',('Player',component))
    add('Registry',(key,1,r'Software\Patina\Install',directory.logical,'1.29.3',component))
    directory.component=component
    for filename in names:
        fileid=directory.add_file(filename)
        if filename=='Patina.exe':
            add('Shortcut',('OpenPatina',menu.logical,'Patina',component,'[#'+fileid+']',None,'Patina music visualizer',None,'Patina.ico',0,1,app.logical))
            add('Shortcut',('DesktopPatina',desktop.logical,'Patina',component,'[#'+fileid+']',None,'Patina music visualizer',None,'Patina.ico',0,1,app.logical))
        files.append(Path(directory.absolute)/filename)
cab.commit(db)
db.Commit()
def verify(query):
    view=db.OpenView(query)
    view.Execute(None)
    rows=[]
    while True:
        rec=view.Fetch()
        if not rec:break
        rows.append(rec.GetString(1))
    return rows
assert len(verify('SELECT `File` FROM `File`'))==len(files)
assert 'Patina.cab' in verify('SELECT `Name` FROM `_Streams`')
assert len(verify('SELECT `Target` FROM `Shortcut`'))==2
with zipfile.ZipFile('Patina-Windows-x64.zip','w',compression=zipfile.ZIP_DEFLATED) as package:
    for f in files:package.write(f,'Patina Windows/'+f.relative_to(source).as_posix())
with zipfile.ZipFile('Patina-Windows-x64.zip') as package:
    assert package.testzip() is None
print(name,len(files),'files and both shortcuts verified')
