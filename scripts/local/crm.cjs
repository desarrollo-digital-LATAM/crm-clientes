// Windows only. No target, connection string, dump or process ID comes from the caller.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const net = require('node:net');
const root = path.resolve(__dirname, '../..');
const local = path.join(root, '.crm-local');
const file = name => path.join(local, name);
const data = file('data');
const host = '127.0.0.1';
const qa = process.argv[2] === 'qa';
const db = qa ? `crm_qa_${randomBytes(8).toString('hex')}` : 'crm_synthetic';
let created = false;
const pgPort = 45432;
const apps = ['backend', 'frontend'];
// These child processes use a filtered environment, separate from the npm launcher.
const ownerArgs = ['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',path.join(__dirname,'owner.ps1')];
const ports = { backend: 45431, frontend: 45430, radar: 45438 };
const url = name => `http://${host}:${ports[name]}`;
const action = process.argv[2];
const log = text => fs.appendFileSync(file('operations.log'), `${new Date().toISOString()} ${text}\n`);
class LocalError extends Error {}
const check = (ok, msg) => { if (!ok) throw new LocalError(msg); };
const token = () => randomBytes(24).toString('hex');
const read = name => fs.readFileSync(file(name), 'utf8').trim();
const save = (name, value) => fs.writeFileSync(file(name), value, { flag: 'wx' });
const bin = name => file(`pgsql/bin/${name}.exe`);
const env = { NEXT_TELEMETRY_DISABLED: '1', TZ: qa ? 'UTC' : 'America/Lima', PGCONNECT_TIMEOUT: '4', PGCLIENTENCODING: 'UTF8' };
for (const k of ['SystemRoot','WINDIR','ComSpec','TEMP','TMP','PATH','PATHEXT','USERPROFILE','APPDATA','LOCALAPPDATA','ProgramFiles','SystemDrive','HOMEDRIVE','HOMEPATH','NUMBER_OF_PROCESSORS']) {
  if (process.env[k]) env[k] = process.env[k];
}
let key, cluster, appUrl, verifiedPid;

function run(cmd, args, { vars = {}, cwd = root, input, quiet = false, allowed = [] } = {}) {
  // postgres on Windows retains inherited handles after pg_ctl exits.
  const fd = cmd === bin('pg_ctl') ? fs.openSync(file('control.log'),'a') : undefined;
  const r = spawnSync(cmd, args, { cwd, env: { ...env, ...vars }, windowsHide: true,
    stdio: fd === undefined ? 'pipe' : ['ignore',fd,fd],
    input, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (fd !== undefined) fs.closeSync(fd);
  const label = `${path.basename(cmd)} ${args[0] || ''}`;
  if (!quiet && r.stdout) log(`${label}\n${r.stdout}`);
  if (r.stderr || r.error) log(`${label} ${r.stderr || r.error.message}`);
  if (allowed.includes(r.status)) return null;
  if (cmd === 'powershell.exe') check(r.status === 0, 'No se reconoce el proceso o puerto. No se forzara su cierre.');
  check(r.status === 0, `Fallo en ${label}.`);
  return r.stdout?.trim() ?? '';
}

function pg(cmd, database, args, input) {
  return run(bin(cmd), ['-w','-h',host,'-p',String(pgPort),'-U','crm_manager','-d',database,...args],
    { vars: { PGPASSWORD: key.manager }, input, quiet: true });
}
const sql = (database, text) => pg('psql', database, ['-X','-qAt','-v','ON_ERROR_STOP=1'], text);

function identity(database = db) {
  check(fs.realpathSync.native(data).toLowerCase() === data.toLowerCase(), 'Ruta de datos inesperada.');
  const [pid, dir, , port, , address] = read('data/postmaster.pid').split(/\r?\n/);
  check(/^\d+$/.test(pid) && path.resolve(dir) === data && port === String(pgPort) && address === host,
    'No se reconoce el proceso de PostgreSQL.');
  if (verifiedPid !== pid) {
    run('powershell.exe', [...ownerArgs,
      '-ProcessId',pid,'-Entry',bin('postgres'),'-Port',port], { quiet:true });
    verifiedPid = pid;
  }
  const result = sql(database, `SELECT json_build_array(current_database(),current_user,
    host(inet_server_addr()), inet_server_port(), current_setting('cluster_name'),
    current_setting('data_directory'), system_identifier::text, pg_is_in_recovery())
    FROM pg_control_system();`);
  const [name, user, ip, number, mark, folder, system, replica] = JSON.parse(result);
  check(name === database && user === 'crm_manager' && ip === host && number === pgPort &&
    mark === cluster && path.resolve(folder) === data && !replica && system === key.system,
    'Identidad de PostgreSQL no verificada. Operacion bloqueada.');
}

async function free(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.on('error', () => resolve(false));
    server.listen(port, host, () => server.close(() => resolve(true)));
  });
}

