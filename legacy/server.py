"""Private two-player rooms. All game rules run on this process."""
import asyncio,json,math,os,secrets,time
from pathlib import Path
from aiohttp import web, WSMsgType
root=Path(__file__).parent/'public'
walls=json.loads((root/'map.json').read_text())
rooms={}
# Game balance: interval, points, capacity, cooldown
stats=[(.113,27,24,1.6),(1.1,100,5,2),(.38,55,0,0),(.31,45,0,0),(.25,41,9,1.2),(.19,27,14,1.2),(.31,50,8,1.5),(.22,30,12,1.2),(.2,34,13,1.25),(.45,64,6,1.7),(.1,19,18,1.45)]
clock=time.monotonic

def blocked(x,z):
    return any(abs(x-a)<w/2+.35 and abs(z-b)<d/2+.35 for a,b,w,d,h in walls)

def clear(x,z,dx,dz,t):
    for a,b,w,d,h in walls:
        u,v=sorted(((a-w/2-x)/(dx or 1e-10),(a+w/2-x)/(dx or 1e-10)))
        s,r=sorted(((b-d/2-z)/(dz or 1e-10),(b+d/2-z)/(dz or 1e-10)))
        if max(0,u,s)<min(t,v,r): return False
    return True

class Player:
    def __init__(self,ws,side,skin):
        self.ws,self.side,self.skin=ws,side,skin
        self.score=self.seq=0
        self.reset()
    def reset(self):
        self.x,self.z,self.yaw,self.pitch=0,19*(1-2*self.side),math.pi*self.side,0
        self.hp,self.dx,self.dz,self.fire,self.weapon=100,0,0,False,0
        self.ammo=[s[2] for s in stats]
        self.reload=self.delay=0
    def control(self,m,now):
        self.dx,self.dz,self.yaw,self.pitch=[max(-lim,min(lim,float(m[k]))) for k,lim in zip(('dx','dz','yaw','pitch'),(1,1,10000,1.4))]
        self.fire=bool(m.get('fire'))
        i=int(m['weapon'])
        if 0<=i<len(stats) and self.weapon!=i:
            self.weapon=i
            self.delay=max(self.delay,now+.22)
            self.reload=0
        if m.get('reload'):self.refill(now)
    def refill(self,now):
        i=self.weapon
        if not self.reload and self.ammo[i]<stats[i][2]:self.reload=now+stats[i][3]
    def move(self,dt,now):
        if self.reload and now>=self.reload:
            self.ammo[self.weapon]=stats[self.weapon][2]
            self.reload=0
        f=dt*(5.8 if self.weapon in (2,3) else 4.6)/max(1,math.hypot(self.dx,self.dz))
        x,z=self.x+self.dx*f,self.z+self.dz*f
        if not blocked(x,self.z):self.x=x
        if not blocked(self.x,z):self.z=z
    def shoot(self,q,now):
        if not self.fire or self.delay>now or self.reload:return
        i=self.weapon
        rate,points,cap,_=stats[i]
        if cap and not self.ammo[i]:
            self.refill(now)
            return
        self.seq+=1
        self.delay=now+rate
        if cap:self.ammo[i]-=1
        dx,dz=-math.sin(self.yaw),-math.cos(self.yaw)
        x,z=q.x-self.x,q.z-self.z
        t=dx*x+dz*z
        if 0<t<(2 if not cap else 70) and abs(x*dz-z*dx)<.405 and 0<1.5+math.tan(self.pitch)*t<1.91 and clear(self.x,self.z,dx,dz,t):
            q.hp=max(0,q.hp-points)
    def state(self):
        return [self.x,self.z,self.yaw,self.hp,self.score,self.weapon,self.skin,self.seq,self.ammo[self.weapon],bool(self.reload)]

class Room:
    def __init__(self):
        self.players={}
        self.start=0
        self.winner=-1
    def tick(self,now,dt):
        p=self.players
        if len(p)==2 and now>=self.start:
            if self.winner>=0:
                if p[self.winner].score>=5:
                    for a in p.values():a.score=0
                for a in p.values():a.reset()
                self.winner=-1
                self.start=now+2
            else:
                for a in p.values():a.move(dt,now)
                for i in secrets.choice(((0,1),(1,0))):
                    p[i].shoot(p[1-i],now)
                    if not p[1-i].hp:
                        self.winner=i
                        p[i].score+=1
                        self.start=now+(5 if p[i].score>=5 else 2.5)
                        break
        return json.dumps(dict(players={i:a.state() for i,a in p.items()},wait=max(0,math.ceil(self.start-now)),winner=self.winner))

async def loop(app):
    async def run():
        last=clock()
        while True:
            await asyncio.sleep(.02)
            now=clock()
            sends=[]
            for room in list(rooms.values()):
                msg=room.tick(now,min(.08,now-last))
                sends.extend(a.ws.send_str(msg) for a in room.players.values())
            last=now
            if sends:await asyncio.gather(*sends,return_exceptions=True)
    task=asyncio.create_task(run())
    yield
    task.cancel()
    await asyncio.gather(task,return_exceptions=True)

async def socket(req):
    ws=web.WebSocketResponse(heartbeat=12,max_msg_size=2048)
    await ws.prepare(req)
    room=None
    player=None
    try:
        data=await asyncio.wait_for(ws.receive_json(),10)
        code=str(data['code'])
        side=int(data['side'])
        if side not in (0,1):return ws
        if not code:
            while True:
                code=str(100000+secrets.randbelow(900000))
                if code not in rooms:break
            rooms[code]=Room()
        room=rooms.get(code)
        if room is None or side in room.players:
            await ws.send_json(dict(error='Команда занята. Выбери другую.' if room else 'Нет такой комнаты. Проверь код.'))
            return ws
        player=Player(ws,side,int(data['skin'])%6)
        room.players[side]=player
        room.start=clock()+3
        await ws.send_json(dict(code=code,side=side))
        async for msg in ws:
            if msg.type!=WSMsgType.TEXT:break
            player.control(msg.json(),clock())
    except (TimeoutError,ValueError,KeyError,TypeError,OverflowError,ConnectionError):pass
    finally:
        if room and player:
            del room.players[side]
            if not room.players:rooms.pop(code,None)
            else:
                other=room.players[1-side]
                other.reset()
                other.score=0
                room.winner=-1
                room.start=0
    return ws

app=web.Application()
app.cleanup_ctx.append(loop)
app.router.add_get('/ws',socket)
async def index(req):return web.FileResponse(root/'index.html')
app.router.add_get('/',index)
app.router.add_static('/',root)
if __name__=='__main__':web.run_app(app,port=int(os.getenv('PORT',8080)))
