const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs');

exports.flow = async function flow(origin, [email,password], log, qa = false) {
  assert.equal(origin, 'http://127.0.0.1:45430');
  let cookie = '';
  async function request(method, route, expected, body) {
    const res = await fetch(`${origin}/api/${route}`, {
      method, redirect:'error', signal:AbortSignal.timeout(10000),
      headers:{ 'Content-Type':'application/json', cookie },
      body:body && JSON.stringify(body)
    });
    log(`${method} ${route} -> ${res.status}`);
    assert.ok([expected].flat().includes(res.status),`${method} ${route}: HTTP ${res.status}`);
    if (route === 'auth/login' && res.ok) {
      cookie = res.headers.get('set-cookie')?.split(';')[0];
      assert.ok(cookie?.startsWith('crm_session='));
    }
    const result = await res.json();
    assert.doesNotMatch(JSON.stringify(result), /"(passwordHash|tokenHash|token)":/);
    return Array.isArray(expected) ? res.status : result;
  }
  await request('GET','auth/me',401);
  if (qa) {
    cookie = 'crm_session=invalid';
    for (const route of ['leads','users','clients','notifications','reminders','dashboard/summary']) {
      await request('GET',route,401);
    }
    cookie = '';
    const form = { name:'Prueba sin detalle', email:'publico@example.test', source:'REDES', status:'WON' };
    await request('POST','public/leads',400,{...form,sourceDetail:'x'.repeat(81)});
    const submitted = await request('POST','public/leads',201,form);
    assert.deepEqual(Object.keys(submitted).sort(),['id','success']);
    const admin = await request('POST','auth/login',200,{email,password});
    const original = await request('GET',`leads/${submitted.id}`,200);
    assert.deepEqual([original.source,original.sourceDetail,original.status],['WEBSITE',null,'NEW']);
    assert.equal(admin.role,'ADMIN');
    const adminCookie = cookie;
    const credentials = {email:'qa@example.test',password:randomBytes(12).toString('hex')+'Aa1!'};
    const member = await request('POST','users',201,{name:'Control Demo',...credentials});
    const own = await request('POST','reminders',201,{title:'Solo admin',dueAt:'2032-12-31T23:59'});
    assert.equal(own.dueAt,'2033-01-01T04:59:00.000Z');
    await request('PATCH',`reminders/${own.id}`,400,{dueAt:'2032-02'});
    const moved = await request('PATCH',`reminders/${own.id}`,200,{dueAt:'2033-01-01'});
    assert.equal(moved.dueAt,'2033-01-01T05:00:00.000Z');
    const all = await request('GET','reminders?status=all',200);
    const groups = await Promise.all(['range=overdue','range=today','range=upcoming','status=completed']
      .map(filter => request('GET',`reminders?${filter}`,200)));
    assert.deepEqual(groups.flat().map(r=>r.id).sort(),all.map(r=>r.id).sort());
    assert.ok(groups[2].some(r=>r.id===own.id));
    cookie = '';
    assert.equal((await request('POST','auth/login',200,credentials)).role,'MEMBER');
    const memberCookie = cookie;
    await request('GET','users',403);
    await request('PATCH',`users/${admin.id}`,403,{active:false});
    await request('GET','users/active',200);
    await request('GET','leads',200);
    await request('PATCH',`reminders/${own.id}`,404,{title:'No permitido'});
    cookie = adminCookie;
    await request('PATCH',`users/${member.id}`,200,{active:false});
    cookie = memberCookie;
    await request('GET','auth/me',401);
    await request('POST','auth/login',401,credentials);
    cookie = adminCookie;
  }
  const user = qa ? await request('GET','auth/me',200) : await request('POST','auth/login',200,{email,password});
  try {
    assert.equal((await request('GET','auth/me',200)).email,email);
    const lead = await request('POST','leads',201,{
      name:'Prueba Local', email:`prueba-${randomBytes(5).toString('hex')}@example.test`,
      serviceInterest:'Web corporativa', assignedUserId:user.id,
      ...(qa ? {lastContactAt:'2024-02-29T23:59:35.123'} : {})
    });
    assert.equal(lead.status,'NEW');
    const route = `leads/${lead.id}`;
    const edit = await request('PATCH',route,200,{company:'Taller Demo',estimatedBudget:2150});
    assert.equal(edit.company,'Taller Demo');
    assert.equal(Number(edit.estimatedBudget),2150);
    if (qa) assert.equal(edit.lastContactAt,'2024-03-01T04:59:35.123Z');
    const reminder = await request('POST','reminders',201,{
      title:'Confirmar alcance de prueba',leadId:lead.id,dueAt:new Date(Date.now()+86400000).toISOString()
    });
    assert.equal(reminder.leadId,lead.id);
    assert.equal(reminder.userId,user.id);
    await request('POST',route+'/convert',409,{});
    if (qa) {
      await request('POST','leads/11000002-0000-4000-8000-999999999999/convert',404,{});
      for (const order of ['double','convert','update','convert','update']) {
        const won = await request('POST','leads',201,{name:'Carrera Demo',email:'race@example.test',status:'WON'});
        const path = `leads/${won.id}`;
        const convert = () => request('POST',path+'/convert',[201,409],{});
        const update = () => request('PATCH',path,[200,409],{status:'LOST'});
        const change = order!=='double';
        const [a,b] = order==='update' ? (await Promise.all([update(),convert()])).reverse()
          : await Promise.all([convert(),change ? update() : convert()]);
        assert.deepEqual([a,b].sort(),[b === 200 ? 200 : 201,409]);
        const fresh = await request('GET',path,200);
        assert.equal(fresh.status,b === 200 ? 'LOST' : 'WON');
        assert.equal(Boolean(fresh.client),b !== 200);
        const history = await request('GET',path+'/activities',200);
        assert.equal(history.data.filter(x=>x.description==='Prospecto convertido en cliente.').length,Number(b!==200));
        if (fresh.client) {
          assert.equal((await request('GET',`clients/${fresh.client.id}`,200)).sourceLeadId,won.id);
          await request('PATCH',path,409,{status:'LOST'});
        }
        log(`Carrera ${change ? 'estado' : 'doble'}: ${a}/${b}`);
      }
    }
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
  assert.match(db,/^crm_(synthetic|qa_[a-f0-9]{16})$/);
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
