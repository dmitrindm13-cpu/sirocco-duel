from playwright.sync_api import sync_playwright
import os
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 def new():
  p=b.new_page(viewport={'width':844,'height':390},has_touch=True,is_mobile=True)
  p.on('pageerror',lambda e:print('error',e))
  p.on('console',lambda m:print(m.text[:200]) if m.type=='error' else None)
  p.goto('http://localhost:8080/', wait_until='domcontentloaded');print('loaded')
  p.wait_for_timeout(1400)
  return p
 p=new()
 p.screenshot(path='lobby.jpg')
 for name in ['Compact','Heavy','Silent','Competition','Revolver','Machine','Deagle']:
  p.select_option('#pistol',name)
  assert name in p.inner_text('#title')
 p.tap('#create',timeout=5000)
 p.wait_for_selector('#copy',timeout=5000)
 code=p.locator('#msg').inner_text().split()[1]
 q=new()
 q.tap('#ember')
 q.fill('#code',code)
 q.tap('form button')
 q.wait_for_selector('#hp')
 p.wait_for_timeout(3400)
 p.screenshot(path='match.jpg')
 p.tap('#inventory button:last-child')
 p.wait_for_timeout(400)
 p.screenshot(path='pistol.jpg')
 assert p.evaluate('''async()=>{let a=new AudioContext();for(let s of ["step0","short0","mid0","big0"]){let b=await a.decodeAudioData(await (await fetch("audio/"+s+".wav")).arrayBuffer());if(!b.duration)return false}return true}''')
 p.keyboard.down('Space')
 p.wait_for_timeout(650)
 p.keyboard.up('Space')
 print('ammo',p.inner_text('#ammo'), 'other',q.inner_text('#hp'))
 assert '9 /' not in p.inner_text('#ammo')
 b.close()
