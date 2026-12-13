from playwright.sync_api import sync_playwright
import base64,pathlib,os
out=pathlib.Path('GLB')
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox'])
 p=b.new_page()
 p.on('pageerror',lambda e:print(e))
 p.goto('http://localhost:8080/export.html')
 p.wait_for_function('window.build !== undefined')
 for i,name in enumerate(['AK','AWP','M9','Butterfly','Deagle','Glove','Tide','Ember','Compact','Heavy','Silent','Competition','Revolver','Machine']):
  for s in range(6 if i<6 else 1):
   data=base64.b64decode(p.evaluate('([i,s])=>build(i,s)',[i,s]))
   assert data[:4]==b'glTF'
   (out/(name+'_'+str(s)+'.glb')).write_bytes(data)
