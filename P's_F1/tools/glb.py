import json,struct,numpy as np,io
from PIL import Image
def load(path):
    d=open(path,'rb').read(); l=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+l]); off=20+l+8; bin_=d[off:]
    def acc(i):
        a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
        n={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]; dt={5126:'<f4',5125:'<u4',5123:'<u2'}[a['componentType']]
        o=bv.get('byteOffset',0)+a.get('byteOffset',0)
        return np.frombuffer(bin_,dtype=dt,count=a['count']*n,offset=o).reshape(-1,n) if n>1 else np.frombuffer(bin_,dtype=dt,count=a['count'],offset=o)
    imgs=[]
    for im in j['images']:
        bv=j['bufferViews'][im['bufferView']]; imgs.append(Image.open(io.BytesIO(bin_[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']])).convert('RGBA'))
    meshes=[]
    for m in j['meshes']:
        p=m['primitives'][0]; at=p['attributes']
        meshes.append(dict(name=m['name'],pos=acc(at['POSITION']),nrm=acc(at['NORMAL']),uv=acc(at['TEXCOORD_0']),idx=acc(p['indices']).astype(np.int64),mat=p['material']))
    tex=[j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source'] if 'baseColorTexture' in m['pbrMetallicRoughness'] else None for m in j['materials']]
    return j,meshes,imgs,tex
if __name__=='__main__':
    j,ms,imgs,tex=load('car/file-1733501868971.glb')
    print(tex,[i.size for i in imgs])
    for k,m in enumerate(ms):
        P=m['pos']; print(k,m['name'],len(P),len(m['idx'])//3,P.min(0).round(2),P.max(0).round(2))
    for k in (3,4):
        P=ms[k]['pos']; 
        for sx in (-1,1):
            for sz in (-1,1):
                q=P[(np.sign(P[:,0]-0.15)==sx)&(np.sign(P[:,2])==sz)]; print(k,sx,sz,len(q),q.min(0).round(2),q.max(0).round(2),q.mean(0).round(2))
    for i,im in enumerate(imgs): print(i,np.asarray(im).reshape(-1,4).mean(0).round(0))