function clusterNumber() {
  const control = run(bin('pg_controldata'), ['-D',data], { vars: { LC_ALL:'C', LANG:'C' }, quiet:true });
  const system = control.match(/:\s*(\d{18,20})\s*$/m)?.[1];
  check(system, 'No se pudo identificar el cluster.');
  return system;
}

function initialize() {
  check(!fs.existsSync(data), 'Existe un cluster sin identificacion. Se conserva sin cambios.');
  const manager = token();
  save('init-password', manager);
  try {
    run(bin('initdb'), ['-D',data,'-U','crm_manager','-A','scram-sha-256','--encoding=UTF8',
      '--locale=C',`--pwfile=${file('init-password')}`], { vars: { LC_ALL: 'C' } });
  } finally { fs.unlinkSync(file('init-password')); }
  const id = 'crm_' + token();
  const system = clusterNumber();
  fs.appendFileSync(path.join(data,'postgresql.conf'),
    `\nlisten_addresses = '${host}'\nport = ${pgPort}\ncluster_name = '${id}'\ntimezone = 'UTC'\n`);
  save('cluster.json', JSON.stringify({ id, system, manager, app:token() }));
  save('acceso.txt', `admin@example.test\n${token().slice(0,24)}\n`);
}

function load() {
  key = JSON.parse(read('cluster.json'));
  check(/^crm_[a-f0-9]{48}$/.test(key.id) && /^\d{18,20}$/.test(key.system) &&
    [key.app,key.manager].every(v => /^[a-f0-9]{48}$/.test(v)), 'Identificacion local invalida.');
  cluster = key.id;
  appUrl = `postgresql://crm_app:${key.app}@${host}:${pgPort}/${db}?schema=public`;
}

function provision() {
  identity('postgres');
  if (!sql('postgres', "SELECT 1 FROM pg_roles WHERE rolname='crm_app'")) {
    sql('postgres', `CREATE ROLE crm_app LOGIN PASSWORD '${key.app}' NOSUPERUSER NOCREATEDB NOCREATEROLE;`);
  }
  if (!sql('postgres', `SELECT 1 FROM pg_database WHERE datname='${db}'`)) {
    sql('postgres', `CREATE DATABASE ${db} OWNER crm_app;`);
    created = true;
  }
  check(!qa || created, 'QA exige una base nueva.');
  identity();
  check(sql(db, `SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()`) === 'crm_app',
    'Propietario de base inesperado.');
}

function appEnv(name) {
  return name === 'backend'
    ? { DATABASE_URL: appUrl, DIRECT_URL: appUrl, FRONTEND_URL: url('frontend'),
        NODE_ENV:'development', CRM_LOCAL_ONLY:'1', PORT:String(ports.backend) }
    : { BACKEND_URL: url('backend'), NODE_ENV:'production' };
}
function npm(name, task) {
  log(`${name}: ${task}`);
  const vars = appEnv(name);
  if (task.startsWith('test')) vars.NODE_ENV = 'test';
  run(env.ComSpec, ['/d','/c',`npm.cmd run ${task}`], { cwd:path.join(root,name), vars });
}

function checkRouting() {
  const manifest = path.join(root,'frontend/.next/routes-manifest.json');
  const { rewrites } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const rules = Object.values(rewrites).flat();
  check(rules.length === 1 && rules[0].source === '/api/:path*' &&
    rules[0].destination === `${url('backend')}/api/:path*`, 'Reenvio del frontend fuera del entorno local.');
}

function demoAccess() {
  const [email, password] = read('acceso.txt').split(/\r?\n/);
  check(email === 'admin@example.test' && /^[a-f0-9]{24}$/.test(password), 'Acceso de prueba invalido.');
  return [email, password];
}

