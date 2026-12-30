// Optional static preview for npm start. No answer submission endpoint.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";

const assets = new Map([
  ["/index.html","text/html"], ["/style.css","text/css"], ["/lake.js","text/javascript"],
  ["/app.js","text/javascript"], ["/engine.js","text/javascript"], ["/patterns.js","text/javascript"], ["/feather.svg","image/svg+xml"]
]);
export function makeServer() {
  return createServer(async(req,res)=>{
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'");
    if(req.headers.host!=="127.0.0.1:"+req.socket.localPort)return res.writeHead(403).end();
    if(req.method!=="GET")return res.writeHead(405,{Allow:"GET"}).end();
    const path=req.url==="/" ? "/index.html" : req.url;
    if(!assets.has(path))return res.writeHead(404).end();
    try {
      const body=await readFile(new URL("."+path, import.meta.url));
      res.writeHead(200,{"Content-Type":assets.get(path)+"; charset=utf-8"}).end(body);
    } catch {
      res.writeHead(500).end();
    }
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=makeServer();
  server.listen(Number(process.env.PORT||4173),"127.0.0.1",()=>console.log("Proust.md   http://127.0.0.1:"+server.address().port));
}
