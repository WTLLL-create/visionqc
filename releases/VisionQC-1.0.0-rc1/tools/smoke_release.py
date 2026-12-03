"""VisionQC RC smoke test. Run only against a fresh isolated instance."""
import datetime, getpass, hashlib, http.cookiejar, json, os, sys, urllib.error, urllib.request, uuid
from pathlib import Path

base=sys.argv[1].rstrip("/")
root=Path(__file__).resolve().parent.parent
manifest=json.loads((root/'release-samples/manifest.json').read_text('utf-8'))
stamp=uuid.uuid4().hex[:8]
class Client:
    def __init__(self):
        self.jar=http.cookiejar.CookieJar()
        self.http=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
    def request(self,url,method='GET',data=None,headers=None,expected=(200,201,204),raw=False,csrf=True):
        headers=dict(headers or {})
        if method not in ('GET','HEAD') and csrf:
            seed=self.request('/api/v1/auth/csrf')
            headers[seed['headerName']]=seed['token']
        if isinstance(data,(dict,list)):
            data=json.dumps(data).encode()
            headers['Content-Type']='application/json'
        req=urllib.request.Request(base+url,data=data,method=method,headers=headers)
        try:
            with self.http.open(req,timeout=15) as res: status=res.status;payload=res.read()
        except urllib.error.HTTPError as e: status=e.code;payload=e.read()
        assert status in expected, f'{method} {url}: HTTP {status}, expected {expected}; '+payload[:350].decode(errors='replace')
        return payload if raw else (json.loads(payload) if payload else None)
    def login(self,user,password):
        return self.request('/api/v1/auth/login','POST',{'username':user,'password':password})

anon=Client(); anon.request('/api/v1/sample-library',expected=(401,403),raw=True)
anon.request('/api/v1/sample-library/1/file',expected=(401,403),raw=True)
admin=Client()
admin.login(os.environ.get('VQC_BOOTSTRAP_USERNAME') or input('Isolated test administrator: '),
            os.environ.get('VQC_BOOTSTRAP_PASSWORD') or getpass.getpass('Isolated test password: '))
assert 'ADMIN' in admin.request('/api/v1/auth/me')['roles']
admin.request('/v3/api-docs',expected=(403,404),raw=True)
gallery=admin.request('/api/v1/sample-library')
assert gallery['total']==120 and gallery['normal']==60 and len(gallery['groups'])==6
first=manifest['items'][0]; sample=root/'release-samples/images'/first['filename']; blob=sample.read_bytes()
assert hashlib.sha256(admin.request('/api/v1/sample-library/1/file',raw=True)).hexdigest()==first['sha256']
blind=admin.request('/api/v1/sample-library/blind')
assert blind['total']==120 and all(set(x)=={'id','code','categoryLabel'} for x in blind['items'])
norm=[x['id'] for x in manifest['items'] if x['normal']][:2]
bad=[x['id'] for x in manifest['items'] if not x['normal']][:2]
votes=[{'id':i,'predicted':p} for i,p in zip(norm+bad,('NORMAL','DEFECT','DEFECT','NORMAL'))]
admin.request('/api/v1/sample-library/score','POST',{'decisions':votes},expected=(403,),raw=True,csrf=False)
score=admin.request('/api/v1/sample-library/score','POST',{'decisions':votes})
assert (score['tp'],score['tn'],score['fp'],score['fn'],score['accuracy'],score['answered'],score['total'])==(1,1,1,1,.5,4,120)
admin.request('/api/v1/sample-library/score','POST',{'decisions':[votes[0],votes[0]]},expected=(400,),raw=True)
print('PASS authentication/CSRF, VisA 120 images, known-answer correctness and duplicate decision check')
staff={}
for role in ('INSPECTOR','REVIEWER'):
    username=role.lower()+stamp
    password='SmokeA1'+uuid.uuid4().hex
    created=admin.request('/api/v1/users','POST',{'username':username,'password':password,'displayName':'Release smoke '+role,'role':role})
    assert 'password' not in created
    user=Client();user.login(username,password);staff[role]=(user,created['id'])
inspector,inspector_id=staff['INSPECTOR']; reviewer,_=staff['REVIEWER']
inspector.request('/api/v1/users',expected=(403,),raw=True)
device=admin.request('/api/v1/devices','POST',{'deviceCode':'QA-'+stamp,'deviceName':'Release smoke test capture','description':'isolated test'})
batch=admin.request('/api/v1/batches','POST',{'batchCode':'QA-'+stamp,'deviceId':device['id'],'productType':'VisA','captureDate':datetime.date.today().isoformat()})
boundary='vqc'+uuid.uuid4().hex
part=(f'--{boundary}\r\nContent-Disposition: form-data; name="files"; filename="sample.jpg"\r\nContent-Type: image/jpeg\r\n\r\n').encode()+blob+f'\r\n--{boundary}--\r\n'.encode()
def upload():
    return admin.request('/api/v1/images/upload/'+str(batch['id']),'POST',part,{'Content-Type':'multipart/form-data; boundary='+boundary})
assert upload()[0]['success']
assert upload()[0]['duplicate']
task=admin.request('/api/v1/tasks?batchId='+str(batch['id']))['content'][0]
path='/api/v1/tasks/'+str(task['id'])
def step(who,name,v,comment='',expected=(200,)):
    return who.request(path+'/'+name,'POST',{'version':v,'comment':comment},expected=expected)
task=admin.request(path+'/assign','POST',{'version':task['version'],'inspectorId':inspector_id,'comment':'Assign smoke test'})
task=step(inspector,'start',task['version'])
img=inspector.request('/api/v1/images/'+str(task['imageId']))
cat=inspector.request('/api/v1/defect-categories')[0]
inspector.request(path+'/annotations','PUT',{'annotations':[dict(categoryId=cat['id'],x=.2,y=.2,w=.2,h=.2,imgWidth=img['width'],imgHeight=img['height'],note='Workflow smoke test only')]})
assert len(inspector.request(path+'/annotations'))==1
task=step(inspector,'submit',task['version'])
step(inspector,'approve',task['version'],expected=(403,))
task=step(reviewer,'reject',task['version'],'Please revisit the area')
task=step(inspector,'start',task['version'])
task=step(inspector,'submit',task['version'])
task=step(reviewer,'approve',task['version'],'Isolated acceptance')
assert task['status']=='APPROVED'
assert any(x['action']=='REJECT' for x in reviewer.request(path+'/history'))
assert inspector.request('/api/v1/images/'+str(task['imageId'])+'/file',raw=True).startswith(b'\xff\xd8')
print('PASS real users, role separation, JPEG upload and deduplication, allocation, annotation persistence, submit/reject/rework/approve, audit trail')