function install(name) {
  const cwd = path.join(root, name);
  const marker = path.join(cwd, 'node_modules/.crm-lock');
  const hash = createHash('sha256').update(fs.readFileSync(path.join(cwd,'package-lock.json'))).digest('hex');
  if (fs.existsSync(path.join(cwd,'node_modules/.package-lock.json')) &&
      fs.existsSync(marker) && fs.readFileSync(marker,'utf8') === hash) return;
  console.log(`${name}     Preparando dependencias...`);
  run(env.ComSpec, ['/d','/c','npm.cmd ci --include=dev --ignore-scripts --no-audit --no-fund'], {cwd});
  fs.writeFileSync(marker,hash);
}

function backupBusinesses() {
  if (!fs.existsSync(file('negocios.sqlite'))) return;
  run('python.exe', ['-I',path.join(__dirname,'backup-businesses.py')]);
}

async function reset() {
  identity();
  const { PrismaClient } = require('../../backend/node_modules/@prisma/client');
  const { hashPassword } = require('../../backend/dist/auth/password');
  const prisma = new PrismaClient({ datasourceUrl:appUrl });
  try {
    const [, password] = demoAccess();
    const fixtures = require('./fixtures.cjs')(await hashPassword(password), await hashPassword(token()));
    await prisma.$transaction(async tx => {
      const [id] = await tx.$queryRaw`SELECT current_database() AS db, current_user AS role,
        current_setting('cluster_name') AS mark, host(inet_server_addr()) AS ip, inet_server_port() AS port`;
      check(id.db === db && id.role === 'crm_app' && id.mark === cluster && id.ip === host && id.port === pgPort,
        'Carga bloqueada: entorno no reconocido.');
      for (const model of ['session','notification','reminder','client','leadActivity','lead','user']) {
        await tx[model].deleteMany();
      }
      for (const [model, rows] of Object.entries(fixtures)) {
        const { count } = await tx[model].createMany({ data:rows });
        check(count === rows.length, 'Carga incompleta. Se revierte la operacion.');
      }
    }, { timeout:30000 });
  } finally { await prisma.$disconnect(); }
  if (!qa) fs.writeFileSync(file('seeded'), cluster);
}

const entry = name => name === 'radar' ? path.join(root,'experiments/radar-mvp/radar.py')
  : path.join(root, name, name === 'backend' ? 'dist/main.js' : 'node_modules/next/dist/bin/next');
