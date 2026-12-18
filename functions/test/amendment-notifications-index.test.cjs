const {test}=require('node:test');
const assert=require('node:assert/strict');
const {markAllNotificationsRead,unreadNotificationCounts}=require('../lib/amendment-notifications');

function fixture(){
  const docs=new Map([
    ['amendmentMonitors/tenant/notifications/a',{scope:'current',read:false,reason:{type:'paid_changed',changes:[{field:'paid',previous:'0',current:'1'}]}}],
    ['amendmentMonitors/tenant/notifications/b',{scope:'current',read:false,reason:{type:'paid_changed',changes:[{field:'paid',previous:'0',current:'1'}]}}],
    ['amendmentMonitors/tenant/notifications/c',{scope:'other',read:false}],
    ['amendmentMonitors/tenant/programNotifications/d',{scope:'program',read:false}],
    ['amendmentMonitors/tenant/programNotifications/e',{scope:'program',read:true}],
  ]);
  const ref=path=>({id:path.split('/').at(-1),path,collection:name=>collection(path+'/'+name)});
  const collection=path=>{
    const filters=[];
    const query={
      select(){return query;},
      doc:id=>ref(path+'/'+id),
      where(field,operator,value){assert.equal(operator,'==');filters.push([field,value]);return query;},
      async get(){return {docs:[...docs].filter(([key,value])=>key.startsWith(path+'/')&&!key.slice(path.length+1).includes('/')&&filters.every(([field,valueExpected])=>value[field]===valueExpected)).map(([key,value])=>({id:key.split('/').at(-1),data:()=>value,ref:ref(key)}))};},
    };
    return query;
  };
  const db={
    collection,
    batch:()=>{const writes=[];return {set:(doc,value)=>writes.push([doc.path,value]),commit:async()=>writes.forEach(([path,value])=>docs.set(path,value))};},
  };
  return {root:{id:'tenant',firestore:db,collection:name=>collection('amendmentMonitors/tenant/'+name)},docs};
}

test('alert counts and mark-all preserve tenant, user and scope without a composite index',async()=>{
  const {root,docs}=fixture(),scopes={amendments:['current'],programs:['program']};
  assert.deepEqual(await unreadNotificationCounts(root,'user-a',scopes),{amendments:2,programs:1,total:3});
  assert.equal(await markAllNotificationsRead(root,'user-a',scopes),3);
  assert.deepEqual(await unreadNotificationCounts(root,'user-a',scopes),{amendments:0,programs:0,total:0});
  assert.equal(docs.get('amendmentMonitors/tenant/notifications/c').read,false,'out-of-scope alert remains unread');
  assert.equal((await unreadNotificationCounts(root,'user-b',scopes)).total,3,'another user keeps independent unread state');
  assert.equal(await markAllNotificationsRead(root,'user-a',scopes),0,'repeat is idempotent');
});
