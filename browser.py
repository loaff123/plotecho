"""Chromium product checks. No personal files or third-party fixtures."""
from contextlib import contextmanager
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import shutil
import subprocess
from hashlib import sha256
import sys

from playwright.sync_api import sync_playwright, expect
from release import ROOT, WEB, stage

@contextmanager
def site(live):
    if live:
        yield 'https://loaff123.github.io/plotecho/'
        return
    with TemporaryDirectory() as temp:
        stage(Path(temp)/'plotecho')
        handler = partial(SimpleHTTPRequestHandler, directory=temp)
        with ThreadingHTTPServer(('127.0.0.1',0), handler) as server:
            thread=Thread(target=server.serve_forever,daemon=True)
            thread.start()
            try:
                yield f'http://127.0.0.1:{server.server_port}/plotecho/'
            finally:
                server.shutdown()
                thread.join()


def exercise(browser, url, dest, width, height):
    page = browser.new_page(viewport=dict(width=width,height=height))
    page.set_default_timeout(12000)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('requestfailed', lambda r: errors.append(r.url))
    page.on('console',lambda x: errors.append(x.text) if x.type in ['warning','error'] else None)
    page.on('response',lambda r: errors.append(r.url) if r.status>=400 else None)
    page.context.on('request',lambda r: requests.append((r.method,r.url)))

    def fits():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
    def download(name):
        with page.expect_download() as pending:
            page.click('#'+name.split('.')[0])
        assert pending.value.suggested_filename==name
        assert pending.value.path().read_bytes()==(dest/'cli'/name).read_bytes(),name
    def upload(name,raw):
        page.set_input_files('#file',dict(name=name,mimeType='text/csv',buffer=raw))

    def chart():
        assert page.evaluate("""()=> {
            const g=document.querySelector('.plot').getBoundingClientRect()
            return [...document.querySelectorAll('.bar')].every(bar=>{
                const box=bar.getBoundingClientRect()
                const rects=[...bar.querySelectorAll('rect')].map(r=>r.getBoundingClientRect())
                return box.width>0 && box.top>=g.top-1 && box.bottom<=g.bottom+1 &&
                    Math.abs(rects.reduce((s,r)=>s+r.height,0)-g.height)<0.1 &&
                    rects.every(r=>r.top>=g.top-1 && r.bottom<=g.bottom+1)
            })
        }"""
        ),width
        bar=page.locator('#k12').bounding_box()
        for sign,n in [('up',885256),('same',977490),('down',841410)]:
            h=page.locator('#k12 .'+sign).bounding_box()['height']
            assert abs(h/bar['height']-n/2704156)<1e-5
    page.goto(url)
    page.wait_for_selector('#k12')
    page.reload()
    expect(page.locator('html')).to_have_attribute('lang','en')
    expect(page.locator('#full')).to_have_text('6 → 7')
    expect(page.locator('#odds')).to_contain_text('841,410')
    expect(page.locator('#tiles .chosen')).to_have_count(12)
    expect(page.locator('#outcome')).to_have_value('down')
    expect(page.get_by_role('slider',name='Plots retained')).to_have_count(1)
    fits()
    chart()
    page.screenshot(path=dest/f'en-{width}.png',full_page=True)
    for name in ['panel.csv','curve.csv','joint.csv','sensitivity.csv','report.json']:
        download(name)
    expect(page.locator('#contrast')).to_contain_text('P11')
    page.locator('#inclusion summary').click()
    expect(page.locator('#influence tr')).to_have_count(24)
    expect(page.locator('#influence tr').first).to_contain_text('11.6%')
    expect(page.locator('#influence tr').filter(has_text='P23')).to_contain_text('50.7%')
    page.locator('#inclusion summary').click()
    page.click('#next')
    expect(page.locator('#page')).to_contain_text('2 /')
    page.click('#prev')
    page.select_option('#outcome','same')
    expect(page.locator('#page')).to_contain_text('1 /')
    page.click('#k22')
    expect(page.locator('#odds')).to_contain_text('1.1%')
    page.focus('#k')
    page.keyboard.press('ArrowLeft')
    expect(page.locator('#quantity')).to_have_text('21 / 24')
    page.click('#drop')
    expect(page.locator('#exceptions')).to_contain_text('P08, P16, P23')
    page.select_option('#confidence','80')
    expect(page.locator('#floor')).to_contain_text('From 23 plots')
    page.focus('#plot7')
    page.keyboard.press('Enter')
    expect(page.locator('#plot7')).to_have_attribute('aria-pressed','true')
    expect(page.locator('#plot7')).to_be_focused()
    expect(page.locator('#exceptions')).not_to_contain_text('P08')
    page.click('#reset')
    expect(page.locator('#exceptions')).to_contain_text('P08, P16, P23')
    page.select_option('#source','P449-P462')
    expect(page.locator('#sample')).to_contain_text('P449-P462')
    page.select_option('#source','P476-P487')
    expect(page.locator('#sample')).to_contain_text('P476-P487')
    page.click('#lang')
    expect(page.locator('html')).to_have_attribute('lang','zh-CN')
    expect(page.locator('#floor')).to_contain_text('一致')
    expect(page.locator('#species')).to_contain_text('两期共有')
    page.evaluate('scrollTo(0,0)')
    chart()
    fits()
    page.screenshot(path=dest/f'zh-{width}.png',full_page=True)
    page.context.set_offline(True)
    before=len(requests)
    upload('broken.csv',(ROOT/'examples/broken.csv').read_bytes())
    expect(page.locator('#error')).to_be_visible()
    expect(page.locator('#result')).to_be_hidden()
    upload('x'*160+'.csv',(ROOT/'examples/mirror.csv').read_bytes())
    expect(page.locator('#full')).to_have_text('3 → 3')
    expect(page.locator('#odds')).to_contain_text('100%')
    fits()
    upload('empty.csv',b'plot,fixed,earlier,later\nA,1,-,-\n')
    expect(page.locator('#full')).to_have_text('0 → 0')
    expect(page.locator('#distance')).to_contain_text('—')
    expect(page.locator('#drop')).to_be_disabled()
    expect(page.locator('#inclusion')).to_be_hidden()
    if width==1366:
        rows=[([],[]) for _ in range(32)]
        for i in range(32):
            for d in (1,5,11):
                code=f'T{i}_{d}'
                rows[i][0].append(code)
                rows[(i+d)%32][1].append(code)
        data='plot,fixed,earlier,later\n'+''.join(
            f'P{i},{int(i<10)},{" ".join(a)},{" ".join(b)}\n' for i,(a,b) in enumerate(rows))
        upload('limit.csv',data.encode())
        expect(page.locator('#plot9')).to_have_attribute('aria-pressed','true')
        page.click('#plot9')
        expect(page.locator('#error')).to_contain_text('state limit')
        page.click('#recover')
        expect(page.locator('#plot9')).to_have_attribute('aria-pressed','true')
    upload('panel.csv',(dest/'cli/panel.csv').read_bytes())
    expect(page.locator('#odds')).to_contain_text('841,410')
    download('report.json')
    page.locator('#records summary').click()
    expect(page.locator('#raw tr')).to_have_count(24)
    assert requests[before:]==[],requests[before:]
    page.context.set_offline(False)
    for name in WEB:
        if name=='.nojekyll':
            continue
        data=page.evaluate("""async name=>{
            const r=await fetch(name,{cache:'no-store'})
            if(!r.ok) throw Error(name)
            return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())))
        }""",name)
        assert bytes(data)==sha256((ROOT/name).read_bytes()).digest(),name
    assert not errors,errors
    assert all(m=='GET' and u.startswith(url) for m,u in requests),requests
    page.close()
    print('PASS',width,height,'assets, layout, keyboard, language, plot geometry, file privacy, downloads')


if __name__=='__main__':
    output=Path(sys.argv[1]).resolve()
    output.mkdir(parents=True)
    subprocess.run(['node','cli.mjs','demo',output/'cli'],cwd=ROOT,
                   check=True,stdout=subprocess.DEVNULL)
    with site('--live' in sys.argv) as base, sync_playwright() as p:
        with p.chromium.launch(executable_path=shutil.which('chromium')) as b:
            print(base,b.version)
            for view in [(1366,900),(390,844),(320,720),(768,1024)]:
                exercise(b,base,output,*view)