function radarKey() {
  const secret = read('radar-key');
  check(/^[a-f0-9]{48}$/.test(secret), 'Clave del radar local invalida.');
  return secret;
}
function owner(name, mode) {
  const state = `${name}.json`;
  if (!fs.existsSync(file(state))) return false;
  const { pid, stamp } = JSON.parse(read(state));
  check(Number.isInteger(pid) && pid > 0 && /^\d+$/.test(stamp), 'Registro de proceso invalido.');
  const alive = inspect(name, pid, stamp, mode);
  if (!alive || mode === 'stop') fs.unlinkSync(file(state));
  return Boolean(alive);
}
function inspect(name, pid, stamp, mode) {
  const args = [...ownerArgs,
    '-ProcessId',String(pid),'-Entry',entry(name)];
  if (stamp) args.push('-ExpectedStart',stamp);
  if (mode === 'stop') args.push('-Stop');
  if (mode === 'listener') args.push('-Port',String(ports[name]));
  return run('powershell.exe', args, { quiet:true, allowed:[2] });
}
async function health(name) {
  try {
    if (name === 'radar') {
      const res = await fetch(url(name) + '/estado', { headers:{authorization:`Bearer ${radarKey()}`},
        redirect:'error', signal:AbortSignal.timeout(1500) });
      return res.ok && (await res.json()).ready === true;
    }
    const res = await fetch(url(name) + (name === 'backend' ? '/api/auth/me' : '/login'),
      { redirect:'error', headers:{ connection:'close' }, signal:AbortSignal.timeout(7000) });
    await res.body?.cancel();
    const ok = res.status === (name === 'backend' ? 401 : 200);
    if (!ok) log(`health ${name}: HTTP ${res.status}`);
    return ok;
  } catch (error) {
    log(`health ${name}: ${error.cause?.code ?? error.name}`);
    return false;
  }
}
async function launch(name) {
  const args = [entry(name)];
  const radar = name === 'radar';
  const vars = radar ? { CRM_RADAR_KEY:radarKey() } : appEnv(name);
  if (name === 'frontend') {
    args.push('start','-H',host,'-p',String(ports[name]));
    // Only the verified loopback process gets the synthetic login, never the build.
    const [email, password] = demoAccess();
    Object.assign(vars, { CRM_LOCAL_ONLY:'1', CRM_DEMO_EMAIL:email, CRM_DEMO_PASSWORD:password });
    if (!qa) {
      vars.CRM_RADAR_LOCAL = '1';
      try { vars.CRM_RADAR_KEY = radarKey(); } catch { log('Radar sin clave local.'); }
    }
  }
  const fd = fs.openSync(file(`${name}.log`),'a');
  const child = spawn(radar ? 'python.exe' : process.execPath,args,{cwd:radar ? path.dirname(entry(name)) : path.join(root,name),env:{...env,...vars},
    detached:true,windowsHide:true,stdio:['ignore',fd,fd]});
  fs.closeSync(fd);
  child.on('error', error => log(`${name}: ${error.code}`));
  check(child.pid, `No arranco ${name}.`);
  child.unref();
  const stamp = inspect(name,child.pid);
  check(stamp, `No arranco ${name}. Revisa .crm-local/${name}.log.`);
  save(`${name}.json`,JSON.stringify({pid:child.pid,stamp}));
  for (let i=0; i<(radar ? 8 : 60) && child.exitCode === null; i++) {
    if (await health(name) && owner(name,'listener')) return;
    await delay(500);
  }
  throw new LocalError(`No responde ${name}. Revisa .crm-local/${name}.log.`);
}

async function optionalRadar(mode) {
  try {
    if (mode === 'stop') return owner('radar','stop');
    if (mode === 'start' && !owner('radar')) {
      if (!fs.existsSync(file('radar-key'))) save('radar-key',token());
      check(await free(ports.radar), 'Puerto del radar ocupado.');
      await launch('radar');
    }
    if (mode === 'status') {
      const active = owner('radar','listener') && await health('radar');
      console.log(`Radar MVP   ${active ? 'Activo' : 'Detenido'}`);
      return active;
    }
  } catch (error) {
    log(`Radar: ${error instanceof LocalError ? error.message : error.name}`);
    console.warn('Radar MVP no disponible o sin verificar. Revisa .crm-local/operations.log.');
  }
}

async function status() {
  let pg = false;
  if (key && fs.existsSync(file('data/postmaster.pid'))) { identity(); pg = true; }
  console.log(`PostgreSQL  ${pg ? 'Activo' : 'Detenido'}`);
  let up = Number(pg);
  for (const name of apps) {
    const running = owner(name,'listener');
    const ok = running && await health(name);
    console.log(`${name.padEnd(12)}${ok ? 'Activo' : running ? 'Sin respuesta' : 'Detenido'}`);
    up += Number(ok);
    if (running && !ok) process.exitCode = 1;
  }
  const radar = qa || await optionalRadar('status');
  if (up === 3) console.log(`CRM local   ${url('frontend')}/login`);
  if (up === 3 && !radar) {
    console.error('Captacion no disponible. Revisa Python, el puerto 45438 y .crm-local/radar.log. Vuelve a iniciar el CRM.');
    process.exitCode = 1;
    return false;
  }
  if (up && up !== 3) process.exitCode = 1;
  console.log(up === 3 ? 'Listo para usar.' : process.exitCode ? 'Estado incompleto. Usa stop y luego start.' : 'CRM local detenido.');
  return up === 3;
}

