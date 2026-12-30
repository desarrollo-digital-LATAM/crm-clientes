// Pure fixture builder. Stable IDs and calendar dates relative to the day in Peru.
module.exports = function fixtures(adminHash, memberHash) {
  const id = (type, n) => `1100000${type}-0000-4000-8000-${String(n).padStart(12,'0')}`;
  const day = new Intl.DateTimeFormat('sv-SE',{ timeZone:'America/Lima' }).format(new Date());
  const date = (offset, hour = 10) => new Date(Date.parse(day + 'T00:00:00-05:00') + (24*offset+hour)*3600000);
  const list = (n, make) => Array.from({length:n}, (_,i) => make(i));
  const user = ['Alba Demo','Mateo Demo','Inés Demo'].map((name,i)=>({
    id:id(1,i), name, email:['admin','mateo','ines'][i]+'@example.test',
    passwordHash:i ? memberHash : adminHash, role:i ? 'MEMBER' : 'ADMIN',
    createdAt:date(-90), updatedAt:date(-90)
  }));
  const first = ['Nora','Diego','Luz','Camilo','Mar','Renzo','Eva','Rafael','Sol','Aldo','Rita','Saúl'];
  const family = ['Bruma','Sauce','Monteazul','Litoral','Cobre','Pinar','Estelar','Albor','Del Valle','Cauce'];
  const city = ['Lima','Arequipa','Cusco','Trujillo','Piura','Huancayo','Iquitos','Tacna','Chiclayo'];
  const service = ['Web corporativa','Tienda virtual','Landing page','Rediseño web','SEO local','Catálogo digital','Mantenimiento web'];
  const business = ['Taller','Estudio','Café','Librería','Textiles','Agencia','Clínica','Escuela'];
  const status = ['NEW','CONTACTED','QUALIFIED','PROPOSAL','NEGOTIATION','LOST'];
  const lead = list(120, i => {
    const won = i >= 100;
    const state = won ? 'WON' : status[i%6];
    const location = city[i%city.length];
    const topic = service[i%service.length];
    const age = Math.floor(i/2);
    return {
      id:id(2,i), name:`${first[i%12]} ${family[Math.floor(i/12)]}`,
      company:`${business[i%8]} ${family[i%10]} · ${location}`, email:`contacto${i+1}@example.test`,
      serviceInterest:topic, message:`Cotizar ${topic.toLowerCase()} para nuestra sede de ${location}.`,
      notes:`Ejemplo ficticio · ${location}, Perú. Presupuesto en soles.`,
      estimatedBudget:350+(i*379)%7200, status:state,
      source:['WEBSITE','MANUAL','REFERIDO','EVENTO','REDES'][i%5],
      assignedUserId:user[(i+Math.floor(i/6))%3].id,
      createdAt:date(-age,8-i%2), updatedAt:date(-Math.floor(age/2),9),
      lastContactAt:state==='NEW'?null:date(-Math.floor(age/2),9),
      nextFollowUpAt:won || state==='LOST' ? null : date(i%14-(age>10 ? 3 : 0),10+i%7)
    };
  });
  const client = lead.slice(100).map(({id:sourceLeadId,name,company,email,updatedAt},i)=>({
    id:id(3,i),sourceLeadId,name,company,email,convertedAt:updatedAt,createdAt:updatedAt,updatedAt
  }));
  const leadActivity = lead.map((l,i)=>({
    id:id(4,i), leadId:l.id, userId:l.assignedUserId, type:'NOTE',
    description:l.status==='WON'?'Prospecto convertido en cliente.':`Solicitud registrada: ${l.serviceInterest}.`,
    createdAt:l.updatedAt
  }));
  const reminder = list(30,i=>{
    const l = lead[14+i+Math.floor((i+2)/5)];
    return {id:id(5,i),leadId:l.id,userId:l.assignedUserId,
      title:`Revisar ${l.serviceInterest.toLowerCase()} · ${l.name}`,
      description:`Confirmar alcance con ${l.company}.`,dueAt:date(i%10-3,11+i%5),
      completedAt:i%10===0 ? date(-3,14) : null,createdAt:l.createdAt,updatedAt:date(-1)};
  });
  const notification = client.slice(-6).map((c,i)=>({
    id:id(6,i),userId:user[i%3].id,type:'CLIENT_CREATED',title:'Cliente creado',
    message:`${c.name} ahora es cliente.`,href:`/clientes/${c.id}`,createdAt:c.createdAt
  }));
  return {user,lead,client,leadActivity,reminder,notification};
};
