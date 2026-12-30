import {createServer} from "vite";
import {tracePlugin} from "./renderer-instrumentation.mjs";
const server=await createServer({root:process.cwd(),cacheDir:'node_modules/.vite-profile-watch',plugins:[tracePlugin()],server:{host:'127.0.0.1',port:5197,strictPort:true,hmr:false}});
await server.listen();server.printUrls();
process.on('SIGINT',async()=>{await server.close();process.exit(0)});
