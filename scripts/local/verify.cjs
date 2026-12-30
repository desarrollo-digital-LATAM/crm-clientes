const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs');

exports.flow = async function flow(origin, [email,password], log) {
  assert.equal(origin, 'http://127.0.0.1:45430');
  let cookie = '';
  async function request(method, route, expected, body) {
    const res = await fetch(`${origin}/api/${route}`, {
      method, redirect:'error', signal:AbortSignal.timeout(10000),
      headers:{ 'Content-Type':'application/json', cookie },
      body:body && JSON.stringify(body)
    });
    log(`${method} ${route} -> ${res.status}`);
    assert.equal(res.status,expected,`${method} ${route}: HTTP ${res.status}`);
    if (route === 'auth/login') {
      cookie = res.headers.get('set-cookie')?.split(';')[0];
      assert.ok(cookie?.startsWith('crm_session='));
    }
    return res.json();
  }
  await request('GET','auth/me',401);
  const user = await request('POST','auth/login',200,{email,password});
  try {
    assert.equal((await request('GET','auth/me',200)).email,email);
    const lead = await request('POST','leads',201,{
      name:'Prueba Local', email:`prueba-${randomBytes(5).toString('hex')}@example.test`,
      serviceInterest:'Web corporativa', assignedUserId:user.id
    });
    assert.equal(lead.status,'NEW');
    const route = `leads/${lead.id}`;
    const edit = await request('PATCH',route,200,{company:'Taller Demo',estimatedBudget:2150});
    assert.equal(edit.company,'Taller Demo');
    assert.equal(Number(edit.estimatedBudget),2150);
    const reminder = await request('POST','reminders',201,{
      title:'Confirmar alcance de prueba',leadId:lead.id,dueAt:new Date(Date.now()+86400000).toISOString()
    });
    assert.equal(reminder.leadId,lead.id);
    assert.equal(reminder.userId,user.id);
    await request('POST',route+'/convert',409,{});
    assert.equal((await request('PATCH',route,200,{status:'WON'})).status,'WON');
    const client = await request('POST',route+'/convert',201,{});
    assert.equal(client.sourceLeadId,lead.id);
    assert.equal(client.company,edit.company);
    assert.equal((await request('GET',`clients/${client.id}`,200)).email,lead.email);
    await request('POST',route+'/convert',409,{});
  } finally {
    // Replay the original cookie to verify server-side invalidation.
    await request('POST','auth/logout',200,{});
    await request('GET','auth/me',401);
  }
};

exports.recover = function recover({db,identity,sql,pg,file,log}) {
  assert.equal(db,'crm_synthetic');
  const suffix = randomBytes(8).toString('hex');
  const target = `crm_restore_${suffix}`;
  const dump = file(`synthetic-${suffix}.dump`);
  const tables = ['User','Session','Lead','LeadActivity','Client','Reminder','Notification','_prisma_migrations'];
  function snapshot(name) {
    identity(name);
    const result = {};
    for (const table of tables) {
      const rows = sql(name,`SELECT row_to_json(t)::text FROM "${table}" t ORDER BY id`);
      result[table] = { count:rows ? rows.split(/\r?\n/).length : 0,
        digest:createHash('sha256').update(rows).digest('hex') };
    }
    result.keys = sql(name, `SELECT conname,pg_get_constraintdef(oid),convalidated
      FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace ORDER BY conname`);
    const keys = result.keys.split(/\r?\n/);
    assert.ok(keys.length === 8 && keys.every(row=>row.endsWith('|t')));
    assert.equal(sql(name, `SELECT count(*) FROM "Client" c JOIN "Lead" l
      ON c."sourceLeadId"=l.id WHERE l.status='WON'`), String(result.Client.count));
    assert.ok(result.Client.count >= 20 && result.Lead.count >= 100);
    return result;
  }
  const before = snapshot(db);
  assert.equal(before.Session.count,0,'Cierra las sesiones de prueba antes del respaldo.');
  assert.equal(sql(db,`SELECT count(*) FROM (
    SELECT email, NULL::text AS phone FROM "User" UNION ALL
    SELECT email, phone FROM "Lead" UNION ALL SELECT email, phone FROM "Client"
  ) contacts WHERE phone IS NOT NULL OR email IS NULL OR email NOT LIKE '%@example.test'`),'0',
    'Hay contactos ajenos a los ejemplos.');
  identity(db);
  pg('pg_dump',db,['-Fc','-f',dump]);
  identity('postgres');
  sql('postgres',`CREATE DATABASE ${target} OWNER crm_app TEMPLATE template0;`);
  try {
    identity(target);
    pg('pg_restore',target,['--exit-on-error','--single-transaction',dump]);
    const after = snapshot(target);
    assert.deepEqual(after,before);
    log(`Respaldo validado: ${fs.statSync(dump).size} bytes. ${JSON.stringify(before)}`);
    console.log(`Respaldo y restauracion correctos: ${after.Lead.count} prospectos, ${after.Client.count} clientes. Relaciones verificadas.`);
  } finally {
    identity('postgres');
    sql('postgres',`DROP DATABASE ${target};`);
  }
};
