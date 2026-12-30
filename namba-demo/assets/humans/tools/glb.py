import json,struct,numpy as np
CT={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'};NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(p):
    b=open(p,'rb').read();n=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+n]);bin=b[28+n:]
    def acc(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];o=v.get('byteOffset',0)+a.get('byteOffset',0);c=NC[a['type']];d=np.dtype(CT[a['componentType']]);st=v.get('byteStride',0) or d.itemsize*c
        r=np.ndarray((a['count'],c),d,bin,o,(st,d.itemsize)).copy()
        if a.get('normalized'): r=np.maximum(r/float(np.iinfo(d).max),-1)
        return r
    return j,acc
def qmat(q):
    x,y,z,w=q/np.linalg.norm(q);return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def trs(t,q,s):
    m=np.eye(4);m[:3,:3]=qmat(np.array(q,float))*np.array(s);m[:3,3]=t;return m
class Rig:
    def __init__(s,p):
        s.j,s.acc=load(p);N=s.j['nodes'];s.N=N;s.par={}
        for i,n in enumerate(N):
            for c in n.get('children',[]):s.par[c]=i
        s.joints=s.j['skins'][0]['joints'];s.names=[N[i]['name'] for i in s.joints]
        s.ibm=s.acc(s.j['skins'][0]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float)
        s.bind={n:np.linalg.inv(m) for n,m in zip(s.names,s.ibm)}
        s.rest={N[i]['name']:(np.array(N[i].get('translation',[0,0,0]),float),np.array(N[i].get('rotation',[0,0,0,1]),float),np.array(N[i].get('scale',[1,1,1]),float)) for i in s.joints}
        s.parent={N[i]['name']:N[s.par[i]]['name'] if s.par[i] in s.joints else None for i in s.joints}
        s.anims={}
        for a in s.j['animations']:
            d={}
            for c in a['channels']:
                sm=a['samplers'][c['sampler']];d[(N[c['target']['node']]['name'],c['target']['path'])]=(s.acc(sm['input'])[:,0],s.acc(sm['output']),sm.get('interpolation','LINEAR'))
            s.anims[a['name']]=d
    def pose(s,clip=None,t=0):
        W={}
        for n in s.names:
            T,Q,S=s.rest[n]
            if clip:
                for path in('translation','rotation'):
                    k=s.anims[clip].get((n,path))
                    if k:
                        ts,v,_=k;i=min(max(np.searchsorted(ts,t)-1,0),len(ts)-1);i2=min(i+1,len(ts)-1);f=0 if i2==i else np.clip((t-ts[i])/(ts[i2]-ts[i]),0,1);a,b=v[i].astype(float),v[i2].astype(float)
                        if path=='rotation' and a@b<0:b=-b
                        r=a*(1-f)+b*f
                        if path=='rotation':Q=r/np.linalg.norm(r)
                        else:T=r
            m=trs(T,Q,S);p=s.parent[n];W[n]=W[p]@m if p else m
        return W
