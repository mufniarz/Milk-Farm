const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const svc = JSON.parse(fs.readFileSync('firebase-service-account.json','utf8'));
if (svc.project_id !== 'nicola-milk-farm') throw new Error('Wrong project: '+svc.project_id);
initializeApp({credential: cert(svc)});
const auth = getAuth(); const db = getFirestore();
const farmId = 'guide-test-farm';
const farmName = 'Guida Test - Cascina Verde';
const password = process.env.GUIDE_TEST_PASSWORD;
if (!password) throw new Error('GUIDE_TEST_PASSWORD required');
const people = [
  ['owner','marcinmu330+gtowner@gmail.com','GT Owner'],
  ['farmAdmin','marcinmu330+gtadmin@gmail.com','GT Farm Admin'],
  ['consultant','marcinmu330+gtconsultant@gmail.com','GT Consultant'],
  ['feeder','marcinmu330+gtfeeder@gmail.com','GT Feeder'],
];
(async () => {
  const farm = await db.doc(`farms/${farmId}`).get();
  if (farm.exists) throw new Error('Farm already exists: '+farmId);
  let ownerUid = null;
  const uids = {};
  for (const [role,email,name] of people) {
    let user;
    try { user = await auth.getUserByEmail(email); throw new Error('User already exists: '+email); }
    catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
    user = await auth.createUser({email,password,displayName:name});
    uids[role] = user.uid;
    if (role === 'owner') ownerUid = user.uid;
  }
  await db.doc(`farms/${farmId}`).set({id:farmId,name:farmName,ownerUid,createdAt:new Date()});
  for (const [role,email,name] of people) {
    const uid = uids[role];
    await db.doc(`farmMembers/${farmId}_${uid}`).set({farmId,uid,role,status:'active',invitedBy:null,createdAt:new Date(),updatedAt:new Date()});
    await db.doc(`users/${uid}`).set({uid,displayName:name,email,farmId,language:'it',createdAt:new Date()});
  }
  console.log(JSON.stringify({farmId,farmName,accounts:people.map(([role,email])=>({role,email})),ownerUid},null,2));
})().catch(e=>{console.error(e);process.exit(1)});
