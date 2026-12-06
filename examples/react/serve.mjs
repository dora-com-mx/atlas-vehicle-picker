import http from 'node:http';
import {readFileSync} from 'node:fs';
const assets = new Map([['/', ['text/html','index.html']],['/app.js',['text/javascript','app.js']]]);
const server = http.createServer((req,res) => {
  const asset = assets.get(req.url);
  if (!asset || req.method !== 'GET') {res.writeHead(404).end(); return;}
  res.writeHead(200, {'Content-Type':asset[0], 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'"});
  res.end(readFileSync(new URL(asset[1],import.meta.url)));
});
server.listen(Number(process.env.PORT ?? 4173),'127.0.0.1',() => console.log(`http://127.0.0.1:${server.address().port}`));
