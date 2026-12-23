import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { createServer as vite } from 'vite';

const backend=resolve('../Task_Flow_Be');
const requireBackend=createRequire(resolve(backend,'package.json'));
const { Client }=requireBackend('pg');
process.loadEnvFile(resolve(backend,'.env'));
const admin=new Client({connectionString:process.env.DATABASE_URL});
const database='taskflow_ui_'+randomUUID().replaceAll('-','');
let created=false, db, app, http, sockets, collaboration, closePool, finishNotes;
try{
  await admin.connect();
  await admin.query('CREATE DATABASE '+database);
  created=true;
  const url=new URL(process.env.DATABASE_URL);
  url.pathname='/'+database;
  url.searchParams.delete('database');
  process.env.DATABASE_URL=url.href;
  db=new Client({connectionString:url.href});
  await db.connect();
  if((await db.query('SELECT current_database() AS name')).rows[0].name!==database)throw Error('Database isolation check failed');
  const migrations=resolve(backend,'prisma/migrations');
  for(const path of (await readdir(migrations)).filter(p=>/^\d/.test(p)).sort()){
    await db.query(await readFile(resolve(migrations,path,'migration.sql'),'utf8'));
  }
  http=createServer();
  http.listen(0,'127.0.0.1');
  await once(http,'listening');
  const target='http://127.0.0.1:'+http.address().port;
  process.env.TASK_FLOW_BACKEND=target;
  app=await vite({server:{host:'127.0.0.1',port:0,proxy:{'/api':target,'/socket.io':{target,ws:true},'/collaboration':{target,ws:true}}}});
  await app.listen();
  const origin=app.resolvedUrls.local[0].replace(/\/$/,'');
  Object.assign(process.env,{CLIENT_ORIGIN:origin,AI_PROVIDER:'stub',COOKIE_SECURE:'false',COOKIE_SAMESITE:'lax',LOGIN_RATE_LIMIT_MAX:'100',REGISTER_RATE_LIMIT_MAX:'100'});
  const { register }=requireBackend('tsx/esm/api');
  register();
  const importTs=path=>import(pathToFileURL(path).href);
  const { default:router }=await importTs(resolve(backend,'src/app.ts'),import.meta.url);
  const { initializeSocket }=await importTs(resolve(backend,'src/config/socket.ts'),import.meta.url);
  const { initializeHocuspocus,shutdownHocuspocus }=await importTs(resolve(backend,'src/config/hocuspocus.ts'),import.meta.url);
  const { prisma }=await importTs(resolve(backend,'src/config/database.ts'),import.meta.url);
  const { closeSessionPool }=await importTs(resolve(backend,'src/config/session.ts'),import.meta.url);
  closePool=async()=>{await prisma.$disconnect();await closeSessionPool()};
  finishNotes=shutdownHocuspocus;
  http.on('request',router);
  sockets=initializeSocket(http);
  collaboration=initializeHocuspocus(http);
  const child=spawn(process.execPath,[resolve('node_modules/@playwright/test/cli.js'),'test',...process.argv.slice(2)],{
    stdio:'inherit',env:{...process.env,TASK_FLOW_TEST_URL:origin},
  });
  const [code]=await once(child,'exit');
  process.exitCode=code??1;
}finally{
  if(collaboration)await finishNotes();
  if(sockets)await new Promise(resolve=>sockets.close(resolve));
  if(http?.listening)await new Promise(resolve=>http.close(resolve));
  if(app)await app.close();
  if(closePool)await closePool();
  if(db)await db.end();
  if(created)await admin.query('DROP DATABASE '+database);
  await admin.end();
}
