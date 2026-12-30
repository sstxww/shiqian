"""Build a single offline desktop demo with the shipped dashboard and iOS controller."""
import html
from pathlib import Path

ios = Path(__file__).resolve().parents[1]
shared = ios.parent / 'app/src/main/assets'

def read(name):
    return name.read_text(encoding='utf-8')

app = read(shared / 'index.html')
style = read(shared / 'style.css') + read(ios / 'Web/ios.css') + '''
::-webkit-scrollbar {display:none}*{scrollbar-width:none}
.demo {position:fixed;inset:0;background:#11342f66;z-index:8;padding:32px;display:grid;place-items:center;backdrop-filter:blur(5px)}
.demo article{padding:24px;background:white;border-radius:24px;width:100%}
.demo article small{color:#617a70}.demo article h2{margin-top:18px}.demo article p{line-height:1.7;overflow-wrap:anywhere;font-size:14px}
.demo article button{width:100%;min-height:48px}.demo article .primary{margin-top:22px}
'''
app = app.replace('script-src \'self\'', 'script-src \'unsafe-inline\'')
app = app.replace('<link rel="stylesheet" href="style.css">','<style>'+style+'</style>')
app = app.replace('<script defer src="art.js"></script>', '').replace('<script defer src="dashboard.js"></script>', '')
app = app.replace('<script defer src="studio.js"></script>', '')
dashboard = read(shared/'dashboard.js')
mark = 'render();\nautoRun();'
assert dashboard.count(mark) == 1
dashboard = dashboard.replace(mark, '''
const demoBalances = {'星驰公益':1146.8, casa:305, OmniAI:496.2, OpenMinds:200, freegg:18.54,
                      AgentRouter:42.8, ChatflowsAI:316.57, AnyRouter:12.75};
data.sites.forEach(site=>{
  site.joined = true;
  if (Number.isFinite(demoBalances[site.name])) {
    site.balance = {total:demoBalances[site.name],unit:'$',at:Date.now()};
  }
});
saveBalance(data.sites[0],null,'network');
record(data.sites[1],'done','api');
record(data.sites[4],'visited');
''' + mark)
script = (read(ios/'Tools/preview.js')+'('+read(ios/'Web/ios.js')+',function(localStorage){\n'+
          read(shared/'art.js')+'\n'+dashboard+'\n'+read(shared/'studio.js')+'\n});')
app = app.replace('</body>','<script>'+script+'</script></body>')
out = ios.parent/'dist'
out.mkdir(exist_ok=True)
(out/'Shiqian-iOS-preview.html').write_text(read(ios/'Tools/preview.html').replace('@@APP@@',html.escape(app,quote=True)),encoding='utf-8')
