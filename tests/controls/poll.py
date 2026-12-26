"""Comparative CPU sample for steady controls. Excludes render, browser events and simulation."""
from playwright.sync_api import sync_playwright
from statistics import median

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page()
    page.goto("http://127.0.0.1:5173/tests/controls/fixture.html")
    result = page.evaluate("""async () => {
      const {PlayerInput, gamepadReader, commandFor} = await import('/src/controls/index.ts')
      const state = {phase:'rally',server:0}
      const pad = {connected:true,index:0,id:'bench',mapping:'standard',
        axes:[0.25,-0.35,0.5,0.5],buttons:Array.from({length:16},()=>({pressed:false,value:0}))}
      const samples = {}
      for (const name of ['idle','steady','moving']) {
        const p = new PlayerInput()
        const reader = gamepadReader(p)
        const pads = name === 'idle' ? [] : [pad]
        let sum=0
        const timings=[]
        for(let i=0;i<8;i++) {
          const start=performance.now()
          for (let j=0;j<30000;j++) {
            const t=(i*30000+j)*1000/240
            if(name==='moving') pad.axes[0]=(j%200-100)/100
            reader.poll(pads,t)
            const cmd=commandFor(p.sample(t),state)
            sum+=cmd.moveX+cmd.aimZ
          }
          if(i) timings.push((performance.now()-start)*1000/30000)
        }
        samples[name]={timings,sum}
      }
      return samples
    }""")
    for name, sample in result.items():
        print(name, round(median(sample["timings"]), 3), "us per tick, checksum", round(sample["sum"], 5))
    browser.close()