async function main() {
  // A ZIP has no .git. Retain branch restrictions for operations on a checkout.
  if (action !== 'stop' && action !== 'status' && fs.existsSync(path.join(root,'.git'))) {
    check(['dev','main','feature/radar-comercial'].includes(run('git',['branch','--show-current'],{quiet:true})), 'Rama incorrecta.');
  }
  if (fs.existsSync(file('cluster.json'))) load();
  if (action === 'status') return status();
  if (action === 'stop') {
    await optionalRadar('stop');
    for (const name of ['frontend','backend']) owner(name,'stop');
    if (key && fs.existsSync(file('data/postmaster.pid'))) {
      identity('postgres');
      run(bin('pg_ctl'),['stop','-D',data,'-m','fast','-w']);
    }
    if (fs.existsSync(file('radar.json'))) throw new LocalError('No se pudo confirmar el cierre de Captacion.');
    backupBusinesses();
    return status();
  }
  if (qa) {
    check(key && !owner('backend') && !owner('frontend') && await free(pgPort),
      'QA requiere el entorno local inicializado y detenido.');
    try {
      check(await prepare(), 'No se verificaron ambos servidores locales.');
      const tests = require('./verify.cjs');
      const access = demoAccess();
      const ui = run('python', ['-X','utf8','scripts/local/browser.py'], { input:access.join('\n') });
      console.log(ui);
      await tests.flow(url('frontend'), access, log, true);
      tests.recover({db,identity,sql,pg,file,log});
      await gates();
      console.log('QA aislada correcta (UTC).');
    } finally {
      for (const name of ['frontend','backend']) owner(name,'stop');
      if (fs.existsSync(file('data/postmaster.pid'))) {
        identity('postgres');
        try {
          if (created) sql('postgres',`DROP DATABASE ${db};`);
        } finally {
          run(bin('pg_ctl'),['stop','-D',data,'-m','fast','-w']);
        }
      }
    }
    return;
  }
  if (action === 'start') return prepare();
  async function prepare() {
    if (owner('backend') || owner('frontend')) {
      if (!qa && owner('frontend') && owner('backend')) await optionalRadar('start');
      return status();
    }
    for (const name of apps) check(await free(ports[name]), `Puerto ${ports[name]} ocupado. No se cerro ningun proceso.`);
    if (!qa) {
      check(await free(ports.radar) || owner('radar','listener'), 'Puerto 45438 ocupado. No se cerro ningun proceso.');
      backupBusinesses();
      for (const name of apps) install(name);
    }
    if (await free(pgPort)) {
      if (!key) { initialize(); load(); }
      check(fs.realpathSync.native(data).toLowerCase() === data.toLowerCase(), 'Datos redirigidos.');
      check(clusterNumber() === key.system, 'Cluster distinto al registrado. Inicio bloqueado.');
      run(bin('pg_ctl'), ['start','-D',data,'-w','-l',file('postgres.log')]);
    } else check(key && fs.existsSync(file('data/postmaster.pid')), 'Puerto de PostgreSQL ocupado.');
    provision();
    console.log('PostgreSQL  Verificado. Preparando el CRM...');
    console.log('CRM         Compilando aplicaciones y preparando la base local...');
    npm('backend','build');
    identity();
    run(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],
      {cwd:path.join(root,'backend'),vars:appEnv('backend')});
    if (created) await reset();
    else check(read('seeded') === cluster, 'Marca de datos distinta al cluster local.');
    npm('frontend','build');
    checkRouting();
    identity();
    await launch('backend');
    if (!qa) await optionalRadar('start');
    await launch('frontend');
    return status();
  }
  check(key && await status(), 'Inicia el CRM local antes de continuar.');
  identity();
  if (action === 'reset') { await reset(); console.log('Datos ficticios restaurados. Inicia sesion de nuevo.'); return; }
  const tests = require('./verify.cjs');
  if (action === 'recovery') return tests.recover({db,identity,sql,pg,file,log});
  check(action === 'verify','Operacion desconocida.');
  await gates();
  check(owner('frontend','listener') && owner('backend','listener'), 'Servicios sin verificar.');
  checkRouting();
  identity();
  await tests.flow(url('frontend'), demoAccess(), log);
  console.log('Verificacion tecnica y funcional correcta.');
}

async function gates() {
  for (const name of apps) {
    for (const task of ['typecheck','lint']) npm(name, task);
  }
  npm('backend','prisma:validate');
  npm('backend','test -- --runInBand --silent');
}

main().catch(err => {
  const message = String(err.stack || err).replace(/postgresql:\/\/\S+/g,'[conexion privada]');
  log(message);
  console.error(`Error: ${err instanceof LocalError ? err.message : 'Operacion interrumpida.'} Revisa .crm-local/operations.log.`);
  process.exitCode = 1;
});
