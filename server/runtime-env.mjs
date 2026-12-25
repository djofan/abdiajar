import {AsyncLocalStorage} from 'node:async_hooks';
import {isIP} from 'node:net';
import {createMysqlDatabase} from './mysql-d1.mjs';

const context=new AsyncLocalStorage();
let cached;
export function runWithRuntimeEnvironment(env,callback){return context.run(env,callback);}

export function runtimeRequest(request){
 if(!process.env.VERCEL&&process.env.APP_ORIGIN){
  const publicOrigin=new URL(process.env.APP_ORIGIN);
  if(publicOrigin.protocol==='https:'&&request.headers.get('host')===publicOrigin.host&&request.headers.get('x-forwarded-proto')==='https'){
   const internal=new URL(request.url);
   return new Request(new URL(internal.pathname+internal.search,publicOrigin),request);
  }
 }
 if(!process.env.VERCEL||context.getStore())return request;
 const headers=new Headers(request.headers);
 // Vercel sets this header at its edge; never trust a caller's Cloudflare header.
 const ip=(headers.get('x-vercel-forwarded-for')||'').split(',')[0].trim();
 headers.delete('cf-connecting-ip');
 if(isIP(ip))headers.set('cf-connecting-ip',ip);
 return new Request(request,{headers});
}

export function getRuntimeEnvironment(){
 const bound=context.getStore();
 if(bound)return bound;
 const url=process.env.MYSQL_URL;
 let DB;
 if(url){
  if(!cached||cached.url!==url){
   if(cached)void cached.DB.close();
   cached={url,DB:createMysqlDatabase()};
  }
  DB=cached.DB;
 }
 return {DB,ADMIN_EMAIL:process.env.ADMIN_EMAIL,AUTH_BOOTSTRAP_TOKEN_HASH:process.env.AUTH_BOOTSTRAP_TOKEN_HASH,AUTH_BOOTSTRAP_EXPIRES_AT:process.env.AUTH_BOOTSTRAP_EXPIRES_AT,AUTH_LOCAL_HTTP:process.env.VERCEL?'false':process.env.AUTH_LOCAL_HTTP};
}
